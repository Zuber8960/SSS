import { forwardRef, useEffect, useMemo, useState } from "react";
import { Autocomplete, Box, Button, TextField } from "@mui/material";
import moment from "moment";
import MainLayout from "../../layouts/MainLayout";
import { DataTable, FormField, PageBody, PageToolbar } from "../../components/common/MasterPage";
import useAlert from "../../components/common/UseAlert";
import CommonAlertDialog from "../../components/common/CommonAlertDialog";
import useLoading from "../../components/common/UseLoading";
import LoadingOverlay from "../../components/common/LoadingOverlay";
import { AddIcon, DeleteIcon, EditIcon, SaveIcon } from "../../components/common/icons";
import { getSessionLocCode } from "../../utils/authService";
import {
  fetchExpenseAccounts,
  fetchExpenseLookups,
  fetchExpenseVoucher,
  fetchExpenseVouchers,
  saveExpenseVoucher,
  updateExpenseVoucher,
  uploadVoucherInvoice,
} from "../../utils/expenseVoucher";

const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/app\/?$/, "");

const paidToCol = { display: "flex", alignItems: "center", gap: 8, fontSize: 13, width: "100%" };
const paidToHead = { fontSize: 11, fontWeight: 700, color: "#475569", letterSpacing: 0.2 };

const PaidToListbox = forwardRef(function PaidToListbox(props, ref) {
  const { children, ...other } = props;
  return (
    <ul ref={ref} {...other}>
      <li aria-hidden="true" style={{ ...paidToCol, ...paidToHead, position: "sticky", top: 0, zIndex: 1, background: "#f4f8fd", padding: "6px 16px", pointerEvents: "none" }}>
        <span style={{ width: 64, flexShrink: 0 }}>BP ID</span>
        <span style={{ width: 110, flexShrink: 0 }}>BP Code</span>
        <span style={{ flex: 1, minWidth: 0 }}>Name</span>
        <span style={{ width: 190, flexShrink: 0 }}>BP Type</span>
        <span style={{ width: 150, flexShrink: 0 }}>Location</span>
      </li>
      {children}
    </ul>
  );
});

