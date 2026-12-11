import { useEffect, useMemo, useState } from "react";
import { Button } from "@mui/material";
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
  fetchExpenseVoucher,
  fetchExpenseVouchers,
  saveExpenseVoucher,
  updateExpenseVoucher,
} from "../../utils/expenseVoucher";

const today = () => moment().format("YYYY-MM-DD");
const num = (v) => {
  const n = parseFloat(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const round2 = (v) => Math.round((num(v) + Number.EPSILON) * 100) / 100;
const inr = (v) => round2(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

let lineSeq = 1;
const blankLine = () => ({ id: `line-${lineSeq++}`, account_code: "", particulars: "", amount: "" });

export default function ExpenseVoucher() {
  const { dialog, closeAlert, showSuccess, showError } = useAlert();
  const { isLoading, withLoading } = useLoading();
  const loc = String(getSessionLocCode() || "").trim().toUpperCase();
  const [accounts, setAccounts] = useState({ pay: [], expense: [], bank_accounts: [] });
  const [saved, setSaved] = useState([]);
  const [form, setForm] = useState({
    vch_no: "AUTO",
    vch_date: today(),
    loc_code: loc,
    pay_account: "1210",
    account_type: "",
    bank_acct_id: "",
    narration: "",
  });
  const [lines, setLines] = useState([blankLine()]);

  const expenseOptions = useMemo(
    () => accounts.expense.map((row) => ({ value: row.account_code, label: `${row.account_code} — ${row.account_name}` })),
    [accounts.expense]
  );
  const payOptions = useMemo(
    () => accounts.pay.map((row) => ({ value: row.account_code, label: `${row.account_code} — ${row.account_name}` })),
    [accounts.pay]
  );
  const nameOf = (code) => {
    const row = [...accounts.expense, ...accounts.pay].find((item) => item.account_code === code);
    return row ? `${row.account_code} — ${row.account_name}` : code;
  };
  const total = round2(lines.reduce((sum, line) => sum + num(line.amount), 0));
  const payRow = accounts.pay.find((row) => row.account_code === form.pay_account);
  const payName = payRow?.account_name || "Cash / Bank";
  const bankRows = (accounts.bank_accounts || []).filter((row) => row.gl_code === form.pay_account);
  const accountTypeOptions = [
    { value: "Current", label: "Current" },
    { value: "Saving", label: "Saving" },
  ];
  const bankAccountOptions = bankRows
    .filter((row) => !form.account_type || (row.account_type || row.account_name) === form.account_type)
    .map((row) => ({
      value: String(row.record_id),
      label: [row.account_no, row.account_type || row.account_name, row.branch_name].filter(Boolean).join(" — "),
    }));
  const selectedBankAccount = bankRows.find((row) => String(row.record_id) === String(form.bank_acct_id));

  const loadLists = async () => {
    const [books, rows] = await Promise.all([
      fetchExpenseAccounts(),
      fetchExpenseVouchers(loc),
    ]);
    setAccounts(books);
    setSaved(rows);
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
      vch_date: today(),
      loc_code: loc,
      pay_account: accounts.pay.some((row) => row.account_code === "1210") ? "1210" : (accounts.pay[0]?.account_code || "1210"),
      account_type: "",
      bank_acct_id: "",
      narration: "",
    });
    setLines([blankLine()]);
  };

  const onCellChange = (id, field, value) => {
    const nextValue = field === "amount" ? value : String(value || "").slice(0, field === "particulars" ? 200 : 20);
    let nextRow;
    setLines((rows) => rows.map((row) => {
      if (String(row.id) !== String(id)) return row;
      nextRow = { ...row, [field]: nextValue };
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
        vch_date: String(header.vch_date || "").slice(0, 10),
        loc_code: header.loc_code || loc,
        pay_account: header.pay_account || "1210",
        account_type: (accounts.bank_accounts || []).find((row) => String(row.record_id) === String(header.bank_acct_id))?.account_type || "",
        bank_acct_id: header.bank_acct_id ? String(header.bank_acct_id) : "",
        narration: header.narration || "",
      });
      const loaded = (data.lines || []).map((line) => ({
        id: `line-${lineSeq++}`,
        account_code: line.account_code || "",
        particulars: line.particulars || "",
        amount: line.amount == null ? "" : String(line.amount),
      }));
      setLines(loaded.length ? loaded : [blankLine()]);
    } catch (error) {
      showError(error?.response?.data?.message || error.message);
    }
  };

  const save = async () => {
    const payloadLines = lines
      .filter((line) => line.account_code || num(line.amount) > 0 || String(line.particulars || "").trim())
      .map((line) => ({
        account_code: line.account_code,
        particulars: line.particulars,
        amount: round2(line.amount),
      }));
    if (!payloadLines.length) {
      showError("Enter at least one expense line");
      return;
    }
    const header = {
      loc_code: loc,
      vch_date: form.vch_date,
      pay_account: form.pay_account,
      bank_acct_id: payRow?.is_bank ? form.bank_acct_id : null,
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
      key: "account_code",
      label: "Expense account",
      minWidth: 280,
      width: 320,
      editable: true,
      options: expenseOptions,
      render: (row) => nameOf(row.account_code),
    },
    { key: "particulars", label: "Particulars", minWidth: 240, width: 280, editable: true },
    { key: "amount", label: "Amount", minWidth: 120, width: 140, editable: true, align: "right", render: (row) => (row.amount === "" ? "" : inr(row.amount)) },
  ];

  return (
    <MainLayout>
      <PageBody title="Expense Voucher">
        <LoadingOverlay isLoading={isLoading} message="Working..." />
        <CommonAlertDialog dialog={dialog} onClose={closeAlert} />
        <PageToolbar
          actions={[
            { label: "New", icon: <AddIcon />, onClick: clearForm },
            { label: "Load", icon: <EditIcon />, onClick: () => openVoucher() },
            { label: "Save", icon: <SaveIcon />, onClick: save },
          ]}
        />
        <div style={{ background: "#fff", border: "1px solid #dfeaf8", borderRadius: 8, padding: 16, marginBottom: 12 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "12px 14px" }}>
            <FormField label="Voucher No" name="vch_no" form={form} setForm={setForm} maxLength={12} />
            <FormField label="Date" name="vch_date" form={form} setForm={setForm} type="date" />
            <FormField label="Branch" name="loc_code" form={form} setForm={setForm} disabled />
            <FormField
              label="Paid from"
              name="pay_account"
              form={form}
              setForm={(next) => setForm({
                ...next,
                account_type: next.pay_account === form.pay_account ? form.account_type : "",
                bank_acct_id: next.pay_account === form.pay_account ? form.bank_acct_id : "",
              })}
              options={payOptions}
            />
            {payRow?.is_bank ? (
              <>
                <FormField
                  label="Account type"
                  name="account_type"
                  form={form}
                  setForm={(next) => setForm({
                    ...next,
                    bank_acct_id: next.account_type === form.account_type ? form.bank_acct_id : "",
                  })}
                  options={accountTypeOptions}
                />
                {form.account_type && bankAccountOptions.length ? (
                  <FormField label="Bank account" name="bank_acct_id" form={form} setForm={setForm} options={bankAccountOptions} />
                ) : null}
                {selectedBankAccount?.branch_name ? (
                  <FormField
                    label="Branch name"
                    name="branch_name"
                    form={{ branch_name: selectedBankAccount.branch_name }}
                    setForm={() => {}}
                    disabled
                  />
                ) : null}
                {form.account_type && bankAccountOptions.length ? null : (
                  <div style={{ fontSize: 13, color: "#9a3412", alignSelf: "center" }}>
                    {form.account_type
                      ? "Add this account number in Bank Account master."
                      : "Select Current or Saving."}
                  </div>
                )}
              </>
            ) : null}
            <div style={{ gridColumn: "span 4" }}>
              <FormField label="Narration" name="narration" form={form} setForm={setForm} maxLength={500} />
            </div>
          </div>
        </div>

        <div style={{ background: "#fff", border: "1px solid #dfeaf8", borderRadius: 8, marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 12px", background: "#dfeeff" }}>
            <span style={{ fontWeight: 700, color: "#0d6efd" }}>
              Debit the expense account. The total is credited to {payName}.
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
              actions={[{ label: "Delete", icon: <DeleteIcon fontSize="small" />, onClick: (row) => setLines((rows) => {
                const next = rows.filter((line) => line.id !== row.id);
                return next.length ? next : [blankLine()];
              }) }]}
            />
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", padding: "4px 12px 12px" }}>
            <table style={{ borderCollapse: "collapse", fontSize: 13, minWidth: 420 }}>
              <tbody>
                {lines.filter((line) => line.account_code && num(line.amount) > 0).map((line) => (
                  <tr key={line.id}>
                    <td style={{ padding: "2px 8px", fontWeight: 700, color: "#9a3412" }}>Dr</td>
                    <td style={{ padding: "2px 8px" }}>{nameOf(line.account_code)}</td>
                    <td style={{ padding: "2px 8px", textAlign: "right" }}>{inr(line.amount)}</td>
                  </tr>
                ))}
                <tr>
                  <td style={{ padding: "2px 8px", fontWeight: 700, color: "#166534" }}>Cr</td>
                  <td style={{ padding: "2px 8px" }}>{nameOf(form.pay_account)}</td>
                  <td style={{ padding: "2px 8px", textAlign: "right", fontWeight: 800 }}>{inr(total)}</td>
                </tr>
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
                { key: "vch_date", label: "Date", minWidth: 110 },
                { key: "pay_account_name", label: "Paid from", minWidth: 180 },
                { key: "narration", label: "Narration", minWidth: 240 },
                { key: "total_amt", label: "Amount", minWidth: 120, render: (row) => inr(row.total_amt) },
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
