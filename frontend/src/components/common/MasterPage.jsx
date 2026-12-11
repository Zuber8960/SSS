import { useState, useEffect, useMemo, useRef } from "react";
import {
  DataGrid,
  useGridApiContext,
  useGridApiRef,
  getGridStringOperators,
  getGridNumericOperators,
  getGridSingleSelectOperators,
  gridFilteredSortedRowIdsSelector,
} from "@mui/x-data-grid";

const isTotalRow = (row) =>
  Boolean(row?.is_total || row?.id === "__total__" || row?.row_tone === "Total");

const keepTotalFilterOps = (operators) =>
  (operators || []).map((op) => ({
    ...op,
    getApplyFilterFn: (filterItem, column) => {
      const fn = op.getApplyFilterFn?.(filterItem, column);
      if (!fn) return fn;
      return (value, row, colDef, api) => isTotalRow(row) || fn(value, row, colDef, api);
    },
  }));
import { Box, Button, FormControl, InputLabel, Select, MenuItem, IconButton, TextField, Tooltip } from "@mui/material";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { formatDateDisplay, formatDateIso } from "../../utils/tenantService";

function DateEditCell(props) {
  const { id, field, value } = props;
  const apiRef = useGridApiContext();
  // Normalise any display format to YYYY-MM-DD for input[type=date]
  const toInputFmt = (v) => formatDateIso(v);
  const handleChange = (e) => {
    const raw = e.target.value; // YYYY-MM-DD from input[type=date]
    if (!raw) return;
    const formatted = formatDateDisplay(raw);
    apiRef.current.setEditCellValue({ id, field, value: formatted });
    apiRef.current.stopCellEditMode({ id, field });
  };
  return (
    <input
      type="date"
      defaultValue={toInputFmt(value)}
      onChange={handleChange}
      style={{ width: "100%", border: "none", outline: "none", fontSize: 14, padding: "0 8px" }}
      autoFocus
    />
  );
}

export function ToggleSwitch({ checked, onChange, labelOn, labelOff, size = "default" }) {
  const label = checked ? labelOn : labelOff;
  const wrapperClass = [
    "toggleSwitch",
    checked ? "toggleSwitch--on" : "",
    size === "small" ? "toggleSwitch--small" : "",
  ].filter(Boolean).join(" ");

  return (
    <div className={wrapperClass} onClick={onChange}>
      <div className={`toggleSwitch__track${checked ? " toggleSwitch__track--on" : ""}`}>
        <div className="toggleSwitch__thumb" />
      </div>
      {label && (
        <span className={`toggleSwitch__label${checked ? " toggleSwitch__label--on" : ""}`}>
          {label}
        </span>
      )}
    </div>
  );
}
import { usePageTitle } from "../../contexts/PageTitleContext";
import "../../styles/MasterPage.css";

// Dropdown edit cell that commits immediately on selection (no blur required)
function InstantSelectEditCell({ id, field, value, row, colDef }) {
  const apiRef = useGridApiContext();
  const [open, setOpen] = useState(true);
  const options = typeof colDef.valueOptions === "function"
    ? colDef.valueOptions({ id, row, field })
    : colDef.valueOptions;

  const handleChange = (e) => {
    apiRef.current.setEditCellValue({ id, field, value: e.target.value });
    apiRef.current.stopCellEditMode({ id, field });
  };

  const handleClose = () => {
    setOpen(false);
    apiRef.current.stopCellEditMode({ id, field });
  };

  return (
    <Select
      value={value ?? ""}
      onChange={handleChange}
      onClose={handleClose}
      size="small"
      fullWidth
      autoFocus
      open={open}
    >
      {(Array.isArray(options) ? options : []).map((opt) => {
        const val = typeof opt === "object" ? opt.value : opt;
        const lbl = typeof opt === "object" ? opt.label : opt;
        return <MenuItem key={val} value={val}>{lbl}</MenuItem>;
      })}
    </Select>
  );
}

export function PageBody({ title, children, className }) {
  const { setPageTitle } = usePageTitle();
  useEffect(() => {
    if (title) setPageTitle(title);
  }, [title, setPageTitle]);
  return (
    <div className={className ? `pageBody ${className}` : "pageBody"}>
      {children}
    </div>
  );
}

export function PageToolbar({ actions, search }) {
  return (
    <div className="pageToolbar" style={{ alignItems: "center" }}>
      {actions.map((action) => (
        <Tooltip key={action.label} title={action.label}>
          <IconButton
            onClick={action.onClick}
            size="small"
            sx={{
              color: action.color === "error" ? "#dc2626" : "#7e22ce",
              background: action.active ? (action.color === "error" ? "#fee2e2" : "#f3e8ff") : "transparent",
              "&:hover": { background: action.color === "error" ? "#fee2e2" : "#f3e8ff" },
              // Fallback for actions declared without an icon: render the label as
              // text so the button is never an invisible, clickable blank.
              ...(action.icon
                ? {}
                : {
                    fontSize: 13,
                    fontWeight: 600,
                    textTransform: "none",
                    px: 1.5,
                    width: "auto",
                    minWidth: 0,
                    lineHeight: 1,
                  }),
            }}
          >
            {action.icon ?? action.label}
          </IconButton>
        </Tooltip>
      ))}
      {search && (
        <input
          type="text"
          placeholder={search.placeholder}
          value={search.value}
          onChange={(e) => search.onChange(e.target.value)}
          className="searchBox"
          style={{ marginLeft: "auto", marginBottom: 0, padding: "10px 16px" }}
        />
      )}
    </div>
  );
}

