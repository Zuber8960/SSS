import { useState, useMemo, useRef, useEffect } from "react";
import MainLayout from "../../layouts/MainLayout";

import {
  DataTable,
  FormPanel,
  PageBody,
} from "../../components/common/MasterPage";
import { TextField, FormControl, InputLabel, Select, MenuItem } from "@mui/material";

const fieldSx = { "& .MuiInputBase-input": { fontSize: 13 }, "& .MuiSelect-select": { fontSize: 13 }, "& .MuiInputLabel-root": { fontSize: 13 } };

function MuiSelect({ label, name, value, onChange, options, disabled }) {
  return (
    <FormControl fullWidth size="small" sx={fieldSx} disabled={disabled}>
      <InputLabel>{label}</InputLabel>
      <Select label={label} size="small" value={value ?? ""} onChange={(e) => onChange(name, e.target.value)} sx={{ fontSize: 13 }}>
        {options.map((opt) => (
          <MenuItem key={typeof opt === "object" ? opt.value : opt} value={typeof opt === "object" ? opt.value : opt} sx={{ fontSize: 13 }}>
            {typeof opt === "object" ? opt.label : opt}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}

import useAlert from "../../components/common/UseAlert";
import CommonAlertDialog from "../../components/common/CommonAlertDialog";
import useLoading from "../../components/common/UseLoading";
import LoadingOverlay from "../../components/common/LoadingOverlay";
import { fetchDocketByDocketNo, fetchAllDockets } from "../../utils/docket";
import { getSessionLocCode } from "../../utils/authService";
import { fetchAllLocations, fetchLocationTowns } from "../../utils/locationMaster";
import { EditIcon, SaveIcon, NoteAddIcon, ResetIcon, PrintIcon } from "../../components/common/icons";
import { IconButton, Tooltip, Button } from "@mui/material";
import { getTenantConfig } from "../../utils/tenantService";
import { openPrintDocument } from "../../utils/printBridge";
import logoImgFallback from "../../images/logo.png";
import {
  createManifest,
  fetchManifestByNo,
  updateManifest,
} from "../../utils/manifest";
import { fetchLorryByVehicleNo } from "../../utils/lorryMaster";
import {
  validateLocalPickup,
  validateLongHaul,
  validateLocalDelivery,
  fetchLocalPickupDockets,
  fetchLocalDeliveryDockets,
  fetchLongHaulStockDockets,
  fetchManifestedDockets,
} from "../../utils/cnsValidation";

// A date column arrives as an ISO timestamp at 18:30Z. The first 10 characters
// are the previous India date, so the manifest line must use the India day.
const calendarDate = (value) => {
  const text = String(value || "");
  if (!text) return "";
  if (text.includes("T")) {
    const parsed = new Date(text);
    if (!Number.isNaN(parsed.getTime())) {
      const ist = new Date(parsed.getTime() + 5.5 * 60 * 60 * 1000);
      return ist.toISOString().slice(0, 10);
    }
  }
  return text.slice(0, 10);
};

// ✅ Detail Table Columns (Dockets inside Manifest)
// Only docket_no is editable; all other columns are read-only (auto-filled from API)
const srNoColumn = {
  key: "sr_no",
  label: "Sr No",
  minWidth: 70,
  width: 70,
  sortable: false,
  editable: false,
  render: (_row, params) => {
    const index = params?.api?.getRowIndexRelativeToVisibleRows?.(params.id);
    if (index == null || index < 0) return "";
    const page = params.api.state?.pagination?.paginationModel?.page ?? 0;
    const pageSize = params.api.state?.pagination?.paginationModel?.pageSize ?? 0;
    return page * pageSize + index + 1;
  },
};

const detailColumns = [
  // { key: "docket_no", label: "Docket No", editable: false },
  // { key: "from_loc", label: "From", editable: false },
  // { key: "to_loc", label: "To", editable: false },
  // { key: "packages", label: "Packages", editable: false },
  // { key: "weight", label: "Weight", editable: false },
  { key: "docket_no", label: "Docket No", minWidth: 150 },
  { key: "docket_date", label: "Docket Date", minWidth: 110 },
  { key: "docket_loc", label: "From Location", minWidth: 120 },
  { key: "docket_pickup_town", label: "From Town", minWidth: 120 },
  { key: "docket_to_loc", label: "To Location", minWidth: 120 },
  { key: "docket_dly_town", label: "To Town", minWidth: 120 },
  { key: "cnor_name", label: "Consignor", minWidth: 150 },
  { key: "cnee_name", label: "Consignee", minWidth: 150 },
  { key: "docket_tot_pkgs", label: "Packages", minWidth: 90 },
  { key: "docket_act_wt", label: "Actual Wt", minWidth: 90 },
  { key: "docket_chrg_wt", label: "Charged Wt", minWidth: 100 },
  { key: "docket_pay_type", label: "Pay Type", minWidth: 100 },
  { key: "docket_dispatch_pkgs", label: "Dispatch Pkgs", minWidth: 100 },
];

const emptyForm = {
  manifest_no: "",
  manifest_date: "",
  from_loc: "",
  from_town: "",
  to_loc: "",
  to_town: "",
  vehicle_no: "",
  driver_name: "",
  driver_mobile: "",
  manifest_type: "",
  no_of_docket: "",
  consignor: "",
  consignee: "",
  total_wt: "",
  total_pkgs: "",
  remarks: "",
};

const sameLoc = (a, b) =>
  String(a || "").replace(/\s+/g, "").toUpperCase() === String(b || "").replace(/\s+/g, "").toUpperCase();

const blankManifestForm = () => ({ ...emptyForm, from_loc: getSessionLocCode() });

export default function ManifestPage() {
  const { dialog, closeAlert, showSuccess, showError, showInfo } = useAlert();
  const { isLoading, showLoading, hideLoading } = useLoading();

  const [form, setForm] = useState(() => blankManifestForm());
  const [details, setDetails] = useState([]);
  const [docketCache, setDocketCache] = useState({});
  const [locations, setLocations] = useState([]);
  const [townOptions, setTownOptions] = useState({ from: [], to: [] });
  const [availableDockets, setAvailableDockets] = useState([]);
  const [showDocketMode, setShowDocketMode] = useState(false);
  const [availableSelectedIds, setAvailableSelectedIds] = useState(new Set());

  // Build location dropdown options
  const locationOptions = (() => {
    const opts = locations.map((loc) => ({
      label: `${loc.loc_code} - ${loc.loc_name}`,
      value: loc.loc_code,
    }));
    const loc = form.from_loc || getSessionLocCode();
    if (loc && !opts.some((o) => sameLoc(o.value, loc))) opts.push({ label: loc, value: loc });
    return opts;
  })();

  // Build town dropdown options
  const townFieldOptions = useMemo(() => ({
    from: townOptions.from.map((town) => ({
      label: town.town_name || town.town_code || town.loc_code || town.name,
      value: town.town_name || town.town_code || town.loc_code || town.name,
    })),
    to: townOptions.to.map((town) => ({
      label: town.town_name || town.town_code || town.loc_code || town.name,
      value: town.town_name || town.town_code || town.loc_code || town.name,
    })),
  }), [townOptions]);

  // Load locations on mount
  useEffect(() => {
    fetchAllLocations()
      .then((data) => setLocations(data))
      .catch((err) => console.error("Failed to load locations:", err));
  }, []);

  // Load towns when from_loc changes
  useEffect(() => {
    const loadTowns = async () => {
      if (!form.from_loc) {
        setTownOptions((prev) => ({ ...prev, from: [] }));
        return;
      }
      try {
        const towns = await fetchLocationTowns(form.from_loc);
        setTownOptions((prev) => ({ ...prev, from: towns || [] }));
      } catch (err) {
        console.error("Failed to load from towns:", err);
        setTownOptions((prev) => ({ ...prev, from: [] }));
      }
    };
    loadTowns();
  }, [form.from_loc]);

  // Load towns when to_loc changes
  useEffect(() => {
    const loadTowns = async () => {
      if (!form.to_loc) {
        setTownOptions((prev) => ({ ...prev, to: [] }));
        return;
      }
      try {
        const towns = await fetchLocationTowns(form.to_loc);
        setTownOptions((prev) => ({ ...prev, to: towns || [] }));
      } catch (err) {
        console.error("Failed to load to towns:", err);
        setTownOptions((prev) => ({ ...prev, to: [] }));
      }
    };
    loadTowns();
  }, [form.to_loc]);

  // Mode: "create" | "edit"
  const [mode, setMode] = useState("create");
  // When true, manifest_no field becomes enabled for typing search number
  const [isSearchActive, setIsSearchActive] = useState(false);

  // Store original composite key for updates
  const originalKey = useRef(null);

  // ✅ Compute totals from detail rows (edit mode) or selected available dockets (create mode)
  const computedTotals = useMemo(() => {
    let totalWt = 0;
    let totalPkgs = 0;
    let totalDockets = 0;

    const sourceRows = availableDockets.filter((row) => availableSelectedIds.has(row.docket_no));

    sourceRows.forEach((row) => {
      totalWt += parseFloat(row.weight) || 0;
      totalPkgs += parseFloat(row.packages) || 0;
      if (row.docket_no && row.docket_no.trim() !== "") {
        totalDockets++;
      }
    });
    return { total_wt: totalWt, total_pkgs: totalPkgs, total_dockets: totalDockets };
  }, [details, availableDockets, availableSelectedIds, mode]);


  // ✅ Update Row
  const updateRow = (index, field, value) => {
    const updated = [...details];
    updated[index][field] = value;
    setDetails(updated);
  };

  // ✅ CNS Validation: check if docket can be added to this manifest based on manifest type
  const validateDocketForManifest = async (docketNo, docketData) => {
    const manifestType = form.manifest_type;
    if (!manifestType) {
      showError("Please select Manifest Type before adding dockets");
      return false;
    }

    const fromLoc = form.from_loc;
    const fromTown = form.from_town;
    const toLoc = form.to_loc;
    const toTown = form.to_town;

    if (!fromLoc) {
      showError("Please select From Location before adding dockets");
      return false;
    }

    const exclude = mode === "edit" && originalKey.current ? originalKey.current : null;

    try {
      if (manifestType === "lp") {
        // LOCAL PICKUP: Check from sst_docket
        // DOCKET FROM LOC = MANIFEST FROM LOC
        // DOCKET FROM TOWN = MANIFEST FROM TOWN
        // AND (TOT_PKGS - DESP_PKGS) > 0
        const result = await validateLocalPickup(docketNo, fromLoc, fromTown, exclude);
        if (!result?.valid) {
          showError(result?.message || `Docket ${docketNo} is not valid for Local Pickup at location ${fromLoc}`);
          return false;
        }
        return true;
      } else if (manifestType === "lh") {
        // LONG HAUL:
        // a) Check from sst_docket: DOCKET FROM LOC = MANIFEST FROM LOC, DOCKET FROM TOWN = MANIFEST FROM TOWN, (TOT_PKGS - DESP_PKGS) > 0
        // b) Check from sst_unloading_dtl: unld_loc_code = MANIFEST FROM LOC and (pkgs_received - desp_pkgs) > 0
        const result = await validateLongHaul(docketNo, fromLoc, fromTown, exclude);
        if (!result?.valid) {
          showError(result?.message || `Docket ${docketNo} is not valid for Long Haul at location ${fromLoc}`);
          return false;
        }
        return true;
      } else if (manifestType === "ld") {
        // LOCAL DELIVERY: Check from sst_unloading_dtl
        // unld_loc_code = MANIFEST FROM LOC and (pkgs_received - desp_pkgs) > 0
        // docket_to_loc = MANIFEST TO LOC and docket_to_town = MANIFEST TO TOWN
        if (!toLoc || !toTown) {
          showError("Please select To Location and To Town for Local Delivery validation");
          return false;
        }
        const result = await validateLocalDelivery(docketNo, fromLoc, toLoc, toTown, fromTown, exclude);
        if (!result?.valid) {
          showError(result?.message || `Docket ${docketNo} is not valid for Local Delivery at location ${fromLoc}`);
          return false;
        }
        return true;
      } else {
        // No manifest type selected or unknown type - skip CNS validation
        return true;
      }
    } catch (err) {
      showError(`CNS Validation failed: ${err.message || "Unknown error"}`);
      console.error("CNS Validation error:", err);
      return false;
    }
  };

  // ✅ When docket_no changes, fetch details from API, validate CNS, and auto-fill the row
  // Returns the row updates (filled or cleared fields) so the DataGrid stays in sync
  // with the async fetch. This prevents the grid's internal row state from going stale,
  // which previously caused re-editing the same cell a second time to fail.
  const fetchAndFillDocket = async (index, docketNo) => {
    if (!docketNo) return null;
    try {
      showLoading();
      let docketData = docketCache[docketNo];
      if (!docketData) {
        docketData = await fetchDocketByDocketNo(docketNo);
        if (docketData) {
          setDocketCache((prev) => ({ ...prev, [docketNo]: docketData }));
        }
      }

      let rowUpdate;
      if (docketData) {
        // ✅ Run CNS validation before filling the row
        const isValid = await validateDocketForManifest(docketNo, docketData);
        if (!isValid) {
          // Clear the row's auto-filled fields since validation failed
          rowUpdate = { from_loc: "", to_loc: "", packages: "", weight: "", docket_date: "" };
          setDetails((prev) => {
            const upd = [...prev];
            if (upd[index]) upd[index] = { ...upd[index], ...rowUpdate };
            return upd;
          });
          return rowUpdate;
        }

        rowUpdate = {
          from_loc: docketData.docket_loc || "",
          to_loc: docketData.docket_to_loc || "",
          packages: docketData.docket_tot_pkgs ?? "",
          weight: docketData.docket_act_wt ?? "",
          docket_date: calendarDate(docketData.docket_date),
        };
        setDetails((prev) => {
          const upd = [...prev];
          if (upd[index]) upd[index] = { ...upd[index], ...rowUpdate };
          return upd;
        });
        return rowUpdate;
      } else {
        // Docket not found in API — clear the row's auto-filled fields
        rowUpdate = { from_loc: "", to_loc: "", packages: "", weight: "", docket_date: "" };
        setDetails((prev) => {
          const upd = [...prev];
          if (upd[index]) upd[index] = { ...upd[index], ...rowUpdate };
          return upd;
        });
        showError(`Docket No "${docketNo}" not found`);
        return rowUpdate;
      }
    } catch (err) {
      // On error, clear the row's auto-filled fields
      const rowUpdate = { from_loc: "", to_loc: "", packages: "", weight: "", docket_date: "" };
      setDetails((prev) => {
        const upd = [...prev];
        if (upd[index]) upd[index] = { ...upd[index], ...rowUpdate };
        return upd;
      });
      showError(err.message || "Failed to fetch docket details");
      console.error("Fetch docket error:", err);
      return rowUpdate;
    } finally {
      hideLoading();
    }
  };

  // ✅ Validate vehicle number against Lorry Master
  const validateVehicleNo = async (vehicleNo) => {
    if (!vehicleNo) return;
    try {
      const lorryData = await fetchLorryByVehicleNo(vehicleNo);
      if (!lorryData) {
        showError(`Vehicle No "${vehicleNo}" not found in Lorry Master`);
      }
    } catch (err) {
      showError(err.message || "Failed to validate vehicle number");
      console.error("Validate vehicle no error:", err);
    }
  };

  // ✅ Handle vehicle_no field change – convert to uppercase
  const handleVehicleNoChange = (value) => {
    const upperValue = value.toUpperCase();
    setForm((prev) => ({ ...prev, vehicle_no: upperValue }));
  };

  // ✅ Handle vehicle_no field blur/Enter – validate against Lorry Master
  const handleVehicleNoValidate = () => {
    const vno = form.vehicle_no?.trim();
    if (vno) {
      validateVehicleNo(vno);
    }
  };

  // ✅ Cell change handler (fires only when value actually changes)
  // Returns the async row updates so the DataGrid can commit the fully-updated row.
  const handleCellChange = async (rowIndex, key, value) => {
    updateRow(rowIndex, key, value);
    if (key === "docket_no") {
      return await fetchAndFillDocket(rowIndex, value);
    }
    return null;
  };

  // ✅ Cell edit stop handler (fires when user finishes editing, even if value didn't change)
  // The DataTable's internal onCellEditStop now handles firing onCellChange when
  // the value is unchanged (e.g. pressing Enter/Tab without editing), so we no
  // longer need to call fetchAndFillDocket here — doing so would cause a double
  // API call when the value did change (processRowUpdate already fired it).
  const handleCellEditStop = () => { };

  // ✅ Show Docket — fetch all dockets up to manifest date and display in a selectable table
  const handleShowDocket = async () => {
    if (!form.manifest_date) {
      showError("Please select Manifest Date first");
      return;
    }
    if (!form.from_loc) {
      showError("Please select From Location first");
      return;
    }
    if (!form.manifest_type) {
      showError("Please select Manifest Type first");
      return;
    }

    try {
      showLoading();
      const loadedRows = mode === "edit"
        ? (availableDockets.length ? availableDockets : details).filter((row) => row.docket_no)
        : [];
      const keepSelected = new Set(availableSelectedIds);
      const existingNos = new Set(loadedRows.map((d) => d.docket_no).filter(Boolean));
      let filtered = [];

      if (form.manifest_type === "ld") {
        if (!form.from_town) {
          showError("Please select From Town for Local Delivery");
          return;
        }
        if (!form.to_loc || !form.to_town) {
          showError("Please select To Location and To Town for Local Delivery");
          return;
        }
        const rows = await fetchLocalDeliveryDockets(
          form.from_loc,
          form.to_loc,
          form.to_town,
          form.manifest_date,
          form.from_town
        );
        filtered = (Array.isArray(rows) ? rows : []).filter((d) => !existingNos.has(d.docket_no));
      } else if (form.manifest_type === "lp") {
        if (!form.from_town) {
          showError("Please select From Town for Local Pickup");
          return;
        }
        const rows = await fetchLocalPickupDockets(
          form.from_loc,
          form.from_town,
          form.manifest_date
        );
        filtered = (Array.isArray(rows) ? rows : []).filter((d) => !existingNos.has(d.docket_no));
      } else {
        if (!form.from_town) {
          showError("Please select From Town for Long Haul");
          return;
        }
        const manifested = new Set(
          (await fetchManifestedDockets(form.from_loc, form.from_town)).map((no) => String(no).trim().toUpperCase())
        );
        const allDockets = await fetchAllDockets(true);
        const docketList = Array.isArray(allDockets) ? allDockets : [];
        const manifestDay = calendarDate(form.manifest_date);
        // Line haul uses both stocks. Docket stock is a booking still waiting at
        // this location and town. Unloading stock is packages received here that
        // have not left on a later line haul from this branch.
        filtered = docketList.filter((d) => {
          if ((d.docket_loc || "").toLowerCase() !== form.from_loc.toLowerCase()) return false;
          if ((d.docket_pickup_town || "").trim().toUpperCase() !== form.from_town.trim().toUpperCase()) return false;
          if (manifested.has(String(d.docket_no || "").trim().toUpperCase()) && !existingNos.has(d.docket_no)) return false;
          const docketDay = calendarDate(d.docket_date);
          if (docketDay && manifestDay && docketDay > manifestDay) return false;
          if (existingNos.has(d.docket_no)) return false;
          return true;
        }).map((d) => ({ ...d, stock_from: "Docket stock" }));
        const stock = await fetchLongHaulStockDockets(form.from_loc, form.manifest_date);
        const seen = new Set(filtered.map((d) => String(d.docket_no || "").trim().toUpperCase()));
        (Array.isArray(stock) ? stock : []).forEach((row) => {
          const no = String(row.docket_no || "").trim().toUpperCase();
          const received = Number(row.pkgs_received || 0);
          const desp = Number(row.desp_pkgs || 0);
          if (!no || seen.has(no) || existingNos.has(row.docket_no)) return;
          if (!(received > desp)) return;
          seen.add(no);
          filtered.push({ ...row, stock_from: "Unloading stock" });
        });
      }

      // Map to display format
      const mapped = filtered.map((d) => {
        const pendingPkgs =
          d.pkgs_received != null
            ? Number(d.pkgs_received || 0) - Number(d.desp_pkgs || 0)
            : d.desp_pkgs != null
              ? Number(d.docket_tot_pkgs || 0) - Number(d.desp_pkgs || 0)
              : d.docket_tot_pkgs ?? d.total_pkgs ?? "";
        return {
        docket_no: d.docket_no || "",
        docket_date: calendarDate(d.docket_date),
        docket_loc: d.docket_loc || d.docket_from_loc || "",
        docket_pickup_town: d.docket_pickup_town || d.docket_from_town || "",
        docket_to_loc: d.docket_to_loc || "",
        docket_dly_town: d.docket_dly_town || d.docket_to_town || "",
        cnor_name: d.cnor_name || "",
        cnee_name: d.cnee_name || "",
        docket_tot_pkgs: pendingPkgs,
        docket_act_wt: d.docket_act_wt ?? "",
        docket_chrg_wt: d.docket_chrg_wt ?? "",
        docket_pay_type: d.docket_pay_type || "",
        docket_dispatch_pkgs: pendingPkgs,
        from_loc: d.docket_loc || d.docket_from_loc || "",
        to_loc: d.docket_to_loc || "",
        packages: pendingPkgs,
        weight: d.docket_act_wt ?? d.actual_wt ?? "",
        stock_from: d.stock_from || "",
        unloaded_pkgs: d.stock_from === "Unloading stock" ? Number(d.pkgs_received || 0) : "",
        desp_pkgs: d.stock_from === "Unloading stock" ? Number(d.desp_pkgs || 0) : "",
        docket_data: d,
        };
      });

      const combined = [...loadedRows, ...mapped];
      setAvailableDockets(combined);
      setAvailableSelectedIds(mode === "edit" ? keepSelected : new Set());
      setShowDocketMode(true);
      const docketStockCount = mapped.filter((row) => row.stock_from === "Docket stock").length;
      const unloadingStockCount = mapped.filter((row) => row.stock_from === "Unloading stock").length;
      showInfo(
        mode === "edit"
          ? mapped.length
            ? form.manifest_type === "lh"
              ? `${mapped.length} docket(s) added: ${docketStockCount} from docket stock, ${unloadingStockCount} from unloading stock.`
              : `${mapped.length} docket(s) added to the list. Tick the ones to include and save.`
            : "No more dockets are pending for this manifest."
          : form.manifest_type === "lh"
            ? `Found ${mapped.length} docket(s) up to ${form.manifest_date}: ${docketStockCount} from docket stock, ${unloadingStockCount} from unloading stock where unloaded packages are greater than dispatched packages.`
            : `Found ${mapped.length} docket(s) up to ${form.manifest_date}`
      );
    } catch (err) {
      showError(err.message || "Failed to fetch dockets");
      console.error("Fetch dockets error:", err);
    } finally {
      hideLoading();
    }
  };

  // ✅ Add selected dockets from the available dockets table to the manifest details
  const handleAddSelectedDockets = async (selectedIds) => {
    if (!selectedIds || selectedIds.size === 0) {
      showError("Please select at least one docket to add");
      return;
    }

    const selectedDockets = availableDockets.filter((d, idx) => selectedIds.has(idx));
    if (!selectedDockets.length) {
      showError("No valid dockets selected");
      return;
    }

    // Validate each selected docket against CNS rules
    const validDockets = [];
    for (const d of selectedDockets) {
      const isValid = await validateDocketForManifest(d.docket_no, d.docket_data);
      if (isValid) {
        validDockets.push({
          docket_no: d.docket_no,
          docket_date: d.docket_date,
          from_loc: d.from_loc,
          to_loc: d.to_loc,
          packages: d.packages,
          weight: d.weight,
        });
      }
    }

    if (!validDockets.length) {
      showError("None of the selected dockets passed validation");
      return;
    }

    setDetails((prev) => [...prev, ...validDockets]);
    setAvailableDockets((prev) => prev.filter((d, idx) => !selectedIds.has(idx)));
    setAvailableSelectedIds(new Set());
    setShowDocketMode(false);
    showSuccess(`${validDockets.length} docket(s) added to manifest`);
  };

  // ✅ Map form fields to DB header columns
  const mapFormToHeader = () => ({
    division_code: localStorage.getItem("division_code") || "",
    mnf_loc: getSessionLocCode() || form.from_loc,
    mnf_date: form.manifest_date || null,
    mnf_to_loc: form.to_loc,
    mnf_from_town: form.from_town || "",
    mnf_to_town: form.to_town || "",
    desp_veh_no: form.vehicle_no,
    loaded_by: form.driver_name,
    driver_mobile: form.driver_mobile || "",
    mnf_type: form.manifest_type || "",
    mnf_no_of_pkgs: computedTotals.total_pkgs,
    mnf_actual_wt: computedTotals.total_wt,
    mnf_no_of_dwb: computedTotals.total_dockets,
    aud_user: form.remarks || "",
    aud_loc: getSessionLocCode() || form.from_loc || "",
  });

  // ✅ Map detail rows to DB detail columns (skip rows with missing required fields)
  const mapDetailsToDb = () =>
    details
      .filter((row) => row.docket_no && row.docket_no.trim() !== "")
      .map((row) => ({
        dwb_no: row.docket_no,
        dwb_date: calendarDate(row.docket_date) || null,
        dwb_loc: row.from_loc,
        dwb_to_loc: row.to_loc,
        dwb_pkgs: parseFloat(row.packages) || 0,
        dwb_actual_wt: parseFloat(row.weight) || 0,
        dwb_charged_wt: parseFloat(row.weight) || 0,
        mnf_pkgs: parseFloat(row.packages) || 0,
      }));

  // ✅ Map DB header to form fields
  const mapHeaderToForm = (hdr) => ({
    manifest_no: hdr.mnf_no || "",
    manifest_date: showDate(hdr.mnf_date),
    from_loc: hdr.mnf_loc || "",
    from_town: hdr.mnf_from_town || "",
    to_loc: hdr.mnf_to_loc || "",
    to_town: hdr.mnf_to_town || "",
    vehicle_no: hdr.desp_veh_no || "",
    driver_name: hdr.loaded_by || "",
    driver_mobile: hdr.driver_mobile || "",
    manifest_type: hdr.mnf_type || "",
    no_of_docket: hdr.mnf_no_of_dwb ?? "",
    total_wt: hdr.mnf_actual_wt ?? "",
    total_pkgs: hdr.mnf_no_of_pkgs ?? "",
    remarks: hdr.aud_user || "",
  });

  const showDate = calendarDate;

  // ✅ Map a saved manifest line onto the docket grid
  const mapDetailToForm = (dtl) => {
    const pkgs = dtl.mnf_pkgs ?? dtl.dwb_pkgs ?? "";
    const weight = dtl.dwb_actual_wt ?? "";
    return {
      docket_no: dtl.dwb_no || "",
      docket_date: showDate(dtl.docket_date || dtl.dwb_date),
      docket_loc: dtl.docket_loc || dtl.dwb_loc || "",
      docket_pickup_town: dtl.docket_pickup_town || "",
      docket_to_loc: dtl.docket_to_loc || dtl.dwb_to_loc || "",
      docket_dly_town: dtl.docket_dly_town || "",
      cnor_name: dtl.cnor_name || "",
      cnee_name: dtl.cnee_name || "",
      docket_tot_pkgs: pkgs,
      docket_act_wt: weight,
      docket_chrg_wt: dtl.docket_chrg_wt || dtl.dwb_charged_wt || weight,
      docket_pay_type: dtl.docket_pay_type || "",
      docket_dispatch_pkgs: pkgs,
      from_loc: dtl.dwb_loc || dtl.docket_loc || "",
      to_loc: dtl.dwb_to_loc || dtl.docket_to_loc || "",
      packages: pkgs,
      weight,
    };
  };

  // ✅ Fetch manifest data from DB and populate form
  const fetchAndLoadManifest = async (mnfNo) => {
    try {
      showLoading();
      const data = await fetchManifestByNo(mnfNo);

      if (!data || !data.header) {
        showError("Manifest not found");
        return false;
      }

      const hdr = data.header;
      const dtls = data.details || [];
      const loginLoc = getSessionLocCode();
      if (!loginLoc || !sameLoc(hdr.mnf_loc, loginLoc)) {
        showError("You can only open manifests of your login branch");
        return false;
      }

      const rows = dtls.map(mapDetailToForm);
      setForm({ ...mapHeaderToForm(hdr), from_loc: loginLoc });
      setDetails(rows);
      setAvailableDockets(rows);
      setAvailableSelectedIds(new Set(rows.map((row) => row.docket_no).filter(Boolean)));
      setShowDocketMode(true);

      originalKey.current = {
        mnf_no: hdr.mnf_no,
        mnf_loc: hdr.mnf_loc,
        mnf_date: showDate(hdr.mnf_date),
      };

      setMode("edit");
      // setIsSearchActive(false);
      showInfo("Manifest loaded successfully");
      return true;
    } catch (err) {
      handleClear();
      showError(err.message || "Failed to fetch manifest");
      console.error("Fetch manifest error:", err);
      return false;
    } finally {
      hideLoading();
    }
  };

  // ==================== BUTTON HANDLERS ====================

  // ✅ Create New — clear form
  const handleCreateNew = () => {
    setForm(blankManifestForm());
    setDetails([]);
    setAvailableDockets([]);
    setAvailableSelectedIds(new Set());
    originalKey.current = null;
    setMode("create");
    setIsSearchActive(false);
    showInfo("New manifest form ready");
  };

  // ✅ Edit/View — first click enables the field, second click (after typing) fetches data
  const handleEditView = async () => {
    const mnfNo = form.manifest_no.trim();
    handleClear()
    setAvailableDockets([]);

    if (!mnfNo && !isSearchActive) {
      // First click: enable the manifest_no field so user can type
      setIsSearchActive(true);
      showInfo("Type the Manifest No in the field and click Enter/Tab");
      return;
    }

    if (!mnfNo && isSearchActive) {
      showError("Please type a Manifest No first");
      return;
    }

    // Fetch data from DB
    await fetchAndLoadManifest(mnfNo);
  };

  // ✅ Clear — reset form and details
  const handleClear = () => {
    setForm(blankManifestForm());
    setDetails([]);
    setAvailableDockets([]);
    setAvailableSelectedIds(new Set());
    originalKey.current = null;
    setMode("create");
    setIsSearchActive(false);
    showInfo("Form cleared");
  };

  // ✅ Print — open print window with professionally formatted manifest
  const handlePrint = async () => {
    if (!form.manifest_no) {
      showError("Please load a manifest before printing");
      return;
    }

    try {
      showLoading();

      const manifestTypeLabels = { lp: "Local Pickup", lh: "Long Haul", ld: "Local Delivery" };

      // Format date helper
      const formatDate = (dateStr) => {
        if (!dateStr) return "";
        const d = new Date(dateStr);
        const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        return `${String(d.getDate()).padStart(2, "0")}-${months[d.getMonth()]}-${d.getFullYear()}`;
      };

      const now = new Date();
      const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const printDate = `${String(now.getDate()).padStart(2, "0")}-${months[now.getMonth()]}-${now.getFullYear()}`;
      const printTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

      const filteredDocketRows = details.filter((row) => row.docket_no && row.docket_no.trim() !== "");

      // Get tenant config for logo and company name
      const tenantConfig = getTenantConfig();
      const tenantName = tenantConfig?.tenant_name || localStorage.getItem("company_name") || "ABC LOGISTICS PRIVATE LIMITED";
      const tenantAddress = tenantConfig?.tenant_address || localStorage.getItem("company_address") || "Regd Office : Address | GSTIN | Phone | Email | Website";

      // Convert logo to base64 for embedding
      const logoUrl = tenantConfig?.logo_url || logoImgFallback;
      let logoBase64 = "";
      try {
        const response = await fetch(logoUrl);
        const blob = await response.blob();
        logoBase64 = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
      } catch {
        // If logo fetch fails, use fallback
        try {
          const response = await fetch(logoImgFallback);
          const blob = await response.blob();
          logoBase64 = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
        } catch {
          logoBase64 = "";
        }
      }

      const qrCodeSvg = `<span style="font-size:10px;font-family:monospace;">${form.manifest_no.replace(/./g, "|")}</span>`;

      const currentUser = localStorage.getItem("user_name") || "ADMIN";

      const printContent = `
      <html>
      <head>
        <title>Manifest #${form.manifest_no}</title>
        <style>
          @page { margin: 1.5in 8mm 8mm 8mm; }
          @page :first { margin: 8mm; }
          * { box-sizing: border-box; }
          body {
            font-family: "Courier New", Courier, monospace;
            margin: 0;
            padding: 0;
            color: #000;
            font-size: 10px;
            line-height: 1.3;
          }
          .print-container { padding: 5px 8px; }

          /* Box-drawing style using borders */
          .main-border { border: 2px solid #000; }
          .top-border { border-top: 2px solid #000; }
          .bottom-border { border-bottom: 2px solid #000; }
          .left-border { border-left: 2px solid #000; }
          .right-border { border-right: 2px solid #000; }

          /* Company Header */
          .company-header {
            text-align: center;
            border: 2px solid #000;
            padding: 6px 10px;
            margin-bottom: 0;
          }
          .company-header .logo-img {
            max-height: 60px;
            max-width: 200px;
            margin-bottom: 4px;
          }
          .company-header .company-name {
            font-size: 13px;
            font-weight: bold;
            margin-top: 2px;
          }
          .company-header .company-address {
            font-size: 9px;
            color: #333;
            margin-top: 2px;
          }

          /* Info Row - two column label-value */
          .info-table {
            width: 100%;
            border-collapse: collapse;
            border: 2px solid #000;
            border-top: none;
          }
          .info-table td {
            border: 1px solid #000;
            padding: 3px 5px;
            font-size: 10px;
            vertical-align: top;
          }
          .info-table td.label {
            font-weight: bold;
            width: 140px;
            white-space: nowrap;
            background: #f0f0f0;
          }

          /* Docket Table */
          .docket-table {
            width: 100%;
            border-collapse: collapse;
            border: 2px solid #000;
            border-top: none;
          }
          .docket-table th, .docket-table td {
            border: 1px solid #000;
            padding: 3px 4px;
            font-size: 9px;
          }
          .docket-table th {
            background: #e0e0e0;
            font-weight: bold;
            text-align: center;
            font-size: 9px;
          }
          .docket-table td.num { text-align: right; }
          .docket-table td.center { text-align: center; }

          /* Section border */
          .section-border {
            border: 2px solid #000;
            border-top: none;
            padding: 5px 8px;
          }

          .signature-table {
            width: 100%;
            border-collapse: collapse;
            border: 2px solid #000;
            border-top: none;
          }
          .signature-table td {
            border: 1px solid #000;
            padding: 5px 8px;
            font-size: 10px;
            vertical-align: top;
            height: 50px;
          }
          .signature-table td.label {
            font-weight: bold;
            background: #f0f0f0;
          }

          /* Footer */
          .print-footer-table {
            width: 100%;
            border-collapse: collapse;
            border: 2px solid #000;
            border-top: none;
          }
          .print-footer-table td {
            border: 1px solid #000;
            padding: 3px 5px;
            font-size: 9px;
          }

          .checklist-item {
            display: inline-block;
            margin-right: 12px;
            font-size: 10px;
          }

          @media print {
            body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .no-print { display: none; }
            .info-table td.label { background: #f0f0f0 !important; }
            .docket-table th { background: #e0e0e0 !important; }
            .signature-table td.label { background: #f0f0f0 !important; }
          }
        </style>
      </head>
      <body>
        <div class="print-container">

          <!-- COMPANY HEADER -->
          <div class="company-header">
            ${logoBase64 ? `<img src="${logoBase64}" alt="Logo" class="logo-img" />` : '<div class="logo-img" style="font-size:14px;font-weight:bold;letter-spacing:2px;">[ COMPANY LOGO ]</div>'}
            <div class="company-name">${tenantName}</div>
            <div class="company-address">${tenantAddress}</div>
          </div>

          <!-- MANIFEST INFO ROW -->
          <table class="info-table">
            <tr>
              <td class="label">MANIFEST NO</td>
              <td>${form.manifest_no}</td>
              <td class="label">DATE</td>
              <td>${formatDate(form.manifest_date)}</td>
              <td class="label">TIME</td>
              <td>${printTime}</td>
              <td class="label">PAGE</td>
              <td>1 OF 1</td>
            </tr>
          </table>

          <!-- ROUTE INFO -->
          <table class="info-table">
            <tr>
              <td class="label">FROM</td>
              <td>${form.from_loc}${form.from_town ? "(" + form.from_town + ")" : ""}</td>
              <td class="label">TO</td>
              <td>${form.to_loc}${form.to_town ? "(" + form.to_town + ")" : ""}</td>
              <td class="label">TYPE</td>
              <td>${manifestTypeLabels[form.manifest_type] || form.manifest_type}</td>
            </tr>
          </table>

          <!-- VEHICLE INFO -->
          <table class="info-table">
            <tr>
              <td class="label">VEHICLE NO</td>
              <td>${form.vehicle_no}</td>
              <td class="label">DRIVER</td>
              <td>${form.driver_name}</td>
              <td class="label">MOBILE</td>
              <td>${form.driver_mobile}</td>
            </tr>
          </table>

          <!-- EXTRA INFO ROW (optional fields with fallback) -->
          <table class="info-table">
            <tr>
              <td class="label">VEHICLE TYPE</td>
              <td>${form.vehicle_type || "OWN VEHICLE"}</td>
              <td class="label">SEAL NO</td>
              <td colspan="3">${form.seal_no || ""}</td>
            </tr>
          </table>

          <!-- DOCKET TABLE HEADER -->
          <table class="docket-table" style="margin-top:2px;">
            <thead>
              <tr>
                <th style="width:25px;">SR</th>
                <th>DOCKET NO</th>
                <th style="width:60px;">DOCKET DATE</th>
                <th style="width:45px;">FROM</th>
                <th style="width:45px;">TO</th>
                <th style="width:35px;">PKGS</th>
                <th style="width:45px;">ACT WT</th>
                <th style="width:80px;">EWB NO</th>
                <th style="width:70px;">EWB EXPIRY</th>
                <th>REMARKS</th>
              </tr>
            </thead>
            <tbody>
              ${(() => {
          if (filteredDocketRows.length === 0) {
            return '<tr><td colspan="10" style="text-align:center;padding:20px;font-style:italic;font-size:10px;">No dockets added</td></tr>';
          }
          return filteredDocketRows.map(
            (row, idx) => {
              const docketDate = row.docket_date ? formatDate(row.docket_date) : "";
              const ewbNo = row.ewb_no || "";
              const ewbExpiry = row.ewb_expiry ? formatDate(row.ewb_expiry) : "";
              const remarks = row.remarks || "";
              return `
                      <tr>
                        <td class="center">${idx + 1}</td>
                        <td class="center">${row.docket_no}</td>
                        <td class="center">${docketDate}</td>
                        <td class="center">${row.from_loc}</td>
                        <td class="center">${row.to_loc}</td>
                        <td class="num">${row.packages}</td>
                        <td class="num">${row.weight}</td>
                        <td class="center">${ewbNo}</td>
                        <td class="center">${ewbExpiry}</td>
                        <td>${remarks}</td>
                      </tr>
                    `;
            }
          ).join("");
        })()}
              ${(() => {
          // Add empty rows to fill space
          const emptyRows = Math.max(0, 6 - filteredDocketRows.length);
          let html = "";
          for (let i = 0; i < emptyRows; i++) {
            html += '<tr><td colspan="10" style="border:none;height:18px;">&nbsp;</td></tr>';
          }
          return html;
        })()}
            </tbody>
          </table>

          <!-- TOTALS ROW -->
          <table class="info-table">
            <tr style="font-weight:bold;">
              <td class="label">TOTAL DOCKETS</td>
              <td>${computedTotals.total_dockets}</td>
              <td class="label">TOTAL PKGS</td>
              <td>${computedTotals.total_pkgs}</td>
              <td class="label">ACT WT</td>
              <td>${computedTotals.total_wt} KG</td>
            </tr>
          </table>

          <!-- SPECIAL INSTRUCTIONS -->
          <table class="info-table">
            <tr>
              <td class="label">SPECIAL INSTRUCTIONS</td>
              <td colspan="5">${form.remarks || ""}</td>
            </tr>
          </table>

          <!-- CHECKLIST -->
          <table class="info-table">
            <tr>
              <td colspan="6" style="padding:5px 8px;">
                <span class="checklist-item">☐ Vehicle Checked</span>
                <span class="checklist-item">☐ Documents Verified</span>
                <span class="checklist-item">☐ Seal Applied</span>
                <span class="checklist-item">☐ GPS Active</span>
              </td>
            </tr>
          </table>

          <!-- SIGNATURES -->
          <table class="signature-table">
            <tr>
              <td class="label" style="width:33%;">Prepared By</td>
              <td class="label" style="width:34%;">Checked By</td>
              <td class="label" style="width:33%;">Driver Signature</td>
            </tr>
            <tr>
              <td style="height:40px;vertical-align:bottom;">
                <div style="margin-top:15px;">Name: ${localStorage.getItem("user_name") || ""}</div>
                <div>Sign: __________________</div>
              </td>
              <td style="height:40px;vertical-align:bottom;">
                <div style="margin-top:25px;">__________________</div>
              </td>
              <td style="height:40px;vertical-align:bottom;">
                <div style="margin-top:25px;">__________________</div>
              </td>
            </tr>
          </table>

          <!-- FOOTER -->
          <table class="print-footer-table">
            <tr>
              <td style="width:35%;">Printed On : ${printDate} ${printTime}</td>
              <td style="width:30%;">Printed By : ${currentUser}</td>
              <td style="width:35%;text-align:right;">
                ${qrCodeSvg ? qrCodeSvg : '<span style="font-size:10px;">' + form.manifest_no.replace(/./g, "|") + '</span>'}
              </td>
            </tr>
          </table>

        </div>
      </body>
      </html>
    `;

      openPrintDocument({
        html: printContent,
        title: `Manifest #${form.manifest_no}`,
        features: "width=900,height=700",
        autoPrint: true,
      });
    } catch (err) {
      showError("Print failed: " + (err.message || "Unknown error"));
      console.error("Print error:", err);
    } finally {
      hideLoading();
    }
  };

  // ✅ Save — create or update based on mode
  const handleSave = async () => {
    if (!form.from_loc) {
      showError("From Location is required");
      return;
    }
    if (!form.manifest_date) {
      showError("Manifest Date is required");
      return;
    }
    if (availableSelectedIds.size === 0) {
      showError("Please select at least one docket to save the manifest");
      return;
    }
    if (form.driver_mobile && form.driver_mobile.length !== 10) {
      showError("Driver Mobile number must be exactly 10 digits");
      return;
    }

    try {
      showLoading();

      const header = mapFormToHeader();
      const detailRows = availableDockets
        .filter((d) => availableSelectedIds.has(d.docket_no))
        .map((row) => ({
          dwb_no: row.docket_no,
          dwb_date: calendarDate(row.docket_date) || null,
          dwb_loc: row.from_loc,
          dwb_to_loc: row.to_loc,
          dwb_pkgs: parseFloat(row.packages) || 0,
          dwb_actual_wt: parseFloat(row.weight) || 0,
          dwb_charged_wt: parseFloat(row.weight) || 0,
          mnf_pkgs: parseFloat(row.packages) || 0,
        }));

      if (mode === "create") {
        const response = await createManifest(header, detailRows);
        if (response.success) {
          const newMnfNo = response.data?.mnf_no;
          showSuccess(`Manifest #${newMnfNo} saved successfully`);

          setForm((prev) => ({ ...prev, manifest_no: newMnfNo }));
          originalKey.current = {
            mnf_no: newMnfNo,
            mnf_loc: header.mnf_loc,
            mnf_date: header.mnf_date,
          };
          setMode("edit");
        } else {
          showError(response.message || "Failed to save manifest");
        }
      } else if (mode === "edit") {
        if (!originalKey.current) {
          showError("No manifest key found for update");
          return;
        }
        const { mnf_no, mnf_loc, mnf_date } = originalKey.current;
        const response = await updateManifest(
          mnf_no,
          mnf_loc,
          mnf_date,
          header,
          detailRows
        );
        if (response.success) {
          showSuccess("Manifest updated successfully");
        } else {
          showError(response.message || "Failed to update manifest");
        }
      }
    } catch (err) {
      showError(err.message || "Failed to save manifest");
      console.error("Save manifest error:", err);
    } finally {
      hideLoading();
    }
  };

  const mobileError = !!form.driver_mobile && form.driver_mobile.length !== 10;

  const headerFields = [
    { name: "manifest_no", label: "Manifest No", inputProps: { inputMode: "numeric" } },
    { name: "manifest_type", label: "Manifest Type", type: "select", options: [{ label: "Local Pickup", value: "lp" }, { label: "Long Haul", value: "lh" }, { label: "Local Delivery", value: "ld" }] },
    { name: "manifest_date", label: "Manifest Date", type: "date", slotProps: { inputLabel: { shrink: true } } },
    { name: "from_loc", label: "From Location", type: "select", options: locationOptions, disabled: true },
    { name: "from_town", label: "From Town", type: "select", options: townFieldOptions.from },
    { name: "to_loc", label: "To Location", type: "select", options: locationOptions },
    { name: "to_town", label: "To Town", type: "select", options: townFieldOptions.to },
    { name: "vehicle_no", label: "Vehicle No" },
    { name: "driver_name", label: "Driver Name" },
    { name: "driver_mobile", label: "Driver Mobile", inputProps: { inputMode: "numeric", maxLength: 10 }, error: mobileError, helperText: mobileError ? "Mobile number must be 10 digits" : "" },
    { name: "total_dockets", label: "No of Dockets", type: "number", disabled: true, value: computedTotals.total_dockets, slotProps: { input: { readOnly: true } } },
    { name: "total_wt", label: "Total Weight", type: "number", disabled: true, value: computedTotals.total_wt, slotProps: { input: { readOnly: true } } },
    { name: "total_pkgs", label: "Total Packages", type: "number", disabled: true, value: computedTotals.total_pkgs, slotProps: { input: { readOnly: true } } },
    { name: "docket_btn", },
    { name: "remarks", label: "Remarks", multiline: true, rows: 1, fullSpan: true },
  ];

  const sectionHeaderStyle = {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    flexWrap: "wrap",
  };

  return (
    <MainLayout>
      <PageBody title="Manifest Entry">
        {/* ✅ Top Toolbar */}
        <div className="pageToolbar" style={{ alignItems: "center" }}>
          <Tooltip title="Create New">
            <IconButton onClick={handleCreateNew} size="small" sx={{ color: "#7e22ce", "&:hover": { background: "#f3e8ff" } }}>
              <NoteAddIcon />
            </IconButton>
          </Tooltip>
          <Tooltip title="Edit / View">
            <IconButton onClick={handleEditView} size="small" sx={{ color: "#7e22ce", "&:hover": { background: "#f3e8ff" } }}>
              <EditIcon />
            </IconButton>
          </Tooltip>
          <Tooltip title="Clear">
            <IconButton onClick={handleClear} size="small" sx={{ color: "#dc2626", "&:hover": { background: "#fee2e2" } }}>
              <ResetIcon />
            </IconButton>
          </Tooltip>
          <Tooltip title="Save">
            <IconButton onClick={handleSave} size="small" sx={{ color: "#16a34a", "&:hover": { background: "#dcfce7" } }}>
              <SaveIcon />
            </IconButton>
          </Tooltip>
          <Tooltip title="Print">
            <IconButton onClick={handlePrint} size="small" sx={{ color: "#2563eb", "&:hover": { background: "#dbeafe" } }}>
              <PrintIcon />
            </IconButton>
          </Tooltip>
          <span
            style={{
              marginLeft: "auto",
              fontSize: 13,
              fontWeight: 600,
              color: mode === "create" ? "#16a34a" : "#ca8a04",
              background: mode === "create" ? "#dcfce7" : "#fef9c3",
              padding: "4px 12px",
              borderRadius: 12,
            }}
          >
            {isSearchActive
              ? "Type Manifest No & press Enter"
              : mode === "create"
                ? "CREATE"
                : "EDIT"}
          </span>
        </div>

        {/* ✅ Header Form */}
        <FormPanel>
          {headerFields.map((f) => {
            const value = f.value !== undefined ? f.value : (form[f.name] ?? "");

            if (f.type === "select") {
              return (
                <MuiSelect key={f.name} label={f.label} name={f.name} value={value}
                  onChange={(name, val) => setForm((prev) => ({ ...prev, [name]: val }))}
                  options={f.options} disabled={f.disabled} />
              );
            }

            let onChange, onKeyDown, onBlur, disabled, autoFocus;

            if (f.name === "manifest_no") {
              disabled = mode === "create" && !isSearchActive;
              autoFocus = isSearchActive;
              onChange = (e) => setForm((prev) => ({ ...prev, manifest_no: e.target.value.replace(/\D/g, "") }));
              onKeyDown = (e) => { if (e.key === "Enter" && isSearchActive) { const v = form.manifest_no.trim(); if (v) fetchAndLoadManifest(v); } };
              onBlur = () => { const v = form.manifest_no.trim(); if (v && isSearchActive) fetchAndLoadManifest(v); };
            } else if (f.name === "vehicle_no") {
              onChange = (e) => handleVehicleNoChange(e.target.value);
              onKeyDown = (e) => { if (e.key === "Enter") handleVehicleNoValidate(); };
              onBlur = handleVehicleNoValidate;
            } else if (f.name === "driver_mobile") {
              onChange = (e) => setForm((prev) => ({ ...prev, driver_mobile: e.target.value.replace(/\D/g, "").slice(0, 10) }));
            } else {
              onChange = (e) => setForm((prev) => ({ ...prev, [f.name]: e.target.value }));
              disabled = f.disabled;
            }

            const field = (
              <TextField key={f.name} size="small" label={f.label} fullWidth sx={fieldSx}
                type={f.type || "text"} value={value}
                onChange={onChange} disabled={disabled} autoFocus={autoFocus}
                multiline={f.multiline} rows={f.rows}
                inputProps={f.inputProps} error={f.error} helperText={f.helperText}
                slotProps={f.slotProps} onKeyDown={onKeyDown} onBlur={onBlur}
              />
            );

            if (f.name === "docket_btn") {
              return (
                <div key={f.name} style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                  {/* <div style={{ flex: 1 }}>{field}</div> */}
                  <Button
                    variant="contained"
                    onClick={handleShowDocket}
                    sx={{
                      background: "linear-gradient(135deg, #7e22ce, #a855f7)",
                      "&:hover": { background: "linear-gradient(135deg, #6b21a8, #9333ea)" },
                      textTransform: "none",
                      fontWeight: 600,
                      fontSize: 13,
                      borderRadius: 2,
                      whiteSpace: "nowrap",
                      minWidth: 120,
                      height: 35,
                      marginTop: 0,
                    }}
                  >
                    {mode === "edit" ? "Add Docket" : "Show Docket"}
                  </Button>
                </div>
              );
            }

            return f.fullSpan
              ? <div key={f.name} style={{ gridColumn: "1 / -1" }}>{field}</div>
              : field;
          })}
        </FormPanel>

        {/* <div style={sectionHeaderStyle}>
          <h3>Docket Details</h3>
        </div>
        <DataTable
          columns={detailColumns}
          rows={details}
          getKey={(row, index) => index}
          actions={[]}
          editable
          singleClick
          checkboxSelection
          onCellChange={handleCellChange}
          onCellEditStop={handleCellEditStop}
        /> */}


        <>
          <div style={sectionHeaderStyle}>
            <h3>
              {form.manifest_type === "lh"
                ? `Docket stock and unloading stock (up to ${form.manifest_date})`
                : `Docket Details (up to ${form.manifest_date})`}
            </h3>
          </div>
          <DataTable
            columns={form.manifest_type === "lh"
              ? [
                  srNoColumn,
                  detailColumns[0],
                  { key: "stock_from", label: "Stock", minWidth: 150 },
                  { key: "unloaded_pkgs", label: "Unloaded", minWidth: 90 },
                  { key: "desp_pkgs", label: "Desp Pkgs", minWidth: 90 },
                  ...detailColumns.slice(1),
                ]
              : [srNoColumn, ...detailColumns]}
            rows={availableDockets}
            getKey={(row, index) => row.docket_no || `row-${index}`}
            actions={[]}
            checkboxSelection
            rowSelectionModel={availableSelectedIds}
            onRowSelectionModelChange={(model) => {
              const picked = model?.ids instanceof Set ? model.ids : new Set(Array.isArray(model) ? model : []);
              if (model?.type === "exclude") {
                setAvailableSelectedIds(new Set(
                  availableDockets.map((row) => row.docket_no).filter((id) => id && !picked.has(id))
                ));
              } else {
                setAvailableSelectedIds(picked);
              }
            }}
            autoHeight
            scroll={{ horizontal: true }}

          />
        </>


        <CommonAlertDialog dialog={dialog} onClose={closeAlert} />
        <LoadingOverlay isLoading={isLoading} message="Please wait..." />
      </PageBody>
    </MainLayout>
  );
}