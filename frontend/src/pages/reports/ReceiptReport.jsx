import { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import MainLayout from "../../layouts/MainLayout";
import { DataTable, PageBody } from "../../components/common/MasterPage";
import useAlert from "../../components/common/UseAlert";
import CommonAlertDialog from "../../components/common/CommonAlertDialog";
import { fetchAllReceipts, deleteMoneyReceipt } from "../../utils/moneyReceipt";
import { fetchAllLocations } from "../../utils/locationMaster";
import { RefreshIcon, ExportIcon, CloseIcon, EditIcon, DeleteIcon } from "../../components/common/icons";
import { IconButton, Tooltip, Button, TextField, Autocomplete } from "@mui/material";
import moment from "moment";
import { getDateFormat } from "../../utils/tenantService";

const REASONS = {
  1: "Paid Booking",
  2: "To Pay Delivery",
  3: "Bill Collection",
  4: "Bill Collection",
};

const columns = [
  { key: "mr_no", label: "Receipt No", minWidth: 140, align: "left" },
  { key: "mr_date", label: "Receipt Date", minWidth: 110, frozen: true },
  { key: "loc_label", label: "Branch", minWidth: 140, align: "left" },
  { key: "customer", label: "Customer", minWidth: 220, align: "left" },
  { key: "reason_label", label: "Reason", minWidth: 140, align: "left" },
  { key: "pay_mode", label: "Mode", minWidth: 100 },
  { key: "chq_utr_no", label: "Cheque / UTR", minWidth: 140, align: "left" },
  { key: "receiver_bank", label: "Bank", minWidth: 140, align: "left" },
  { key: "bill_amt", label: "Bill Amt", minWidth: 100 },
  { key: "taxable_received", label: "Taxable Amt Received", minWidth: 160 },
  { key: "gst_received", label: "GST Received", minWidth: 120 },
  { key: "received_amt", label: "Net Received", minWidth: 120 },
  { key: "tds_rate", label: "TDS Rate %", minWidth: 100 },
  { key: "tds_amt", label: "TDS", minWidth: 80 },
  { key: "deduction_amt", label: "Deduction", minWidth: 100 },
  { key: "adjusted_amt", label: "Adjusted", minWidth: 100 },
  { key: "unadjusted_amt", label: "Unadjusted", minWidth: 110 },
  { key: "remarks", label: "Remarks", minWidth: 160, align: "left" },
];

const toDate = (v) => {
  if (!v) return "";
  const m = moment(v);
  return m.isValid() ? m.format(getDateFormat()) : String(v);
};

const money = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n.toFixed(2) : "0.00";
};

const AMOUNT_KEYS = [
  "bill_amt",
  "taxable_received",
  "gst_received",
  "received_amt",
  "tds_amt",
  "deduction_amt",
  "adjusted_amt",
  "unadjusted_amt",
];

const totalClipStyle = {
  overflow: "hidden",
  width: "100%",
  position: "relative",
  background: "#f3e8ff",
  borderTop: "2px solid #7c3aed",
  height: 28,
  boxSizing: "border-box",
};

const totalCellStyle = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "0 4px",
  boxSizing: "border-box",
  fontSize: 12,
  fontWeight: 700,
  color: "#4c1d95",
  overflow: "hidden",
  whiteSpace: "nowrap",
};