const VOUCHER_TYPES = [
  { value: "Debit Voucher", label: "Debit Voucher" },
  { value: "Credit Voucher", label: "Credit Voucher" },
];
const COST_TYPES = [
  { value: "Branch", label: "Branch" },
  { value: "Fleet", label: "Fleet" },
  { value: "Employee", label: "Employee" },
];
const today = () => moment().format("YYYY-MM-DD");
const num = (v) => {
  const n = parseFloat(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const round2 = (v) => Math.round((num(v) + Number.EPSILON) * 100) / 100;
const inr = (v) => round2(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

let lineSeq = 1;
const blankLine = () => ({
  id: `line-${lineSeq++}`,
  account_group: "",
  account_code: "",
  taxable: "",
  cgst: "",
  sgst: "",
  igst: "",
  tds_pct: "",
});
const lineFigures = (line) => {
  const entered = [line.taxable, line.cgst, line.sgst, line.igst, line.tds_pct]
    .some((value) => String(value ?? "").trim() !== "");
  if (!entered) return null;
  const taxable = round2(line.taxable);
  const cgst = round2(line.cgst);
  const sgst = round2(line.sgst);
  const igst = round2(line.igst);
  const tdsPct = round2(line.tds_pct);
  const gross = round2(taxable + cgst + sgst + igst);
  const tdsAmt = round2((taxable * tdsPct) / 100);
  return { taxable, cgst, sgst, igst, gross, tds_pct: tdsPct, tds_amt: tdsAmt, net: round2(gross - tdsAmt) };
};
const withMinLines = (rows) => {
  const next = [...rows];
  while (next.length < 3) next.push(blankLine());
  return next;
};

export default function ExpenseVoucher() {
  const { dialog, closeAlert, showSuccess, showError } = useAlert();
  const { isLoading, withLoading } = useLoading();
  const loc = String(getSessionLocCode() || "").trim().toUpperCase();
  const [accounts, setAccounts] = useState({ pay: [], expense: [], bank_accounts: [] });
  const [lookups, setLookups] = useState({ suppliers: [], customers: [], branches: [], fleets: [], employees: [] });
  const [saved, setSaved] = useState([]);
  const [form, setForm] = useState({
    vch_no: "AUTO",
    vch_type: "Debit Voucher",
    vch_date: today(),
    loc_code: loc,
    pay_account: "1210",
    account_type: "",
    bank_acct_id: "",
    paid_to_id: "",
    cost_center: "",
    cost_type: "",
    cost_code: "",
    invoice_no: "",
    invoice_file: "",
    narration: "",
  });
  const [lines, setLines] = useState(() => withMinLines([]));

  const isCredit = form.vch_type === "Credit Voucher";
  const lineAccounts = isCredit ? (accounts.income || []) : (accounts.expense || []);
  const groupOptions = useMemo(
    () => (accounts.groups || [])
      .filter((row) => row.classification === (isCredit ? "INCOME" : "EXPENSE"))
      .map((row) => ({ value: row.account_code, label: `${row.account_code} — ${row.account_name}` })),
    [accounts.groups, isCredit]
  );
  const codeOptions = (row) => lineAccounts
    .filter((item) => item.parent_code === row.account_group)
    .map((item) => ({ value: item.account_code, label: `${item.account_code} — ${item.account_name}` }));
  const payOptions = useMemo(
    () => accounts.pay
      .filter((row) => !isCredit || row.account_code !== "2380")
      .map((row) => ({ value: row.account_code, label: `${row.account_code} — ${row.account_name}` })),
    [accounts.pay, isCredit]
  );
  const nameOf = (code) => {
    const row = [
      ...(accounts.expense || []),
      ...(accounts.income || []),
      ...(accounts.groups || []),
      ...accounts.pay,
    ].find((item) => item.account_code === code);
    return row ? `${row.account_code} — ${row.account_name}` : code;
  };
  const total = round2(lines.reduce((sum, line) => sum + (lineFigures(line)?.net || 0), 0));
  const payRow = accounts.pay.find((row) => row.account_code === form.pay_account);
  const payName = payRow?.account_name || "Cash / Bank";
  const bankRows = (accounts.bank_accounts || []).filter((row) => row.gl_code === form.pay_account);
  const bankAccountOptions = bankRows.map((row) => ({
    value: String(row.record_id),
    label: [row.account_no, row.account_type || row.account_name, row.branch_name].filter(Boolean).join(" — "),
  }));
  const branchOptions = lookups.branches.map((row) => ({
    value: row.code,
    label: row.name ? `${row.code} — ${row.name}` : row.code,
  }));
  const costCodeOptions = form.cost_type === "Branch"
    ? branchOptions
    : form.cost_type === "Fleet"
      ? lookups.fleets.map((row) => ({
        value: row.code,
        label: row.vehicle_no ? `${row.code} — ${row.vehicle_no}` : row.code,
      }))
      : form.cost_type === "Employee"
        ? lookups.employees.map((row) => ({
          value: row.code,
          label: row.name ? `${row.code} — ${row.name}` : row.code,
        }))
        : [];
  const partyOptions = isCredit ? (lookups.customers || []) : lookups.suppliers;
  const selectedParty = partyOptions.find((row) => String(row.record_id) === String(form.paid_to_id)) || null;
  const locationOf = (code) => {
    const branch = lookups.branches.find((row) => row.code.toUpperCase() === String(code || "").trim().toUpperCase());
    if (!branch) return String(code || "").trim();
    return branch.name ? `${branch.code} — ${branch.name}` : branch.code;
  };

  const loadLists = async () => {
    const [books, rows, lists] = await Promise.all([
      fetchExpenseAccounts(),
      fetchExpenseVouchers(loc),
      fetchExpenseLookups(),
    ]);
    setAccounts(books);
    setSaved(rows);
    setLookups(lists);
    if (!books.pay.some((row) => row.account_code === "1210") && books.pay[0]) {
      setForm((prev) => ({ ...prev, pay_account: prev.pay_account || books.pay[0].account_code }));
    }
  };

  useEffect(() => {
    withLoading(loadLists).catch((error) => showError(error?.response?.data?.message || error.message));
  }, []);

  const clearForm = () => {
    setForm({
      vch_no: "AUTO",
      vch_type: "Debit Voucher",
      vch_date: today(),
      loc_code: loc,
      pay_account: accounts.pay.some((row) => row.account_code === "1210") ? "1210" : (accounts.pay[0]?.account_code || "1210"),
      account_type: "",
      bank_acct_id: "",
      paid_to_id: "",
      cost_center: "",
      cost_type: "",
      cost_code: "",
      invoice_no: "",
      invoice_file: "",
      narration: "",
    });
    setLines(withMinLines([]));
  };

  const onCellChange = (id, field, value) => {
    const moneyField = ["taxable", "cgst", "sgst", "igst", "tds_pct"].includes(field);
    const nextValue = moneyField ? value : String(value || "").slice(0, 20);
    let nextRow;
    setLines((rows) => rows.map((row) => {
      if (String(row.id) !== String(id)) return row;
      nextRow = field === "account_group"
        ? { ...row, account_group: nextValue, account_code: "" }
        : { ...row, [field]: nextValue };
      return nextRow;
    }));
    return nextRow;
  };

  const openVoucher = async (vchNo) => {
    const no = String(vchNo || form.vch_no || "").trim();
    if (!no || no.toUpperCase() === "AUTO") {
      showError("Enter the voucher number to load");
      return;
    }
    try {
      const data = await withLoading(() => fetchExpenseVoucher(no, loc));
      const header = data.header || {};
      setForm({
        vch_no: header.vch_no,
        vch_type: header.vch_type || "Debit Voucher",
        vch_date: String(header.vch_date || "").slice(0, 10),
        loc_code: header.loc_code || loc,
        pay_account: header.pay_account || "1210",
        account_type: (accounts.bank_accounts || []).find((row) => String(row.record_id) === String(header.bank_acct_id))?.account_type || "",
        bank_acct_id: header.bank_acct_id ? String(header.bank_acct_id) : "",
        paid_to_id: header.paid_to_id ? String(header.paid_to_id) : "",
        cost_center: header.cost_center || "",
        cost_type: header.cost_type || "",
        cost_code: header.cost_code || "",
        invoice_no: header.invoice_no || "",
        invoice_file: header.invoice_file || "",
        narration: header.narration || "",
      });
      const loaded = (data.lines || []).map((line) => ({
        id: `line-${lineSeq++}`,
        account_group: line.account_group || "",
        account_code: line.account_code || "",
        taxable: line.taxable_amt != null ? String(line.taxable_amt) : (line.amount != null ? String(line.amount) : ""),
        cgst: line.cgst_amt != null ? String(line.cgst_amt) : "",
        sgst: line.sgst_amt != null ? String(line.sgst_amt) : "",
        igst: line.igst_amt != null ? String(line.igst_amt) : "",
        tds_pct: line.tds_pct != null ? String(line.tds_pct) : "",
      }));
      setLines(withMinLines(loaded));
    } catch (error) {
      showError(error?.response?.data?.message || error.message);
    }
  };

  const save = async () => {
    const payloadLines = lines
      .filter((line) => line.account_group || line.account_code || lineFigures(line))
      .map((line) => {
        const fig = lineFigures(line) || { taxable: 0, cgst: 0, sgst: 0, igst: 0, tds_pct: 0, tds_amt: 0, net: 0 };
        return {
          account_group: line.account_group,
          account_code: line.account_code,
          taxable: fig.taxable,
          cgst: fig.cgst,
          sgst: fig.sgst,
          igst: fig.igst,
          tds_pct: fig.tds_pct,
          tds_amt: fig.tds_amt,
          amount: fig.net,
        };
      });
    if (!payloadLines.length) {
      showError("Enter at least one line");
      return;
    }
    const groupLabel = isCredit ? "income group" : "expense group";
    const codeLabel = isCredit ? "income account" : "expense account";
    if (payloadLines.some((line) => !line.account_group)) {
      showError(`Select the ${groupLabel} on every line`);
      return;
    }
    if (payloadLines.some((line) => !line.account_code)) {
      showError(`Select the ${codeLabel} on every line`);
      return;
    }
    if (payloadLines.some((line) => !(line.taxable > 0))) {
      showError("Enter the taxable amount on every line");
      return;
    }
    if (payloadLines.some((line) => line.tds_pct > 100)) {
      showError("TDS percent cannot be more than 100");
      return;
    }
    if (payloadLines.some((line) => !(line.amount > 0))) {
      showError(isCredit ? "Net receivable must be more than zero" : "Net payable must be more than zero");
      return;
    }
    if (!form.paid_to_id) {
      showError(isCredit ? "Select who the receipt is from" : "Select the supplier in Paid to");
      return;
    }
    if (!form.cost_center) {
      showError("Select the cost center");
      return;
    }
    if (!form.cost_type) {
      showError("Select the cost type");
      return;
    }
    if (!form.cost_code) {
      showError("Select the cost code");
      return;
    }
    const header = {
      loc_code: loc,
      vch_type: form.vch_type,
      vch_date: form.vch_date,
      pay_account: form.pay_account,
      bank_acct_id: payRow?.is_bank ? form.bank_acct_id : null,
      paid_to_id: form.paid_to_id,
      cost_center: form.cost_center,
      cost_type: form.cost_type,
      cost_code: form.cost_code,
      invoice_no: form.invoice_no,
      invoice_file: form.invoice_file,
      narration: form.narration,
    };
    const existing = String(form.vch_no || "").trim().toUpperCase();
    try {
      const savedVoucher = await withLoading(() => (
        existing && existing !== "AUTO"
          ? updateExpenseVoucher(existing, header, payloadLines)
          : saveExpenseVoucher(header, payloadLines)
      ));
      setForm((prev) => ({ ...prev, vch_no: savedVoucher.vch_no, vch_date: savedVoucher.vch_date }));
      showSuccess(`Voucher ${savedVoucher.vch_no} saved for ${inr(savedVoucher.total_amt)}`);
      const rows = await fetchExpenseVouchers(loc);
      setSaved(rows);
    } catch (error) {
      showError(error?.response?.data?.message || error.message);
    }
  };

  const columns = [
    {
      key: "sr_no",
      label: "Sr No",
      minWidth: 70,
      width: 70,
      editable: false,
      align: "center",
      render: (row) => lines.findIndex((line) => line.id === row.id) + 1,
    },
    {
      key: "account_group",
      label: isCredit ? "Income group" : "Expense group",
      minWidth: 220,
      width: 240,
      editable: true,
      options: groupOptions,
      render: (row) => nameOf(row.account_group),
    },
    {
      key: "account_code",
      label: isCredit ? "Income account" : "Expense account",
      minWidth: 260,
      width: 300,
      editable: true,
      options: codeOptions,
      render: (row) => nameOf(row.account_code),
    },
    { key: "taxable", label: "Taxable", minWidth: 110, width: 120, editable: true, align: "right", render: (row) => (lineFigures(row) ? inr(lineFigures(row).taxable) : "") },
    { key: "cgst", label: "CGST", minWidth: 100, width: 110, editable: true, align: "right", render: (row) => (lineFigures(row) ? inr(lineFigures(row).cgst) : "") },
    { key: "sgst", label: "SGST", minWidth: 100, width: 110, editable: true, align: "right", render: (row) => (lineFigures(row) ? inr(lineFigures(row).sgst) : "") },
    { key: "igst", label: "IGST", minWidth: 100, width: 110, editable: true, align: "right", render: (row) => (lineFigures(row) ? inr(lineFigures(row).igst) : "") },
    { key: "gross", label: "Total", minWidth: 110, width: 120, editable: false, align: "right", render: (row) => (lineFigures(row) ? inr(lineFigures(row).gross) : "") },
    { key: "tds_pct", label: "TDS %", minWidth: 90, width: 90, editable: true, align: "right", render: (row) => (String(row.tds_pct ?? "").trim() === "" ? "" : inr(lineFigures(row).tds_pct)) },
    { key: "tds_amt", label: "TDS amount", minWidth: 110, width: 120, editable: false, align: "right", render: (row) => (lineFigures(row) ? inr(lineFigures(row).tds_amt) : "") },
    { key: "net", label: isCredit ? "Net receivable" : "Net payable", minWidth: 130, width: 140, editable: false, align: "right", render: (row) => (lineFigures(row) ? inr(lineFigures(row).net) : "") },
  ];

  return (
    <MainLayout>
      <PageBody title="Voucher Entry">
        <LoadingOverlay isLoading={isLoading} message="Working..." />
        <CommonAlertDialog dialog={dialog} onClose={closeAlert} />
        <PageToolbar
          actions={[
            { label: "New", icon: <AddIcon />, onClick: clearForm },
            { label: "Load", icon: <EditIcon />, onClick: () => openVoucher() },
            { label: "Save", icon: <SaveIcon />, onClick: save },
          ]}
        />
        <Box sx={{
          background: "#fff",
          border: "1px solid #dfeaf8",
          borderRadius: 1,
          padding: "8px 10px",
          marginBottom: "12px",
          "& .MuiOutlinedInput-root": { fontSize: 12 },
          "& .MuiOutlinedInput-input:not(textarea)": { padding: "5px 8px" },
          "& .MuiInputLabel-root": { fontSize: 12 },
          "& .MuiAutocomplete-input": { padding: "3px 4px !important" },
        }}>
          <Box sx={{ display: "grid", gridTemplateColumns: "repeat(12, minmax(0, 1fr))", gap: "6px 8px", alignItems: "center" }}>
            <Box sx={{ gridColumn: payRow?.is_bank ? "span 1" : "span 2" }}>
            <FormField label="Voucher No" name="vch_no" form={form} setForm={setForm} maxLength={12} />
            </Box>
            <Box sx={{ gridColumn: payRow?.is_bank ? "span 1" : "span 2" }}>
            <FormField
              label="Voucher Type"
              name="vch_type"
              form={form}
              setForm={(next) => {
                const changed = next.vch_type !== form.vch_type;
                setForm({
                  ...next,
                  pay_account: changed ? "1210" : form.pay_account,
                  account_type: changed ? "" : form.account_type,
                  bank_acct_id: changed ? "" : form.bank_acct_id,
                  paid_to_id: changed ? "" : form.paid_to_id,
                });
                if (changed) setLines((rows) => rows.map((row) => ({ ...row, account_group: "", account_code: "" })));
              }}
              options={VOUCHER_TYPES}
            />
            </Box>
            <Box sx={{ gridColumn: payRow?.is_bank ? "span 1" : "span 2" }}>
            <FormField label="Date" name="vch_date" form={form} setForm={setForm} type="date" />
            </Box>
            <Box sx={{ gridColumn: payRow?.is_bank ? "span 1" : "span 2" }}>
            <FormField label="Voucher Branch" name="loc_code" form={form} setForm={setForm} disabled />
            </Box>
            <Box sx={{ gridColumn: "span 2" }}>
            <FormField
              label={isCredit ? "Received in" : "Paid from"}
              name="pay_account"
              form={form}
              setForm={(next) => setForm({
                ...next,
                account_type: next.pay_account === form.pay_account ? form.account_type : "",
                bank_acct_id: next.pay_account === form.pay_account ? form.bank_acct_id : "",
              })}
              options={payOptions}
            />
            </Box>
            {payRow?.is_bank ? (
              bankAccountOptions.length ? (
                <Box sx={{ gridColumn: "span 3" }}>
                  <FormField label="Account no" name="bank_acct_id" form={form} setForm={setForm} options={bankAccountOptions} />
                </Box>
              ) : (
                <Box sx={{ gridColumn: "span 3", fontSize: 12, color: "#9a3412" }}>
                  Add this account in Bank Account master.
                </Box>
              )
            ) : null}
            <Box sx={{ gridColumn: "span 2", display: "flex", alignItems: "center", gap: 0.5, minWidth: 0 }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <FormField label="Invoice No" name="invoice_no" form={form} setForm={setForm} maxLength={40} />
              </Box>
              <Button component="label" size="small" variant="outlined" sx={{ fontSize: 11, py: 0.25, px: 0.75, whiteSpace: "nowrap", minWidth: 0 }}>
                File
                <input
                  hidden
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp,image/gif"
                  onChange={async (event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    try {
                      const url = await withLoading(() => uploadVoucherInvoice(file));
                      setForm((prev) => ({ ...prev, invoice_file: url || "" }));
                    } catch (error) {
                      showError(error?.response?.data?.message || error.message);
                    }
                  }}
                />
              </Button>
              {form.invoice_file ? (
                <>
                  <a href={`${API_BASE}${form.invoice_file}`} target="_blank" rel="noreferrer" style={{ fontSize: 11 }}>View</a>
                  <Button size="small" sx={{ fontSize: 11, minWidth: 0, px: 0.5 }} onClick={() => setForm((prev) => ({ ...prev, invoice_file: "" }))}>x</Button>
                </>
              ) : null}
            </Box>
            <Box sx={{ gridColumn: "span 6" }}>
              <Autocomplete
                options={partyOptions}
                value={selectedParty}
                onChange={(_, value) => setForm((prev) => ({ ...prev, paid_to_id: value ? String(value.record_id) : "" }))}
                getOptionLabel={(option) => [option.bp_code, option.name].filter(Boolean).join(" — ")}
                isOptionEqualToValue={(left, right) => String(left.record_id) === String(right.record_id)}
                slots={{ listbox: PaidToListbox }}
                slotProps={{ paper: { sx: { minWidth: 920 } } }}
                filterOptions={(options, state) => {
                  const query = state.inputValue.trim().toLowerCase();
                  if (!query) return options;
                  return options.filter((option) => (
                    String(option.record_id).toLowerCase().includes(query)
                    || String(option.bp_code || "").toLowerCase().includes(query)
                    || String(option.name || "").toLowerCase().includes(query)
                    || String(option.bp_type || "").toLowerCase().includes(query)
                    || String(option.supplier_type || "").toLowerCase().includes(query)
                    || locationOf(option.loc_code).toLowerCase().includes(query)
                    || String(option.loc_code || "").toLowerCase().includes(query)
                  ));
                }}
                renderOption={(props, option) => {
                  const { key, ...rest } = props;
                  return (
                    <li key={key} {...rest}>
                      <span style={paidToCol}>
                        <span style={{ width: 64, flexShrink: 0 }}>{option.record_id}</span>
                        <span style={{ width: 110, flexShrink: 0 }}>{option.bp_code}</span>
                        <span style={{ flex: 1, minWidth: 0 }}>{option.name}</span>
                        <span style={{ width: 190, flexShrink: 0 }}>{[option.bp_type, option.supplier_type].filter(Boolean).join(" — ")}</span>
                        <span style={{ width: 150, flexShrink: 0 }}>{locationOf(option.loc_code)}</span>
                      </span>
                    </li>
                  );
                }}
                renderInput={(params) => <TextField {...params} label={isCredit ? "Received from" : "Paid to"} size="small" />}
              />
            </Box>
            <Box sx={{ gridColumn: "span 2" }}>
              <FormField label="Cost Center" name="cost_center" form={form} setForm={setForm} options={branchOptions} />
            </Box>
            <Box sx={{ gridColumn: "span 2" }}>
              <FormField
                label="Cost Type"
                name="cost_type"
                form={form}
                setForm={(next) => setForm({
                  ...next,
                  cost_code: next.cost_type === form.cost_type ? form.cost_code : "",
                })}
                options={COST_TYPES}
              />
            </Box>
            <Box sx={{ gridColumn: "span 2" }}>
              <FormField label="Cost Code" name="cost_code" form={form} setForm={setForm} options={costCodeOptions} disabled={!form.cost_type} />
            </Box>
            <Box sx={{ gridColumn: "1 / -1" }}>
              <TextField
                label="Narration"
                value={form.narration}
                onChange={(event) => setForm((prev) => ({ ...prev, narration: event.target.value.slice(0, 500) }))}
                multiline
                minRows={3}
                fullWidth
                size="small"
                slotProps={{ htmlInput: { maxLength: 500 } }}
              />
            </Box>
          </Box>
        </Box>

        <div style={{ background: "#fff", border: "1px solid #dfeaf8", borderRadius: 8, marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 12px", background: "#dfeeff" }}>
            <span style={{ fontWeight: 700, color: "#0d6efd" }}>
              {isCredit
                ? `Income is credited for the taxable amount. GST is added and TDS is deducted. Net receivable is debited to ${payName}.`
                : `Expense is debited for the taxable amount. GST is added and TDS is deducted. Net payable is credited to ${payName}.`}
            </span>
            <Button size="small" variant="outlined" startIcon={<AddIcon />} onClick={() => setLines((rows) => [...rows, blankLine()])}>
              Add line
            </Button>
          </div>
          <div style={{ padding: 8 }}>
            <DataTable
              columns={columns}
              rows={lines}
              getKey={(row) => row.id}
              editable
              singleClick
              onCellChange={onCellChange}
              dense
              rowHeight={36}
              headerHeight={40}
              isHeight={320}
              scroll={{ horizontal: true }}
              actions={[{ label: "Delete", icon: <DeleteIcon fontSize="small" />, onClick: (row) => setLines((rows) => withMinLines(rows.filter((line) => line.id !== row.id))) }]}
            />
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", padding: "4px 12px 12px" }}>
            <table style={{ borderCollapse: "collapse", fontSize: 13, minWidth: 420 }}>
              <tbody>
                {isCredit ? (
                  <tr>
                    <td style={{ padding: "2px 8px", fontWeight: 700, color: "#9a3412" }}>Dr</td>
                    <td style={{ padding: "2px 8px" }}>{nameOf(form.pay_account)}</td>
                    <td style={{ padding: "2px 8px", textAlign: "right", fontWeight: 800 }}>{inr(total)}</td>
                  </tr>
                ) : null}
                {lines.filter((line) => line.account_code && lineFigures(line)?.taxable > 0).map((line) => (
                  <tr key={line.id}>
                    <td style={{ padding: "2px 8px", fontWeight: 700, color: isCredit ? "#166534" : "#9a3412" }}>{isCredit ? "Cr" : "Dr"}</td>
                    <td style={{ padding: "2px 8px" }}>{nameOf(line.account_code)}</td>
                    <td style={{ padding: "2px 8px", textAlign: "right" }}>{inr(lineFigures(line).taxable)}</td>
                  </tr>
                ))}
                {[
                  ["cgst", isCredit ? "2350 — GST Output CGST" : "1240 — GST Input CGST"],
                  ["sgst", isCredit ? "2351 — GST Output SGST" : "1241 — GST Input SGST"],
                  ["igst", isCredit ? "2352 — GST Output IGST" : "1242 — GST Input IGST"],
                ].filter(([key]) => lines.some((line) => (lineFigures(line)?.[key] || 0) > 0)).map(([key, label]) => (
                  <tr key={key}>
                    <td style={{ padding: "2px 8px", fontWeight: 700, color: isCredit ? "#166534" : "#9a3412" }}>{isCredit ? "Cr" : "Dr"}</td>
                    <td style={{ padding: "2px 8px" }}>{label}</td>
                    <td style={{ padding: "2px 8px", textAlign: "right" }}>{inr(lines.reduce((sum, line) => sum + (lineFigures(line)?.[key] || 0), 0))}</td>
                  </tr>
                ))}
                {lines.some((line) => (lineFigures(line)?.tds_amt || 0) > 0) ? (
                  <tr>
                    <td style={{ padding: "2px 8px", fontWeight: 700, color: isCredit ? "#9a3412" : "#166534" }}>{isCredit ? "Dr" : "Cr"}</td>
                    <td style={{ padding: "2px 8px" }}>{isCredit ? "1250 — TDS Receivable" : "2360 — TDS Payable"}</td>
                    <td style={{ padding: "2px 8px", textAlign: "right" }}>{inr(lines.reduce((sum, line) => sum + (lineFigures(line)?.tds_amt || 0), 0))}</td>
                  </tr>
                ) : null}
                {isCredit ? null : (
                  <tr>
                    <td style={{ padding: "2px 8px", fontWeight: 700, color: "#166534" }}>Cr</td>
                    <td style={{ padding: "2px 8px" }}>{nameOf(form.pay_account)}</td>
                    <td style={{ padding: "2px 8px", textAlign: "right", fontWeight: 800 }}>{inr(total)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div style={{ background: "#fff", border: "1px solid #dfeaf8", borderRadius: 8 }}>
          <div style={{ padding: "8px 12px", fontWeight: 700, color: "#0d6efd", background: "#dfeeff" }}>Recent vouchers</div>
          <div style={{ padding: 8 }}>
            <DataTable
              columns={[
                { key: "vch_no", label: "Voucher", minWidth: 140 },
                { key: "vch_type", label: "Type", minWidth: 140 },
                { key: "vch_date", label: "Date", minWidth: 110 },
                { key: "pay_account_name", label: "Cash / Bank", minWidth: 180 },
                { key: "paid_to_name", label: "Party", minWidth: 180 },
                { key: "cost_center", label: "Cost center", minWidth: 120 },
                { key: "cost_type", label: "Cost type", minWidth: 110 },
                { key: "cost_code", label: "Cost code", minWidth: 140 },
                { key: "invoice_no", label: "Invoice no", minWidth: 140 },
                { key: "narration", label: "Narration", minWidth: 240 },
                { key: "total_amt", label: "Net", minWidth: 120, render: (row) => inr(row.total_amt) },
              ]}
              rows={saved.map((row) => ({ ...row, id: row.vch_no }))}
              getKey={(row) => row.vch_no}
              dense
              isHeight={220}
              actions={[{ label: "Edit", icon: <EditIcon fontSize="small" />, onClick: (row) => openVoucher(row.vch_no) }]}
            />
          </div>
        </div>
      </PageBody>
    </MainLayout>
  );
}
