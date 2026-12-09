import { useEffect, useState, useMemo } from "react";
import MainLayout from "../layouts/MainLayout";
import { PageBody, DataTable } from "../components/common/MasterPage";
import { fetchDashboardStats, fetchInTransitDockets, fetchDashboardOverview } from "../utils/dashboard";
import { fetchAllManifests } from "../utils/manifest";
import DashboardOverview from "../components/common/DashboardOverview";
import SearchIcon from "@mui/icons-material/Search";
import {
  Dialog, DialogTitle, DialogContent,
  TextField, IconButton, Box, Chip, CircularProgress, InputAdornment,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import moment from "moment";
import { getDateFormat } from "../utils/tenantService";
import { docketLocations } from "../utils/tbbLocations";
import "../styles/MasterPage.css";

const COLORS = {
  red: "#dc2626",
  blue: "#2563eb",
  green: "#059669",
  orange: "#ea580c",
  purple: "#7c3aed",
};

function StatCard({ label, value, subtext, color, icon, onClick }) {
  const c = COLORS[color] || COLORS.blue;
  return (
    <div
      onClick={onClick}
      style={{
        background: "#fff", borderRadius: 12, padding: 20,
        borderTop: `4px solid ${c}`, boxShadow: "0 2px 8px rgba(0,0,0,0.05)",
        cursor: onClick ? "pointer" : "default",
        transition: "box-shadow 0.15s ease",
      }}
      onMouseEnter={onClick ? (e) => { e.currentTarget.style.boxShadow = "0 4px 18px rgba(0,0,0,0.12)"; } : undefined}
      onMouseLeave={onClick ? (e) => { e.currentTarget.style.boxShadow = "0 2px 8px rgba(0,0,0,0.05)"; } : undefined}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", marginBottom: 12 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: "#6b7280", textTransform: "uppercase" }}>{label}</span>
        <div style={{ background: `${c}18`, padding: 8, borderRadius: 8, fontSize: 16 }}>{icon}</div>
      </div>
      <h2 style={{ margin: "0 0 6px", fontSize: 32, fontWeight: 700, color: c }}>
        {value ?? <span style={{ fontSize: 20, color: "#d1d5db" }}>—</span>}
      </h2>
      <p style={{ margin: 0, fontSize: 13, color: "#9ca3af" }}>{subtext}</p>
    </div>
  );
}

function BarChart({ data }) {
  if (!data || data.length === 0) {
    return <div style={{ height: 240, display: "flex", alignItems: "center", justifyContent: "center", color: "#9ca3af", fontSize: 13 }}>No data</div>;
  }

  const max = Math.max(...data.map(d => d.count), 1);
  const W = 580, H = 240, padL = 40, padB = 60, padT = 10, padR = 10;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const slotW = chartW / data.length;
  const barW = Math.max(6, Math.floor(slotW * 0.6));

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(f => Math.round(f * max));

  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ overflow: "visible" }}>
      {yTicks.map(v => {
        const y = padT + chartH - (v / max) * chartH;
        return (
          <g key={v}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#f3f4f6" strokeWidth="1" />
            <text x={padL - 6} y={y + 4} fontSize="10" fill="#9ca3af" textAnchor="end">{v}</text>
          </g>
        );
      })}
      <line x1={padL} y1={padT} x2={padL} y2={padT + chartH} stroke="#e5e7eb" strokeWidth="1" />
      <line x1={padL} y1={padT + chartH} x2={W - padR} y2={padT + chartH} stroke="#e5e7eb" strokeWidth="1" />

      {data.map((d, i) => {
        const cx = padL + i * slotW + slotW / 2;
        const x = cx - barW / 2;
        const barH = Math.max(2, (d.count / max) * chartH);
        const y = padT + chartH - barH;
        const label = String(d.day).slice(0, 10).slice(5); // MM-DD, safe for Date objects or ISO strings
        return (
          <g key={i}>
            <rect x={x} y={y} width={barW} height={barH} rx="2" fill="#2563eb" opacity="0.8" />
            {d.count > 0 && (
              <text x={cx} y={y - 4} fontSize="9" fill="#6b7280" textAnchor="middle">{d.count}</text>
            )}
            <text
              x={cx} y={padT + chartH + 10}
              fontSize="9" fill="#9ca3af" textAnchor="end"
              transform={`rotate(-45, ${cx}, ${padT + chartH + 10})`}
            >{label}</text>
          </g>
        );
      })}
    </svg>
  );
}