export function SearchBox({ placeholder, value, onChange }) {
  return (
    <input
      type="text"
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="searchBox"
    />
  );
}

export function FormPanel({ children, columns, flex, nowrap }) {
  let className = "formGrid";
  if (nowrap) className = "formGridFlexNowrap";
  else if (flex) className = "formGridFlex";
  return (
    <div className="formPanel">
      <div
        className={className}
        style={!flex && !nowrap && columns ? { gridTemplateColumns: `repeat(${columns}, 1fr)` } : undefined}
      >
        {children}
      </div>
    </div>
  );
}

export function FormField({
  label,
  name,
  form,
  setForm,
  type = "text",
  options,
  disabled = false,
  onKeyDown,
  onBlur,
  required = false,
  autoFocus = false,
  maxLength,
}) {
  const handleChange = (fieldName, value) => setForm({ ...form, [fieldName]: value });

  if (options) {
    return (
      <MuiSelectField
        label={label}
        name={name}
        value={form[name]}
        onChange={handleChange}
        options={options}
        disabled={disabled}
        required={required}
      />
    );
  }

  return (
    <MuiField
      label={label}
      name={name}
      value={form[name]}
      onChange={handleChange}
      type={type}
      disabled={disabled}
      required={required}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      autoFocus={autoFocus}
      maxLength={maxLength}
    />
  );
}

const muiFieldSx = {
  "& .MuiInputBase-input": { fontSize: 13 },
  "& .MuiInputLabel-root": { fontSize: 13 },
};

export function MuiField({
  label,
  name,
  value,
  onChange,
  type = "text",
  disabled = false,
  required = false,
  fullWidth = true,
  size = "small",
  sx = {},
  onBlur,
  onKeyDown,
  slotProps,
  autoFocus = false,
  maxLength,
}) {
  const [editingDate, setEditingDate] = useState(false);
  const isDateField = type === "date";

  const fmtDisplay = (v) => (v ? formatDateDisplay(v) || v : "");

  // disabled or not actively editing → show formatted text
  const showPicker = isDateField && !disabled && editingDate;
  const displayType = showPicker ? "date" : (isDateField ? "text" : type);
  const displayValue = isDateField
    ? (showPicker ? formatDateIso(value) : fmtDisplay(value))
    : (value ?? "");

  const handleChange = (e) => {
    onChange(name, e.target.value);
    // after picking a date, return to formatted display
    if (showPicker) setEditingDate(false);
  };

  const handleBlur = (e) => {
    if (isDateField) setEditingDate(false);
    if (onBlur) onBlur(e);
  };

  return (
    <TextField
      label={label}
      size={size}
      fullWidth={fullWidth}
      disabled={disabled}
      required={required}
      autoFocus={autoFocus}
      slotProps={{
        ...slotProps,
        inputLabel: isDateField ? { shrink: true } : slotProps?.inputLabel,
        htmlInput: { ...(slotProps?.htmlInput || {}), ...(maxLength ? { maxLength } : {}) },
      }}
      type={displayType}
      value={displayValue}
      onChange={handleChange}
      onFocus={isDateField && !disabled ? () => setEditingDate(true) : undefined}
      onBlur={handleBlur}
      onKeyDown={onKeyDown}
      sx={{ ...muiFieldSx, ...sx }}
    />
  );
}