function ReceiptTotalRow({ totals }) {
  const clipRef = useRef(null);
  const rowRef = useRef(null);
  const fields = ["__check__", "actions", ...columns.map((c) => c.key)];

  useLayoutEffect(() => {
    let frame = 0;
    const sync = () => {
      const clip = clipRef.current;
      const row = rowRef.current;
      if (!clip || !row) return;
      const clipBox = clip.getBoundingClientRect();
      const headers = document.querySelectorAll(".receipt-report-page .MuiDataGrid-columnHeader[data-field]");
      const visibleWidth = (box) => {
        const left = Math.max(box.left, clipBox.left);
        const right = Math.min(box.right, clipBox.right);
        return Math.max(0, right - left);
      };
      const byField = new Map();
      headers.forEach((header) => {
        const field = header.getAttribute("data-field");
        if (!field) return;
        const prev = byField.get(field);
        if (!prev || visibleWidth(header.getBoundingClientRect()) > visibleWidth(prev.getBoundingClientRect())) {
          byField.set(field, header);
        }
      });
      Array.from(row.children).forEach((cell) => {
        const header = byField.get(cell.getAttribute("data-field"));
        if (!header) return;
        const box = header.getBoundingClientRect();
        cell.style.left = `${box.left - clipBox.left}px`;
        cell.style.width = `${Math.max(0, Math.round(box.width))}px`;
      });
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(sync);
    };
    sync();
    const timers = [50, 250, 600].map((ms) => window.setTimeout(sync, ms));
    const page = document.querySelector(".receipt-report-page");
    const ro = page ? new ResizeObserver(schedule) : null;
    if (page && ro) ro.observe(page);
    page?.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      cancelAnimationFrame(frame);
      ro?.disconnect();
      page?.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
    };
  }, [totals]);

  return (
    <div ref={clipRef} style={totalClipStyle}>
      <div ref={rowRef} style={{ position: "relative", width: "100%", height: "100%" }}>
        {fields.map((key) => (
          <div
            key={key}
            data-field={key}
            style={{
              ...totalCellStyle,
              position: "absolute",
              top: 0,
              height: "100%",
              justifyContent: key === "mr_no" ? "flex-start" : "center",
              paddingLeft: key === "mr_no" ? 8 : 4,
            }}
          >
            {key === "mr_no" ? "TOTAL" : AMOUNT_KEYS.includes(key) ? money(totals[key]) : ""}
          </div>
        ))}
      </div>
    </div>
  );
}

const receiptSeq = (no) => {
  const digits = String(no || "").replace(/\D/g, "");
  const tail = digits.slice(-6);
  const n = parseInt(tail, 10);
  return Number.isFinite(n) ? n : 0;
};