function ManifestStatusChart({ completed, inTransit }) {
  const [hovered, setHovered] = useState(null);
  const total = completed + inTransit;
  const circumference = 2 * Math.PI * 54;

  const segmentDefs = [
    { label: "Completed", count: completed, color: "#059669" },
    { label: "On The Way", count: inTransit, color: "#ea580c" },
  ];

  const segments = total === 0 ? [] : segmentDefs.reduce((acc, s) => {
    const arc = (s.count / total) * circumference;
    const offset = acc.length > 0 ? acc[acc.length - 1]._next : 0;
    acc.push({ ...s, arc, offset, _next: offset + arc });
    return acc;
  }, []);

  const hoveredSeg = hovered ? segments.find(s => s.label === hovered) : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
      <svg width="180" height="180" viewBox="0 0 180 180">
        {total === 0 ? (
          <circle cx="90" cy="90" r="54" fill="none" stroke="#f3f4f6" strokeWidth="20" />
        ) : segments.map(s => {
          const isHovered = hovered === s.label;
          return (
            <circle key={s.label} cx="90" cy="90" r="54"
              fill="none"
              stroke={s.color}
              strokeWidth={isHovered ? 28 : 20}
              strokeDasharray={`${s.arc} ${circumference - s.arc}`}
              strokeDashoffset={-s.offset}
              transform="rotate(-90 90 90)"
              style={{ cursor: "pointer", transition: "stroke-width 0.15s ease" }}
              onMouseEnter={() => setHovered(s.label)}
              onMouseLeave={() => setHovered(null)}
            />
          );
        })}
        {hoveredSeg ? (
          <>
            <text x="90" y="84" fontSize="20" fontWeight="700" textAnchor="middle" fill={hoveredSeg.color}>{hoveredSeg.count}</text>
            <text x="90" y="102" fontSize="10" textAnchor="middle" fill="#6b7280">{hoveredSeg.label}</text>
          </>
        ) : (
          <>
            <text x="90" y="84" fontSize="20" fontWeight="700" textAnchor="middle" fill="#111">{total}</text>
            <text x="90" y="102" fontSize="10" textAnchor="middle" fill="#9ca3af">Total</text>
          </>
        )}
      </svg>

      <div style={{ display: "flex", gap: 24 }}>
        {segmentDefs.map(s => (
          <div key={s.label}
            style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, cursor: "pointer", opacity: hovered && hovered !== s.label ? 0.4 : 1, transition: "opacity 0.15s" }}
            onMouseEnter={() => setHovered(s.label)}
            onMouseLeave={() => setHovered(null)}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 10, height: 10, borderRadius: "50%", background: s.color, display: "inline-block" }} />
              <span style={{ fontSize: 12, color: "#6b7280" }}>{s.label}</span>
            </div>
            <span style={{ fontSize: 22, fontWeight: 700, color: s.color }}>{s.count}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const toDate = (v) => {
  if (!v) return "";
  const m = moment(v);
  return m.isValid() ? m.format(getDateFormat()) : v;
};


const inTransitDocketColumns = [
  { key: "docket_no",         label: "Docket No",    minWidth: 190, width: 190, align: "left" },
  { key: "docket_date",       label: "Date",         minWidth: 100 },
  { key: "cnor_name",         label: "Consignor",    minWidth: 150 },
  { key: "cnee_name",         label: "Consignee",    minWidth: 150 },
  { key: "docket_loc",        label: "From Loc",     minWidth: 100 },
  { key: "docket_pickup_town",label: "From Town",    minWidth: 120 },
  { key: "docket_to_loc",     label: "To Loc",       minWidth: 100 },
  { key: "docket_dly_town",   label: "To Town",      minWidth: 120 },
  { key: "locations", label: "Locations", minWidth: 160, align: "left", render: (row) => docketLocations(row.docket_loc, row.docket_to_loc, row.docket_pay_type) },
  { key: "docket_pay_type",   label: "Pay Type",     minWidth: 90  },
  { key: "docket_tot_pkgs",   label: "Pkgs",         minWidth: 70  },
  { key: "docket_act_wt",     label: "Wt",           minWidth: 80  },
  { key: "docket_tot_amt",    label: "Amount",       minWidth: 100 },
  { key: "mnf_no",            label: "Manifest No",  minWidth: 110 },
  { key: "desp_veh_no",       label: "Vehicle",      minWidth: 110 },
];