export function MuiSelectField({
  label,
  name,
  value,
  onChange,
  options = [],
  disabled = false,
  required = false,
  fullWidth = true,
  size = "small",
  sx = {},
}) {
  return (
    <FormControl fullWidth={fullWidth} size={size} required={required} disabled={disabled} sx={{ ...muiFieldSx, ...sx }}>
      <InputLabel sx={{ fontSize: 13 }}>{label}</InputLabel>
      <Select
        label={label}
        value={value ?? ""}
        onChange={e => onChange(name, e.target.value)}
        sx={{ fontSize: 13 }}
      >
        {options.map(opt => (
          <MenuItem
            key={typeof opt === "object" ? opt.value : opt}
            value={typeof opt === "object" ? opt.value : opt}
            sx={{ fontSize: 13 }}
          >
            {typeof opt === "object" ? opt.label : opt}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}

// MUI's row-selection (checkbox) column field. Not re-exported by @mui/x-data-grid,
// but stable across v6+ (GRID_CHECKBOX_SELECTION_FIELD in the package source).
const SELECTION_COLUMN_FIELD = "__check__";

/*
 * MUI DataGrid v9 expects rowSelectionModel = { type: 'include'|'exclude', ids: Set<GridRowId> }.
 * Accept legacy inputs (array / Set) and normalise them into the v9 model shape so
 * callers can pass either form without hitting "currentSelection.ids is not iterable".
 */
function toRowSelectionModel(model) {
  if (model == null) return undefined;
  if (Array.isArray(model)) return { type: "include", ids: new Set(model) };
  if (model instanceof Set) return { type: "include", ids: model };
  return model; // already a v9 model object
}

export function DataTable({
  columns,
  rows,
  getKey,
  actions,
  actionsPosition = "right",
  actionsHeader = "Act.",
  editable = false,
  singleClick = false,
  onCellChange,
  onRowUpdate,
  onCellEditStop,
  checkboxSelection = false,
  disableMultipleRowSelection = false,
  isRowSelectable,
  onRowSelectionModelChange,
  rowSelectionModel,
  autoHeight = false,
  isHeight,
  scroll,
  dense = false,
  compact = false,
  rowsPerPage,
  rowHeight: rowHeightProp,
  headerHeight: headerHeightProp,
  actionsWidth,
  // Row-click behaviour: when true, clicking a row toggles its selection
  // (an already-selected row can be unchecked by clicking it again).
  toggleRowSelectionOnClick = false,
  // Per-row background colours by status (mimics StatusGrid's rowColors).
  statusKey = "status",
  rowColors = {},
  onFilteredRowsChange,
  footer,
  selectedRowColor,
  // Fill the parent and let MUI move the rows with the scrollbar.
  // The in-flow render-zone override keeps rows from following that scroll.
  fillHeight = false,
  // Draw every row in normal flow inside the filled grid. Virtual placement
  // stops a few rows short of the end, so the last bills never come into view.
  flowRows = false,
}) {
  const apiRef = useGridApiRef();
  // Normalise the controlled selection prop to the v9 model shape. Memoised so the
  // object reference stays stable between renders — the grid compares the controlled
  // prop BY REFERENCE, and a fresh object each render would reset user selections.
  const controlledSelectionModel = useMemo(() => toRowSelectionModel(rowSelectionModel), [rowSelectionModel]);

  const [columnOrder, setColumnOrder] = useState(() => columns.map((c) => c.key));
  const dragColRef = useRef(null);
  const dragOverColRef = useRef(null);
  const wrapperRef = useRef(null);

  // Keep columnOrder in sync when columns prop changes (e.g. conditional columns).
  // A new column is inserted where the column list defines it, so a split
  // stays beside the column it came from instead of jumping to the end.
  useEffect(() => {
    setColumnOrder((prev) => {
      const keys = columns.map((c) => c.key);
      const keySet = new Set(keys);
      const ordered = prev.filter((k) => keySet.has(k));
      const placed = new Set(ordered);
      keys.forEach((key) => {
        if (placed.has(key)) return;
        const definedAt = keys.indexOf(key);
        let insertAt = ordered.length;
        for (let i = definedAt + 1; i < keys.length; i += 1) {
          const laterAt = ordered.indexOf(keys[i]);
          if (laterAt !== -1) {
            insertAt = laterAt;
            break;
          }
        }
        ordered.splice(insertAt, 0, key);
        placed.add(key);
      });
      if (ordered.length === prev.length && ordered.every((k, i) => k === prev[i])) return prev;
      return ordered;
    });
  }, [columns]);

  // Attach drag-to-reorder to column header cells via DOM — avoids renderHeader
  // which can conflict with MUI's internal header text/styling.
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;

    const onDragStart = (e) => {
      const header = e.target.closest('.MuiDataGrid-columnHeader[data-field]');
      if (!header) return;
      dragColRef.current = header.getAttribute('data-field');
    };
    const onDragOver = (e) => {
      const header = e.target.closest('.MuiDataGrid-columnHeader[data-field]');
      if (!header) return;
      e.preventDefault();
      dragOverColRef.current = header.getAttribute('data-field');
    };
    const onDrop = (e) => {
      const from = dragColRef.current;
      const to = dragOverColRef.current;
      dragColRef.current = null;
      dragOverColRef.current = null;
      if (!from || !to || from === to) return;
      setColumnOrder((prev) => {
        const next = [...prev];
        const fromIdx = next.indexOf(from);
        const toIdx = next.indexOf(to);
        if (fromIdx === -1 || toIdx === -1) return prev;
        next.splice(fromIdx, 1);
        next.splice(toIdx, 0, from);
        return next;
      });
    };
    const onDragEnd = () => { dragColRef.current = null; dragOverColRef.current = null; };

    wrapper.addEventListener('dragstart', onDragStart);
    wrapper.addEventListener('dragover', onDragOver);
    wrapper.addEventListener('drop', onDrop);
    wrapper.addEventListener('dragend', onDragEnd);
    return () => {
      wrapper.removeEventListener('dragstart', onDragStart);
      wrapper.removeEventListener('dragover', onDragOver);
      wrapper.removeEventListener('drop', onDrop);
      wrapper.removeEventListener('dragend', onDragEnd);
    };
  }, []);

  // Mark header cells as draggable after each render (MUI re-renders them on column change)
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const headers = wrapper.querySelectorAll('.MuiDataGrid-columnHeader[data-field]');
    headers.forEach((h) => {
      h.setAttribute('draggable', 'true');
      h.style.cursor = 'grab';
    });
  });

  const ROW_HEIGHT = rowHeightProp ?? (compact ? 22 : dense ? 40 : 55);
  const HEADER_HEIGHT = headerHeightProp ?? (compact ? 32 : dense ? 36 : 42);
  const maxRows = scroll?.afterRows ?? null;
  const unpaged = Boolean(scroll?.unpaged);
  const useScrollHeight = !unpaged && maxRows != null && rows.length > maxRows;
  const resolvedAutoHeight = !unpaged && autoHeight && !useScrollHeight;
  const viewportRows = maxRows ?? 15;
  const viewportHeight = viewportRows * ROW_HEIGHT + HEADER_HEIGHT + 2;
  const resolvedHeight = unpaged
    ? viewportHeight
    : useScrollHeight
    ? maxRows * ROW_HEIGHT + HEADER_HEIGHT + 2
    : isHeight;
  const leftScrollRef = useRef(null);
  // MIT DataGrid throws if pageSize > 100. Small lists still use pageSize = all
  // rows so hideFooter does not clip later records. Reports request 50 per page.
  const COMMUNITY_MAX_PAGE_SIZE = 100;
  const MIN_PAGE_SIZE = Math.min(
    Math.max(Number(rowsPerPage) > 0 ? Number(rowsPerPage) : 100, 1),
    COMMUNITY_MAX_PAGE_SIZE
  );
  const cappedPageSize = Math.min(Math.max(rows.length, 1), COMMUNITY_MAX_PAGE_SIZE);
  const showPager = !unpaged && rows.length > MIN_PAGE_SIZE;
  const pageSize = unpaged ? -1 : (showPager ? MIN_PAGE_SIZE : cappedPageSize);
  const [paginationModel, setPaginationModel] = useState({
    page: 0,
    pageSize,
  });
  useEffect(() => {
    setPaginationModel({
      page: 0,
      pageSize,
    });
  }, [rows.length, pageSize]);
  // Community grid never shows more than 100 rows at once. Keep virtualization
  // off so the first data row is not painted under the sticky header.
  // A filled report turns it back on: MUI places rows with a transform, and
  // forcing that transform off leaves the scrollbar moving an empty area.
  // flowRows keeps the filled height but paints every row in normal flow.
  const disableVirtual = flowRows || !fillHeight;
  const pageCount = Math.max(1, Math.ceil(Math.max(rows.length, 1) / Math.max(paginationModel.pageSize, 1)));
  const currentPage = Math.min(paginationModel.page, pageCount - 1) + 1;
  const goPage = (nextPage) => {
    setPaginationModel((prev) => ({
      ...prev,
      page: Math.max(0, Math.min(pageCount - 1, nextPage)),
    }));
  };

  const orderedColumns = useMemo(() => {
    const colMap = Object.fromEntries(columns.map((c) => [c.key, c]));
    return columnOrder.map((key) => colMap[key]).filter(Boolean);
  }, [columns, columnOrder]);

  // Frozen (pinned) columns — common, opt-in per column:
  //   { key: "docket_no", label: "Docket", frozen: true }   // or frozen: "left" | "right"
  // A frozen column stays fixed while the table scrolls horizontally.
  // Like Excel's freeze panes, freezing a column also freezes everything to its left
  // (including the row-selection checkbox column), which keeps the grid's requirement
  // that pinned columns lead the visible column order.
  const frozenModel = useMemo(() => {
    const empty = { left: [], right: [] };
    // Pinning only matters when the table scrolls horizontally.
    if (!scroll?.horizontal) return empty;
    const isFrozenLeft = (c) => c.frozen === true || c.frozen === "left";
    const isFrozenRight = (c) => c.frozen === "right";
    const actionsOnLeft = Boolean(actions?.length) && (actionsPosition === "left" || actionsPosition === "start");
    if (!columns.some((c) => isFrozenLeft(c) || isFrozenRight(c)) && !actionsOnLeft) return empty;

    // Same visible order the grid sees: selection column first, optional
    // actions on the left, then the (draggable) column order, then actions
    // appended at the far right by default.
    const visibleOrder = [
      ...(checkboxSelection ? [SELECTION_COLUMN_FIELD] : []),
      ...(actionsOnLeft ? ["actions"] : []),
      ...columnOrder.filter((key) => columns.some((c) => c.key === key)),
      ...(actions?.length && !actionsOnLeft ? ["actions"] : []),
    ];
    let lastFrozenLeft = -1;
    let firstFrozenRight = -1;
    visibleOrder.forEach((key, index) => {
      if (key === "actions" && actionsOnLeft) lastFrozenLeft = Math.max(lastFrozenLeft, index);
      if (columns.some((c) => c.key === key && isFrozenLeft(c))) lastFrozenLeft = index;
      if (firstFrozenRight === -1 && columns.some((c) => c.key === key && isFrozenRight(c))) {
        firstFrozenRight = index;
      }
    });
    return {
      left: lastFrozenLeft === -1 ? [] : visibleOrder.slice(0, lastFrozenLeft + 1),
      right: firstFrozenRight === -1 ? [] : visibleOrder.slice(firstFrozenRight),
    };
  }, [columns, columnOrder, actions, actionsPosition, checkboxSelection, scroll]);

  // Push the frozen model into the grid state. `state.pinnedColumns` is what MUI's
  // column-pinning machinery reads (cells, headers, virtualization offsets), and the
  // community DataGrid never sets it on its own — so this is the single place that
  // turns the `frozen` column flag into actual pinned rendering.
  useEffect(() => {
    const current = apiRef.current.state?.pinnedColumns;
    if (!current) return;
    const same =
      JSON.stringify(current.left ?? []) === JSON.stringify(frozenModel.left) &&
      JSON.stringify(current.right ?? []) === JSON.stringify(frozenModel.right);
    if (same) return;
    apiRef.current.setState((state) => ({ ...state, pinnedColumns: frozenModel }));
  }, [apiRef, frozenModel]);

  const baseColumns = [
    ...orderedColumns.map((col) => ({
      field: col.key,
      headerName: col.label,
      ...(col.mark === "required" || col.mark === "optional"
        ? {
            renderHeader: () => (
              <span style={{ fontWeight: 700, lineHeight: 1.15 }}>
                {col.label}
                {col.mark === "required" ? (
                  <span style={{ color: "#d32f2f" }}> *</span>
                ) : (
                  <span style={{ color: "#6b7280", fontWeight: 500, fontSize: 10 }}> (Optional)</span>
                )}
              </span>
            ),
          }
        : {}),
      ...(scroll?.horizontal
        ? { width: col.width ?? col.minWidth ?? 120 }
        : {
            flex: col.flex ?? 1,
            minWidth: col.minWidth ?? 100,
            ...(col.width != null ? { width: col.width } : {}),
          }),
      sortable: col.sortable !== false,
      sortComparator: (v1, v2, c1, c2) => {
        const r1 = c1.api.getRow(c1.id);
        const r2 = c2.api.getRow(c2.id);
        if (isTotalRow(r1)) return 1;
        if (isTotalRow(r2)) return -1;
        if (typeof col.sortComparator === "function") return col.sortComparator(v1, v2, c1, c2);
        const a = v1 == null ? "" : v1;
        const b = v2 == null ? "" : v2;
        if (a < b) return -1;
        if (a > b) return 1;
        return 0;
      },
      filterOperators: keepTotalFilterOps(
        (col.options && typeof col.options !== "function") || col.type === "singleSelect"
          ? getGridSingleSelectOperators()
          : col.type === "number"
            ? getGridNumericOperators()
            : getGridStringOperators()
      ),
      editable: col.editable ?? editable,
      type: col.options && typeof col.options !== "function" ? "singleSelect" : col.type,
      valueOptions: typeof col.options === "function"
        ? ({ row: optionRow }) => col.options(optionRow) || []
        : col.options,
      headerAlign: col.headerAlign || col.align || "center",
      align: col.align || "center",

      renderCell: (params) => {
        const value = col.render ? col.render(params.row, params) : params.value;
        const displayValue = value ?? "";
        // Custom cell content (links, badges) must receive the click itself.
        // A tooltip on top of the cell swallows it, so the View link looks
        // visible but does nothing.
        if (displayValue !== null && typeof displayValue === "object") {
          return (
            <span
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: "100%",
                height: "100%",
                position: "relative",
                zIndex: 1,
              }}
              onMouseDown={(e) => {
                if (e.target.closest("a,button")) e.stopPropagation();
              }}
              onClick={(e) => {
                if (e.target.closest("a,button")) e.stopPropagation();
              }}
            >
              {displayValue}
            </span>
          );
        }
        const textValue = typeof displayValue === "string" ? displayValue : String(displayValue ?? "");

        return (
          <Tooltip title={textValue || ""} placement="top" enterDelay={200} arrow>
            <span
              style={{
                display: "block",
                width: "100%",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                textAlign: "center",
              }}
            >
              {textValue}
            </span>
          </Tooltip>
        );
      },

      // Commit immediately when user picks from a dropdown — no blur required
      ...(col.options && (col.editable ?? editable)
        ? { renderEditCell: (params) => <InstantSelectEditCell {...params} /> }
        : {}),
      // Date columns use a native calendar picker
      ...(col.isDate && (col.editable ?? editable)
        ? { renderEditCell: (params) => <DateEditCell {...params} /> }
        : {}),
    })),
  ];

  // The Actions column sits at the far right by default; when actionsPosition is
  // given it is spliced in at that index instead (clamped to the column range).
  const addActionsColumn = (cols) => {
    if (!actions?.length) return cols;
    const actionsColWidth = actionsWidth ?? Math.max(48, 20 + actions.length * 36);
    const actionsColumn = {
      field: "actions",
      headerName: actionsHeader,
      headerAlign: "center",
      align: "center",
      sortable: false,
      width: actionsColWidth,
      minWidth: actionsColWidth,
      maxWidth: actionsColWidth,
      flex: 0,
      color: "primary",
      renderCell: (params) => (
        <Box style={{
          display: "flex",
          gap: 5,
          justifyContent: "center",
          alignItems: "center",
          height: "100%",
          width: "100%",
        }}>
          {actions.map((action) => {
            if (typeof action.hidden === "function" && action.hidden(params.row)) return null;
            const isDelete = action.label.toLowerCase() === "delete";
            const color = action.color || (isDelete ? "#dc2626" : "#7e22ce");
            const disabled = typeof action.disabled === "function" ? Boolean(action.disabled(params.row)) : false;
            const title = typeof action.title === "function" ? action.title(params.row) : action.label;
            return (
              <Tooltip key={action.label} title={title}>
                <span>
                  <IconButton
                    size="small"
                    disabled={disabled}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (disabled) return;
                      action.onClick(params.row);
                    }}
                    sx={{
                      color,
                      "&:hover": { background: isDelete ? "#fee2e2" : "#fef3c7" },
                    }}
                  >
                    {action.icon}
                  </IconButton>
                </span>
              </Tooltip>
            );
          })}
        </Box>
      ),
    };

    const next = [...cols];
    if (actionsPosition === "left" || actionsPosition === "start") next.unshift(actionsColumn);
    else next.push(actionsColumn);
    return next;
  };

  const muiColumns = addActionsColumn(baseColumns);

  const muiRows = rows.map((row, index) => ({
    id: getKey ? getKey(row, index) : index,
    ...row,
  }));

  const emitFilteredRows = () => {
    if (!onFilteredRowsChange || !apiRef.current?.getRow) return;
    try {
      const ids = gridFilteredSortedRowIdsSelector(apiRef);
      const visible = ids
        .map((id) => apiRef.current.getRow(id))
        .filter((r) => r && !isTotalRow(r));
      onFilteredRowsChange(visible);
    } catch {
      /* grid not ready */
    }
  };

  // Apply a per-column / optional global background colour based on status.
  const hasRowColors = Object.keys(rowColors).length > 0;
  const colorClassName = (status) =>
    "dgt-row-" + String(status).toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const getRowClassName = (params) => {
    const row = params.row || {};
    const status = row[statusKey] ?? params[statusKey] ?? params.status;
    const tone = rowColors[status] ? colorClassName(status) : "";
    return `${tone}${isTotalRow(row) ? " dgt-row-total" : ""}`.trim();
  };
  const rowColorCss = hasRowColors
    ? Object.entries(rowColors)
        .map(([status, color]) => {
          const cls = `.dgt-row-${String(status).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
          return `${cls}, ${cls}:nth-of-type(even), ${cls}:hover, .MuiDataGrid-root ${cls} .MuiDataGrid-cell--pinnedLeft, .MuiDataGrid-root ${cls} .MuiDataGrid-cell--pinnedRight, .MuiDataGrid-root ${cls}:hover .MuiDataGrid-cell--pinnedLeft, .MuiDataGrid-root ${cls}:hover .MuiDataGrid-cell--pinnedRight { background-color: ${color} !important; }`;
        })
        .join("\n")
    : "";

  const tableSx = {
    border: "none",
    borderRadius: "16px",
    background: "linear-gradient(180deg, #ffffff 0%, #fcfbff 100%)",
    boxShadow: "none",
    "--DataGrid-headerHeight": `${HEADER_HEIGHT}px`,
    "--DataGrid-headersTotalHeight": `${HEADER_HEIGHT}px`,
    "--DataGrid-topContainerHeight": `${HEADER_HEIGHT}px`,
    "& .MuiDataGrid-main": {
      background: "transparent",
      display: "flex",
      flexDirection: "column",
    },
    "& .MuiDataGrid-container--top, & .MuiDataGrid-topContainer": {
      position: "sticky",
      top: 0,
      zIndex: 40,
      flex: `0 0 ${HEADER_HEIGHT}px`,
      height: `${HEADER_HEIGHT}px !important`,
      minHeight: `${HEADER_HEIGHT}px !important`,
      maxHeight: `${HEADER_HEIGHT}px !important`,
    },
    "& .MuiDataGrid-virtualScroller": {
      marginTop: "0 !important",
      paddingTop: "0 !important",
    },
    ...(fillHeight && !flowRows
      ? {}
      : {
          "& .MuiDataGrid-virtualScrollerRenderZone": {
            position: "relative !important",
            top: "0 !important",
            transform: "none !important",
          },
        }),
    ...(resolvedAutoHeight ? {} : { height: fillHeight ? "100%" : (resolvedHeight ?? 320) }),
    // A fixed-height grid stays the width of the screen so its vertical
    // scrollbar remains on the right while the columns scroll sideways.
    // max-content is only for a horizontal-only table, where there is no
    // vertical bar to keep in view.
    width: scroll?.horizontal && resolvedAutoHeight && frozenModel.left.length === 0 && frozenModel.right.length === 0 ? "max-content" : "100%",
    maxWidth: scroll?.horizontal && resolvedAutoHeight && frozenModel.left.length === 0 && frozenModel.right.length === 0 ? undefined : "100%",
    minWidth: scroll?.horizontal && resolvedAutoHeight && frozenModel.left.length === 0 && frozenModel.right.length === 0 ? undefined : "100%",
    "& .MuiDataGrid-columnHeaders": {
      background: "linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%)",
      borderBottom: "none",
      color: "#fff",
      minHeight: `${HEADER_HEIGHT}px !important`,
      maxHeight: `${HEADER_HEIGHT}px !important`,
    },
    "& .MuiDataGrid-columnHeader": {
      borderRight: "1px solid rgba(255,255,255,0.18)",
    },
    "& .MuiDataGrid-columnHeader:last-of-type": {
      borderRight: "none",
    },
    "& .MuiDataGrid-columnHeaderTitle": {
      fontWeight: 700,
      fontSize: compact ? "10px" : dense ? "11px" : "12px",
      letterSpacing: dense || compact ? "0.02em" : "0.04em",
      textTransform: "uppercase",
      color: "#0f0b0b",
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis",
      textAlign: "center",
      width: "100%",
    },
    "& .MuiDataGrid-columnSeparator": {
      display: "none",
    },
    "& .MuiDataGrid-columnHeader:hover .MuiDataGrid-columnSeparator": {
      display: "flex",
    },
    "& .MuiDataGrid-columnHeader--pinnedLeft, & .MuiDataGrid-columnHeader--pinnedRight": {
      position: "sticky",
      zIndex: 46,
      background: "linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%)",
    },
    "& .MuiDataGrid-cell": {
      borderBottom: "1px solid #f3e8ff",
      borderRight: "1px solid #f3e8ff",
      color: "#334155",
      padding: compact ? "0 4px" : dense ? "4px 8px" : "6px 12px",
      fontSize: compact ? "11px" : dense ? "12px" : "13px",
      minHeight: "unset",
      lineHeight: compact ? 1.1 : 1.3,
      backgroundColor: "transparent",
      overflow: "hidden",
      whiteSpace: "nowrap",
      textOverflow: "ellipsis",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      textAlign: "center",
    },
    "& .MuiDataGrid-cell:last-of-type": {
      borderRight: "none",
    },
    "& .MuiDataGrid-row": {
      transition: "all 0.2s ease",
      backgroundColor: "#ffffff",
      margin: 0,
      minHeight: `${ROW_HEIGHT}px !important`,
      maxHeight: `${ROW_HEIGHT}px !important`,
      "&:hover": {
        backgroundColor: "#f8f5ff !important",
      },
    },
    "& .MuiDataGrid-row:nth-of-type(even)": {
      backgroundColor: "#fcfbff",
    },
    ...(selectedRowColor
      ? {
          "& .MuiDataGrid-row.Mui-selected": {
            backgroundColor: `${selectedRowColor} !important`,
          },
          "& .MuiDataGrid-row.Mui-selected:nth-of-type(even)": {
            backgroundColor: `${selectedRowColor} !important`,
          },
          "& .MuiDataGrid-row.Mui-selected:hover": {
            backgroundColor: "#c8f0d4 !important",
          },
          "& .MuiDataGrid-row.Mui-selected .MuiDataGrid-cell": {
            backgroundColor: "transparent !important",
          },
          "& .MuiDataGrid-row.Mui-selected .MuiDataGrid-cell--pinnedLeft, & .MuiDataGrid-row.Mui-selected .MuiDataGrid-cell--pinnedRight": {
            backgroundColor: `${selectedRowColor} !important`,
          },
        }
      : {}),
    "& .MuiDataGrid-cell--pinnedLeft, & .MuiDataGrid-cell--pinnedRight": {
      position: "sticky",
      zIndex: "30 !important",
      backgroundColor: "#ffffff !important",
      overflow: "hidden",
    },
    "& .MuiDataGrid-row:nth-of-type(even) .MuiDataGrid-cell--pinnedLeft, & .MuiDataGrid-row:nth-of-type(even) .MuiDataGrid-cell--pinnedRight": {
      backgroundColor: "#fcfbff !important",
    },
    "& .MuiDataGrid-row:hover .MuiDataGrid-cell--pinnedLeft, & .MuiDataGrid-row:hover .MuiDataGrid-cell--pinnedRight": {
      backgroundColor: "#f8f5ff !important",
    },
    "& .MuiDataGrid-cell--pinnedLeft.MuiDataGrid-cell--withRightBorder, & .MuiDataGrid-columnHeader--pinnedLeft.MuiDataGrid-columnHeader--withRightBorder": {
      boxShadow: "8px 0 8px -6px rgba(15, 23, 42, 0.28)",
    },
    ...(selectedRowColor
      ? {
          "& .MuiDataGrid-row.Mui-selected .MuiDataGrid-cell--pinnedLeft, & .MuiDataGrid-row.Mui-selected .MuiDataGrid-cell--pinnedRight": {
            backgroundColor: `${selectedRowColor} !important`,
          },
          "& .MuiDataGrid-row.Mui-selected:hover .MuiDataGrid-cell--pinnedLeft, & .MuiDataGrid-row.Mui-selected:hover .MuiDataGrid-cell--pinnedRight": {
            backgroundColor: "#c8f0d4 !important",
          },
        }
      : {}),
    "& .MuiDataGrid-footerContainer": {
      borderTop: "1px solid #f3e8ff",
      background: "#faf7ff",
      // minHeight: "12px",
    },
    "& .MuiTablePagination-root": {
      color: "#6d28d9",
    },
    "& .MuiDataGrid-cell:focus, & .MuiDataGrid-columnHeader:focus": {
      outline: "none",
    },
    "& .dgt-row-total, & .dgt-row-total .MuiDataGrid-cell, & .dgt-row-total .MuiDataGrid-cell span": {
      fontWeight: "700 !important",
    },
  };

  useEffect(() => {
    if (!unpaged) return undefined;
    const root = wrapperRef.current;
    const bar = leftScrollRef.current;
    if (!root || !bar) return undefined;
    let lock = false;
    const scroller = () => root.querySelector(".MuiDataGrid-virtualScroller");
    const syncFromGrid = () => {
      const el = scroller();
      if (!el || lock) return;
      const spacer = bar.firstElementChild;
      if (spacer) spacer.style.height = `${el.scrollHeight}px`;
      lock = true;
      bar.scrollTop = el.scrollTop;
      lock = false;
    };
    const syncFromBar = () => {
      const el = scroller();
      if (!el || lock) return;
      lock = true;
      el.scrollTop = bar.scrollTop;
      lock = false;
    };
    root.addEventListener("scroll", syncFromGrid, true);
    bar.addEventListener("scroll", syncFromBar);
    const timers = [0, 50, 250].map((ms) => window.setTimeout(syncFromGrid, ms));
    const ro = new ResizeObserver(syncFromGrid);
    ro.observe(root);
    return () => {
      root.removeEventListener("scroll", syncFromGrid, true);
      bar.removeEventListener("scroll", syncFromBar);
      timers.forEach((id) => window.clearTimeout(id));
      ro.disconnect();
    };
  }, [unpaged, rows.length, columns.length, viewportHeight]);

  const totalMinWidth = columns.reduce((sum, col) => sum + (col.minWidth ?? 120), 0)
    + (actions?.length ? Math.max(48, 20 + actions.length * 36) : 0)
    + (checkboxSelection ? 50 : 0);

  return (
    <div style={fillHeight
      ? { width: "100%", height: "100%", minHeight: 0, display: "flex", flexDirection: "column" }
      : { width: "100%", marginBottom: dense ? 8 : 24 }}>
      {showPager && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 8,
            marginBottom: 8,
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 700, color: "#6d28d9" }}>
            Page {currentPage} of {pageCount}
          </span>
          <span style={{ fontSize: 12, color: "#6b7280" }}>
            {rows.length.toLocaleString()} rows
          </span>
          <Tooltip title="Previous page">
            <span>
              <IconButton
                size="small"
                onClick={() => goPage(paginationModel.page - 1)}
                disabled={currentPage <= 1}
                sx={{ color: "#7e22ce", border: "1px solid #d8b4fe", borderRadius: 1.5 }}
              >
                <ChevronLeftIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Next page">
            <span>
              <IconButton
                size="small"
                onClick={() => goPage(paginationModel.page + 1)}
                disabled={currentPage >= pageCount}
                sx={{ color: "#7e22ce", border: "1px solid #d8b4fe", borderRadius: 1.5 }}
              >
                <ChevronRightIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
        </div>
      )}
      <div style={{ display: "flex", width: "100%", height: unpaged ? viewportHeight : undefined, flex: fillHeight ? "1 1 auto" : undefined, minHeight: fillHeight ? 0 : undefined, alignItems: "stretch" }}>
      {unpaged && (
        <div style={{ width: 16, flex: "0 0 16px", height: "100%", display: "flex", flexDirection: "column" }}>
          <div style={{ height: HEADER_HEIGHT, flex: `0 0 ${HEADER_HEIGHT}px` }} />
          <div
            ref={leftScrollRef}
            className="dataTableLeftScroll"
            aria-hidden="true"
            style={{ flex: 1, minHeight: 0, overflowY: "scroll", overflowX: "hidden" }}
          >
            <div style={{ width: 1, height: 1 }} />
          </div>
        </div>
      )}
      {unpaged && (
        <style>{`
          .dataTableUnpaged .MuiDataGrid-virtualScroller::-webkit-scrollbar { width: 0; height: 12px; }
          .dataTableUnpaged .MuiDataGrid-scrollbar--vertical { display: none; }
        `}</style>
      )}
      <div
      ref={wrapperRef}
      className={unpaged ? "dataTableWrapper dataTableUnpaged" : "dataTableWrapper"}
      style={{
        width: unpaged ? undefined : "100%",
        flex: unpaged || fillHeight ? 1 : undefined,
        maxWidth: "100%",
        minWidth: 0,
        height: unpaged || fillHeight ? "100%" : undefined,
        minHeight: fillHeight ? 0 : undefined,
        overflowX: unpaged || fillHeight ? "hidden" : (scroll?.horizontal ? "auto" : "hidden"),
        overflowY: unpaged || fillHeight ? "hidden" : "auto",
      }}
    >
      {hasRowColors && <style>{rowColorCss}</style>}
      <DataGrid
        apiRef={apiRef}
        rows={muiRows}
        columns={muiColumns}
        disableRowSelectionOnClick={!toggleRowSelectionOnClick}
        disableColumnMenu={false}
        density="compact"
        rowHeight={ROW_HEIGHT}
        columnHeaderHeight={HEADER_HEIGHT}
        autoHeight={resolvedAutoHeight}
        hideFooter
        pagination
        paginationModel={paginationModel}
        onPaginationModelChange={setPaginationModel}
        pageSizeOptions={showPager ? [MIN_PAGE_SIZE, 75, 100].filter((n, i, a) => n <= 100 && a.indexOf(n) === i) : [paginationModel.pageSize]}
        disableVirtualization={disableVirtual}
        rowSelection={true}
        getRowClassName={getRowClassName}
        onFilterModelChange={() => setTimeout(emitFilteredRows, 0)}
        onSortModelChange={() => setTimeout(emitFilteredRows, 0)}
        {...(singleClick ? {
          onCellClick: (params) => {
            if (params.colDef.editable) {
              apiRef.current.startCellEditMode({ id: params.id, field: params.field });
            }
          }
        } : {})}
        {...(checkboxSelection ? { checkboxSelection: true } : {})}
        {...(disableMultipleRowSelection ? { disableMultipleRowSelection: true } : {})}
        {...(isRowSelectable ? { isRowSelectable } : {})}
        {...(onRowSelectionModelChange ? { onRowSelectionModelChange } : {})}
        {...(rowSelectionModel !== undefined ? { rowSelectionModel: controlledSelectionModel } : {})}
        {...(onCellEditStop || (editable && onCellChange) ? {
          onCellEditStop: (params, event) => {
            const { id, field, value } = params;
            // onCellEditStop fires BEFORE processRowUpdate, so the row in the
            // grid still holds the pre-edit value. If the value didn't change
            // (e.g. user pressed Enter/Tab without editing), processRowUpdate
            // won't fire onCellChange. Fire it here so the API fetch still
            // happens (e.g. re-fetching docket data). When the value DID
            // change, row?.[field] !== value, so we skip and let
            // processRowUpdate handle it — avoiding a double API call.
            if (editable && onCellChange) {
              const row = apiRef.current.getRow(id);
              if (row?.[field] === value) {
                onCellChange(id, field, value);
              }
            }
            if (onCellEditStop) onCellEditStop(params, event);
          }
        } : {})}
        processRowUpdate={async (newRow, oldRow) => {
          if (onRowUpdate) return await onRowUpdate(newRow, oldRow);

          if (!onCellChange) return newRow;

          let updatedRow = newRow;
          for (const col of columns) {
            // Only process columns that are editable (per-column or global).
            if (!(col.editable ?? editable)) continue;
            if (newRow[col.key] !== oldRow[col.key]) {
              // onCellChange may be async (e.g. fetching remote data to auto-fill
              // other cells in the row). Await it so the returned row contains the
              // fully-updated values, keeping the grid's internal row state in
              // sync and allowing the same cell to be re-edited again.
              const changedRow = await onCellChange(newRow.id, col.key, newRow[col.key]);
              if (changedRow) updatedRow = { ...updatedRow, ...changedRow };
            }
          }
          return updatedRow;
        }}
        onProcessRowUpdateError={(error) => {
          console.error("DataTable edit error:", error);
        }}

        sx={tableSx}
      />
      </div>
      </div>
      {footer}
    </div>
  );
}