export default function ReceiptReport() {
  const navigate = useNavigate();
  const { dialog, closeAlert, showError, showSuccess, showWarning } = useAlert();
  const [raw, setRaw] = useState([]);
  const [locations, setLocations] = useState([]);
  const [selectedRow, setSelectedRow] = useState(null);
  const [searchText, setSearchText] = useState("");
  const [fBranch, setFBranch] = useState("");
  const [fReason, setFReason] = useState("");
  const [dFrom, setDFrom] = useState("");
  const [dTo, setDTo] = useState("");

  const load = () => {
    fetchAllReceipts()
      .then((d) => setRaw(Array.isArray(d) ? d : []))
      .catch((e) => showError(e.message || "Failed to fetch receipts"));
  };

  useEffect(() => {
    load();
    fetchAllLocations().then((d) => setLocations(Array.isArray(d) ? d : [])).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lMap = useMemo(() => {
    const m = {};
    (locations || []).forEach((l) => { if (l.loc_code) m[l.loc_code] = l; });
    return m;
  }, [locations]);

  const rows = useMemo(() => raw.map((r) => {
    const received = parseFloat(r.received_amt) || 0;
    const adjusted = parseFloat(r.adjusted_amt) || 0;
    const unadjusted = Math.max(0, received - adjusted);
    const bill = parseFloat(r.bill_amt) || 0;
    const lineTax = parseFloat(r.line_taxable) || 0;
    const lineGst = parseFloat(r.line_gst) || 0;
    const hasLines = lineTax > 0.009 || lineGst > 0.009;
    const taxableReceived = hasLines ? lineTax : Math.round((bill / 1.18) * 100) / 100;
    const gstReceived = hasLines ? lineGst : Math.round((bill - taxableReceived) * 100) / 100;
    const loc = lMap[r.loc_code];
    const code = String(r.bp_code ?? "").trim();
    const name = String(r.bp_name ?? "").trim();
    return {
      ...r,
      id: r.record_id != null ? `mr-${r.record_id}` : `${r.mr_no}_${r.mr_date}_${r.loc_code}`,
      mr_date_raw: r.mr_date,
      mr_date: toDate(r.mr_date),
      loc_label: loc?.loc_name ? `${r.loc_code} - ${loc.loc_name}` : (r.loc_code || ""),
      customer: code && code !== "0" && name ? `${code} - ${name}` : (name || code),
      reason_label: REASONS[Number(r.mr_reason)] || "",
      bill_amt: money(r.bill_amt),
      taxable_received: money(taxableReceived),
      gst_received: money(gstReceived),
      received_amt: money(received),
      tds_rate: money(r.tds_rate),
      tds_amt: money(r.tds_amt),
      deduction_amt: money(r.deduction_amt),
      adjusted_amt: money(adjusted),
      unadjusted_amt: money(unadjusted),
      row_status: adjusted > 0.009 && unadjusted <= 0.009 ? "adjusted" : "",
    };
  }).sort((a, b) => {
    const ad = moment(a.mr_date_raw).valueOf() || 0;
    const bd = moment(b.mr_date_raw).valueOf() || 0;
    if (bd !== ad) return bd - ad;
    return receiptSeq(b.mr_no) - receiptSeq(a.mr_no);
  }), [raw, lMap]);

  const gridRows = useMemo(() => {
    const q = searchText.toLowerCase().trim();
    const df = dFrom ? moment(dFrom, "YYYY-MM-DD") : null;
    const dt = dTo ? moment(dTo, "YYYY-MM-DD") : null;
    return rows.filter((row) => {
      if (fBranch && row.loc_label !== fBranch && row.loc_code !== fBranch) return false;
      if (fReason && row.reason_label !== fReason) return false;
      if (df || dt) {
        const rd = moment(row.mr_date_raw);
        if (rd.isValid()) {
          if (df && rd.isBefore(df, "day")) return false;
          if (dt && rd.isAfter(dt, "day")) return false;
        }
      }
      if (q && !["mr_no", "customer", "loc_label", "reason_label", "pay_mode", "chq_utr_no", "receiver_bank", "remarks"]
        .some((k) => String(row[k] ?? "").toLowerCase().includes(q))) return false;
      return true;
    });
  }, [rows, searchText, fBranch, fReason, dFrom, dTo]);

  const totals = useMemo(() => {
    const sums = {};
    AMOUNT_KEYS.forEach((k) => { sums[k] = 0; });
    gridRows.forEach((r) => {
      AMOUNT_KEYS.forEach((k) => { sums[k] += parseFloat(r[k]) || 0; });
    });
    return sums;
  }, [gridRows]);

  const branchOpts = useMemo(() => [...new Set(rows.map((r) => r.loc_label).filter(Boolean))].sort(), [rows]);
  const reasonOpts = ["Paid Booking", "To Pay Delivery", "Bill Collection"];

  const refresh = () => { setSelectedRow(null); load(); };
  const clearFilters = () => {
    setSearchText(""); setFBranch(""); setFReason(""); setDFrom(""); setDTo(""); setSelectedRow(null);
  };

  const exportCsv = () => {
    if (!gridRows.length) { showError("No data to export"); return; }
    const heads = columns.map((c) => c.label);
    const body = gridRows.map((r) => columns.map((c) => r[c.key]));
    const totalLine = columns.map((c) => (
      c.key === "mr_no" ? "TOTAL" : AMOUNT_KEYS.includes(c.key) ? money(totals[c.key]) : ""
    ));
    const csv = [heads, ...body, totalLine].map((row) => row.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `receipt_report_${moment().format("YYYYMMDD_HHmmss")}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showSuccess("Export started");
  };

  const receiptDateIso = (row) => (
    moment(row?.mr_date_raw).isValid() ? moment(row.mr_date_raw).format("YYYY-MM-DD") : row?.mr_date_raw
  );

  const openReceiptForEdit = (row) => {
    if (!row) { showError("Please select a receipt"); return; }
    navigate("/transaction/money-receipt", {
      state: {
        editReceipt: {
          mr_no: row.mr_no,
          mr_date: receiptDateIso(row),
          loc_code: row.loc_code,
        },
      },
    });
  };

  const deleteReceipt = (row) => {
    if (!row) { showError("Please select a receipt"); return; }
    showWarning(
      "Delete Receipt",
      `Delete receipt ${row.mr_no}? Its adjustment entries will be removed as well.`,
      async () => {
        try {
          await deleteMoneyReceipt(row.mr_no, receiptDateIso(row), row.loc_code);
          showSuccess(`Receipt ${row.mr_no} deleted`);
          setSelectedRow(null);
          load();
        } catch (e) {
          showError(e.message || "Failed to delete receipt");
        }
      }
    );
  };

  const onSelect = (sm) => {
    const ids = [...(sm?.ids ?? sm ?? [])];
    setSelectedRow(ids.length ? gridRows.find((r) => r.id === ids[ids.length - 1]) || null : null);
  };

  const filtersOn = searchText.trim() || fBranch || fReason || dFrom || dTo;
  const slotProps = {
    popupIndicator: { sx: { padding: "1px", minWidth: 16, width: 16, "& .MuiSvgIcon-root": { fontSize: 11 } } },
    clearIndicator: { sx: { display: "none" } },
  };

  return (
    <MainLayout>
      <PageBody title="Receipt Report">
        <div className="pageToolbar" style={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", width: "100%" }}>
            <Tooltip title="Refresh">
              <IconButton onClick={refresh} size="small" sx={{ color: "#0d6efd", "&:hover": { background: "#e3f2fd" } }}>
                <RefreshIcon />
              </IconButton>
            </Tooltip>
            <TextField size="small" placeholder="Search receipt, customer, bank..."
              value={searchText}
              onChange={(e) => { setSearchText(e.target.value); setSelectedRow(null); }}
              sx={{ flex: "1 1 180px", minWidth: 160, "& .MuiInputBase-input": { fontSize: 13 }, "& .MuiOutlinedInput-notchedOutline": { borderColor: "#0d6efd" } }} />
            <Autocomplete size="small" options={branchOpts} value={fBranch || null}
              onChange={(_, v) => { setFBranch(v || ""); setSelectedRow(null); }}
              slotProps={slotProps} sx={{ flex: "1 1 150px", minWidth: 140 }}
              renderInput={(params) => <TextField {...params} placeholder="Branch" sx={{ "& .MuiInputBase-input": { fontSize: 13 } }} />} />
            <Autocomplete size="small" options={reasonOpts} value={fReason || null}
              onChange={(_, v) => { setFReason(v || ""); setSelectedRow(null); }}
              slotProps={slotProps} sx={{ flex: "1 1 160px", minWidth: 140 }}
              renderInput={(params) => <TextField {...params} placeholder="Reason" sx={{ "& .MuiInputBase-input": { fontSize: 13 } }} />} />
            <div style={{ position: "relative", display: "flex", alignItems: "center", border: "1.5px solid #90caf9", borderRadius: 6, padding: "4px 8px", background: "#fff", flex: "1 1 240px", minWidth: 220 }}>
              <span style={{ position: "absolute", top: -9, left: 8, background: "#fff", padding: "0 4px", fontSize: 11, fontWeight: 600, color: "#0d6efd", lineHeight: 1 }}>Receipt Date</span>
              <input type="date" value={dFrom} onChange={(e) => { setDFrom(e.target.value); setSelectedRow(null); }}
                style={{ border: "none", outline: "none", fontSize: 13, width: "100%", colorScheme: "light" }} />
              <span style={{ fontSize: 12, color: "#0d6efd", fontWeight: 700, padding: "0 4px" }}>→</span>
              <input type="date" value={dTo} onChange={(e) => { setDTo(e.target.value); setSelectedRow(null); }}
                style={{ border: "none", outline: "none", fontSize: 13, width: "100%", colorScheme: "light" }} />
            </div>
            {filtersOn && (
              <Tooltip title="Clear Filters">
                <IconButton onClick={clearFilters} size="small" sx={{ color: "#dc2626", "&:hover": { background: "#fee2e2" } }}>
                  <CloseIcon />
                </IconButton>
              </Tooltip>
            )}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minWidth: 52, padding: "4px 12px", background: "#e3f2fd", borderRadius: 8, border: "1.5px solid #90caf9", lineHeight: 1.2 }}>
              <span style={{ fontSize: 18, fontWeight: 700, color: "#0d6efd" }}>{gridRows.length}</span>
              <span style={{ fontSize: 10, fontWeight: 500, color: "#1976d2", textTransform: "uppercase" }}>{filtersOn ? "filtered" : "receipts"}</span>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Button variant="contained" startIcon={<EditIcon />} onClick={() => openReceiptForEdit(selectedRow)}
              sx={{ background: "linear-gradient(135deg, #7e22ce, #6b21a8)", textTransform: "none", fontWeight: 600, borderRadius: 2 }}>
              Edit
            </Button>
            <Button variant="contained" startIcon={<DeleteIcon />} onClick={() => deleteReceipt(selectedRow)}
              sx={{ background: "linear-gradient(135deg, #dc2626, #b91c1c)", textTransform: "none", fontWeight: 600, borderRadius: 2 }}>
              Delete
            </Button>
            <Button variant="contained" startIcon={<ExportIcon />} onClick={exportCsv}
              sx={{ background: "linear-gradient(135deg, #1ca562, #119154)", textTransform: "none", fontWeight: 600, borderRadius: 2 }}>
              Export
            </Button>
          </div>
        </div>

        {selectedRow ? (
          <div style={{ marginTop: 10, padding: "8px 14px", background: "#e3f2fd", borderRadius: 8, border: "1.5px solid #90caf9", fontSize: 13, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
            <strong style={{ color: "#0d6efd" }}>MR: {selectedRow.mr_no}</strong>
            <span>{selectedRow.customer || "—"}</span>
            <span>{selectedRow.loc_label}</span>
            <span>{selectedRow.mr_date}</span>
            <span style={{ background: "#dcfce7", color: "#15803d", padding: "2px 10px", borderRadius: 12, fontWeight: 600 }}>
              Net Received {selectedRow.received_amt} | Adjusted {selectedRow.adjusted_amt}
            </span>
          </div>
        ) : (
          <div style={{ marginTop: 10, padding: "7px 14px", background: "#f9fafb", borderRadius: 8, border: "1.5px dashed #d1d5db", fontSize: 13, color: "#9ca3af", fontStyle: "italic" }}>
            No receipt selected — click a row to select
          </div>
        )}

        <div className="receipt-report-page" style={{ marginTop: 10 }}>
          <DataTable columns={columns} rows={gridRows}
            getKey={(r, i) => r.id || i}
            actions={[
              { label: "Edit", icon: <EditIcon />, onClick: openReceiptForEdit },
              { label: "Delete", icon: <DeleteIcon />, onClick: deleteReceipt },
            ]}
            actionsPosition="left"
            compact rowsPerPage={50} autoHeight scroll={{ afterRows: 25, horizontal: true }}
            checkboxSelection disableMultipleRowSelection onRowSelectionModelChange={onSelect}
            statusKey="row_status"
            rowColors={{ adjusted: "#dcfce7" }}
            footer={<ReceiptTotalRow totals={totals} />} />
        </div>
        <CommonAlertDialog dialog={dialog} onClose={closeAlert} />
      </PageBody>
    </MainLayout>
  );
}