function InTransitDocketsPopup({ open, onClose }) {
  const [dockets, setDockets] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [searchText, setSearchText] = useState("");

  useEffect(() => {
    if (!open || loaded) return;
    setLoading(true);
    fetchInTransitDockets()
      .then((data) => {
        setDockets(Array.isArray(data) ? data : []);
        setLoaded(true);
      })
      .catch((err) => console.error("Failed to load in-transit dockets:", err))
      .finally(() => setLoading(false));
  }, [open, loaded]);

  useEffect(() => {
    if (!open) setSearchText("");
  }, [open]);

  const rows = useMemo(() => {
    const q = searchText.toLowerCase().trim();
    const filtered = q
      ? dockets.filter((d) => [
          d.docket_no, d.cnor_name, d.cnee_name,
          d.docket_loc, d.docket_to_loc,
          d.docket_pickup_town, d.docket_dly_town,
          d.docket_pay_type, d.mnf_no, d.desp_veh_no,
        ].some((v) => String(v ?? "").toLowerCase().includes(q)))
      : dockets;
    return filtered.map((d, i) => ({
      ...d,
      id: (d.docket_no || "") + "_" + i,
      docket_date: toDate(d.docket_date),
    }));
  }, [dockets, searchText]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="xl"
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: 3,
          width: "1100px",
          height: "500px",
          maxWidth: "calc(100vw - 32px)",
          maxHeight: "calc(100vh - 32px)",
          overflow: "hidden",
          background: "linear-gradient(135deg, #faf5ff 0%, #f0f9ff 100%)",
        },
      }}
    >
      <DialogTitle sx={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "10px 24px", borderBottom: "1px solid #fed7aa",
        background: "linear-gradient(135deg, #ea580c, #f97316)",
        color: "#fff",
      }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
          <span style={{ fontSize: 22 }}>🚛</span>
          <span style={{ fontSize: 18, fontWeight: 700 }}>In Transit Dockets</span>
        </Box>
        <IconButton onClick={onClose} size="small" sx={{ color: "#fff", "&:hover": { background: "rgba(255,255,255,0.15)" } }}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ padding: "20px 24px", overflow: "hidden" }}>
        <Box sx={{ display: "flex", gap: 1, alignItems: "center", mb: 1 }}>
          <TextField
            size="small"
            fullWidth
            placeholder="Search docket, consignor, consignee, town, manifest..."
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon sx={{ color: "#ea580c", fontSize: 16 }} />
                </InputAdornment>
              ),
            }}
            sx={{
              "& .MuiOutlinedInput-root": { height: 28, fontSize: 11 },
              "& .MuiInputBase-input": { fontSize: 11, paddingTop: 0, paddingBottom: 0 },
              "& .MuiOutlinedInput-notchedOutline": { borderColor: "#fed7aa", borderWidth: 1 },
              "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: "#ea580c" },
              "& .Mui-focused .MuiOutlinedInput-notchedOutline": { borderColor: "#ea580c" },
            }}
          />
          <Chip
            label={`${rows.length} docket${rows.length !== 1 ? "s" : ""}`}
            sx={{
              background: "#fff7ed", color: "#ea580c", fontWeight: 700,
              border: "1px solid #fed7aa", fontSize: 11, height: 24,
              "& .MuiChip-label": { fontSize: 11, px: 1 },
            }}
          />
        </Box>

        {loading && !loaded ? (
          <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "60px 0", gap: 2 }}>
            <CircularProgress size={48} thickness={4} sx={{ color: "#ea580c" }} />
            <span style={{ color: "#6b7280", fontSize: 14, fontWeight: 500 }}>Loading dockets...</span>
          </Box>
        ) : (
          <DataTable
            columns={inTransitDocketColumns}
            rows={rows}
            getKey={(row, i) => row.id || i}
            actions={[]}
            compact
            rowHeight={24}
            headerHeight={26}
            isHeight={320}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

const inTransitColumns = [
  { key: "desp_veh_no",    label: "Vehicle No",   minWidth: 120 },
  { key: "mnf_no",         label: "Manifest No",  minWidth: 120 },
  { key: "mnf_date",       label: "Date",         minWidth: 100 },
  { key: "mnf_loc",        label: "From Loc",     minWidth: 100 },
  { key: "mnf_from_town",  label: "From Town",    minWidth: 120 },
  { key: "mnf_to_loc",     label: "To Loc",       minWidth: 100 },
  { key: "mnf_to_town",    label: "To Town",      minWidth: 120 },
  { key: "loaded_by",      label: "Driver",       minWidth: 120 },
  { key: "mnf_no_of_dwb",  label: "Dockets",      minWidth: 80  },
  { key: "mnf_no_of_pkgs", label: "Pkgs",         minWidth: 80  },
  { key: "mnf_actual_wt",  label: "Weight",       minWidth: 90  },
];

function InTransitVehiclesPopup({ open, onClose }) {
  const [manifests, setManifests] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [searchText, setSearchText] = useState("");

  useEffect(() => {
    if (!open || loaded) return;
    setLoading(true);
    fetchAllManifests()
      .then((data) => {
        setManifests(Array.isArray(data) ? data : []);
        setLoaded(true);
      })
      .catch((err) => console.error("Failed to load in-transit vehicles:", err))
      .finally(() => setLoading(false));
  }, [open, loaded]);

  useEffect(() => {
    if (!open) setSearchText("");
  }, [open]);

  const rows = useMemo(() => {
    const inTransit = manifests.filter((m) => !m.mnf_arrival_time && m.desp_veh_no);
    const q = searchText.toLowerCase().trim();
    const filtered = q
      ? inTransit.filter((m) => [
          m.desp_veh_no, m.mnf_no, m.mnf_loc, m.mnf_to_loc,
          m.mnf_from_town, m.mnf_to_town, m.loaded_by,
        ].some((v) => String(v ?? "").toLowerCase().includes(q)))
      : inTransit;
    return filtered.map((m, i) => ({
      ...m,
      id: (m.mnf_no || "") + "_" + (m.mnf_loc || "") + "_" + i,
      mnf_date: toDate(m.mnf_date),
      mnf_no_of_dwb: m.mnf_no_of_dwb ?? "",
      mnf_no_of_pkgs: m.mnf_no_of_pkgs ?? "",
      mnf_actual_wt: m.mnf_actual_wt ?? "",
    }));
  }, [manifests, searchText]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="xl"
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: 3,
          width: "1100px",
          height: "500px",
          maxWidth: "calc(100vw - 32px)",
          maxHeight: "calc(100vh - 32px)",
          overflow: "hidden",
          background: "linear-gradient(135deg, #faf5ff 0%, #f0f9ff 100%)",
        },
      }}
    >
      <DialogTitle sx={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "10px 24px", borderBottom: "1px solid #fed7aa",
        background: "linear-gradient(135deg, #ea580c, #f97316)",
        color: "#fff",
      }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
          <span style={{ fontSize: 22 }}>🚚</span>
          <span style={{ fontSize: 18, fontWeight: 700 }}>In Transit Vehicles</span>
        </Box>
        <IconButton onClick={onClose} size="small" sx={{ color: "#fff", "&:hover": { background: "rgba(255,255,255,0.15)" } }}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ padding: "20px 24px", overflow: "hidden" }}>
        {loading && !loaded ? (
          <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "60px 0", gap: 2 }}>
            <CircularProgress size={48} thickness={4} sx={{ color: "#ea580c" }} />
            <span style={{ color: "#6b7280", fontSize: 14, fontWeight: 500 }}>Loading vehicles...</span>
          </Box>
        ) : (
          <>
            <Box sx={{ display: "flex", gap: 1, alignItems: "center", mb: 1 }}>
              <TextField
                size="small"
                fullWidth
                placeholder="Search vehicle, manifest, town, driver..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon sx={{ color: "#ea580c", fontSize: 16 }} />
                    </InputAdornment>
                  ),
                }}
                sx={{
                  "& .MuiOutlinedInput-root": { height: 28, fontSize: 11 },
                  "& .MuiInputBase-input": { fontSize: 11, paddingTop: 0, paddingBottom: 0 },
                  "& .MuiOutlinedInput-notchedOutline": { borderColor: "#fed7aa", borderWidth: 1 },
                  "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: "#ea580c" },
                  "& .Mui-focused .MuiOutlinedInput-notchedOutline": { borderColor: "#ea580c" },
                }}
              />
              <Chip
                label={`${rows.length} vehicle${rows.length !== 1 ? "s" : ""}`}
                sx={{ background: "#fff7ed", color: "#ea580c", fontWeight: 700, border: "1px solid #fed7aa", fontSize: 11, height: 24, flexShrink: 0, "& .MuiChip-label": { fontSize: 11, px: 1 } }}
              />
            </Box>
            <DataTable
              columns={inTransitColumns}
              rows={rows}
              getKey={(row, i) => row.id || i}
              actions={[]}
              compact
              rowHeight={24}
              headerHeight={26}
              isHeight={320}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function DashboardPage() {
  const [stats, setStats] = useState(null);
  const [overview, setOverview] = useState(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [inTransitVehiclesOpen, setInTransitVehiclesOpen] = useState(false);
  const [inTransitDocketsOpen, setInTransitDocketsOpen] = useState(false);

  useEffect(() => {
    fetchDashboardStats()
      .then(setStats)
      .catch(err => console.error("Dashboard stats error:", err))
      .finally(() => setLoading(false));

    fetchDashboardOverview()
      .then(setOverview)
      .catch(err => console.error("Dashboard overview error:", err))
      .finally(() => setOverviewLoading(false));
  }, []);

  const v = (key) => loading ? "…" : (stats?.[key] ?? 0);

  const cards = [
    [
      { label: "Total DOCKET Booked",   value: v("totalDockets"),       color: "blue",   icon: "📋" },
      { label: "In Transit DOCKET",     value: v("inTransitDockets"),   color: "orange", icon: "🚛", onClick: () => setInTransitDocketsOpen(true) },
      { label: "Undelivered Dockets",   value: v("undeliveredDockets"), color: "red",    icon: "📦" },
      { label: "Delivered Dockets",     value: v("deliveredDockets"),   color: "green",  icon: "✅" },
    ],
    [
      { label: "Delivered But Not Billed", value: v("deliveredNotBilled"),  color: "purple", icon: "💰" },
      { label: "In Transit Vehicles",      value: v("inTransitVehicles"),   color: "orange", icon: "🚚", onClick: () => setInTransitVehiclesOpen(true) },
      { label: "Waiting For Dispatch",     value: v("waitingForDispatch"),  color: "blue",   icon: "⏳" },
      { label: "EWB Expiring Today",       value: v("ewbExpiringToday"),    color: "red",    icon: "⚠️" },
    ],
  ];

  return (
    <MainLayout>
      <div style={{
        minHeight: "100%",
        background: "#f4f6f8",
      }}>
        <PageBody title="Dashboard" className="pageBody--dash">
          <DashboardOverview data={overview} loading={overviewLoading} />
        </PageBody>
      </div>

      {/* In Transit Dockets Popup */}
      <InTransitDocketsPopup open={inTransitDocketsOpen} onClose={() => setInTransitDocketsOpen(false)} />

      {/* In Transit Vehicles Popup */}
      <InTransitVehiclesPopup open={inTransitVehiclesOpen} onClose={() => setInTransitVehiclesOpen(false)} />

    </MainLayout>
  );
}
