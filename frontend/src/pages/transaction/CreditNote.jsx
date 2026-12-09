import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@mui/material";
import MainLayout from "../../layouts/MainLayout";
import { DataTable, FormField, PageBody } from "../../components/common/MasterPage";
import useAlert from "../../components/common/UseAlert";
import CommonAlertDialog from "../../components/common/CommonAlertDialog";
import useLoading from "../../components/common/UseLoading";
import LoadingOverlay from "../../components/common/LoadingOverlay";
import { SaveIcon, ClearIcon, PrintIcon, EditIcon, AddIcon } from "../../components/common/icons";
import { getSessionLocCode } from "../../utils/authService";
import { cancelCreditNote, fetchCreditNote, fetchCreditNoteSource, saveCreditNote, updateCreditNote } from "../../utils/creditNote";
import { printCreditNote } from "../../components/common/CreditNotePrint";
import moment from "moment";

const today = () => moment().format("YYYY-MM-DD");
const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (v) => Math.round((num(v) + Number.EPSILON) * 100) / 100;
const fmt = (v) => round2(v).toFixed(2);
const inr = (v) => round2(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const REASONS = [
  { value: "01", label: "01 — Taxable value charged in excess" },
  { value: "02", label: "02 — Tax charged in excess" },
  { value: "03", label: "03 — Deficiency in service" },
  { value: "04", label: "04 — Service cancelled" },
  { value: "05", label: "05 — Post-supply discount" },
  { value: "06", label: "06 — Others" },
  { value: "07", label: "07 — Material shortage" },
  { value: "08", label: "08 — Material damage" },
];

const isMaterialLoss = (code) => code === "07" || code === "08";

const billGst = (line) => {
  const taxable = num(line.orig_taxable);
  const cgst = num(line.orig_cgst);
  const sgst = num(line.orig_sgst);
  const igst = num(line.orig_igst);
  const intra = cgst + sgst;
  if (igst > 0.009) return { mode: "igst", rate: taxable > 0.009 ? igst / taxable : 0, cgstShare: 0 };
  if (intra > 0.009) return { mode: "intra", rate: taxable > 0.009 ? intra / taxable : 0, cgstShare: cgst / intra };
  return { mode: "none", rate: 0, cgstShare: 0 };
};

const remainingTax = (line) => {
  const taxable = Math.max(0, round2(num(line.orig_taxable) - num(line.credited_taxable)));
  const cgst = Math.max(0, round2(num(line.orig_cgst) - num(line.credited_cgst)));
  const sgst = Math.max(0, round2(num(line.orig_sgst) - num(line.credited_sgst)));
  const igst = Math.max(0, round2(num(line.orig_igst) - num(line.credited_igst)));
  return { taxable, cgst, sgst, igst, total: round2(taxable + cgst + sgst + igst) };
};

const emptySplit = () => ({ taxable: 0, cgst: 0, sgst: 0, igst: 0, compensation: 0, total: 0 });

const splitDeduction = (line, deduction) => {
  const gross = round2(deduction);
  if (gross <= 0) return emptySplit();
  const remain = remainingTax(line);
  if (remain.total > 0.009 && Math.abs(gross - remain.total) <= 0.001) {
    return { taxable: remain.taxable, cgst: remain.cgst, sgst: remain.sgst, igst: remain.igst, compensation: 0, total: remain.total };
  }
  const gst = billGst(line);
  if (gst.mode === "none" || !(gst.rate > 0)) {
    return { taxable: gross, cgst: 0, sgst: 0, igst: 0, compensation: 0, total: gross };
  }
  const taxable = round2(gross / (1 + gst.rate));
  const taxAmt = round2(gross - taxable);
  if (gst.mode === "igst") return { taxable, cgst: 0, sgst: 0, igst: taxAmt, compensation: 0, total: gross };
  const cgst = round2(taxAmt * gst.cgstShare);
  const sgst = round2(taxAmt - cgst);
  return { taxable, cgst, sgst, igst: 0, compensation: 0, total: round2(taxable + cgst + sgst) };
};

const applySplit = (row, amount, materialLoss) => {
  const tax = splitDeduction(row, amount, materialLoss);
  return {
    ...row,
    credit_amount: fmt(amount),
    split_taxable: fmt(tax.taxable),
    split_cgst: fmt(tax.cgst),
    split_sgst: fmt(tax.sgst),
    split_igst: fmt(tax.igst),
    compensation: fmt(tax.compensation || 0),
    credit_total: fmt(tax.total),
  };
};

const lineColumns = (materialLoss) => [
  { key: "docket_no", label: "Docket", minWidth: 130, align: "left" },
  { key: "docket_date", label: "Date", minWidth: 100 },
  { key: "route", label: "Route", minWidth: 160 },
  { key: "consignee", label: "Consignee", minWidth: 180 },
  { key: "remarks", label: "Remarks", minWidth: 320, width: 320, align: "left", editable: true },
  { key: "freight", label: "Freight", minWidth: 100, align: "right" },
  { key: "orig_taxable", label: "Bill Taxable", minWidth: 110, align: "right" },
  { key: "orig_total", label: "Bill Total", minWidth: 100, align: "right" },
  { key: "balance_total", label: "Balance", minWidth: 110, align: "right" },
  { key: "credit_amount", label: "Deduction", minWidth: 120, align: "right", editable: true },
  { key: "split_taxable", label: "Taxable", minWidth: 100, align: "right", render: (row) => applySplit(row, row.credit_amount, materialLoss).split_taxable },
  { key: "split_cgst", label: "CGST", minWidth: 90, align: "right", render: (row) => applySplit(row, row.credit_amount, materialLoss).split_cgst },
  { key: "split_sgst", label: "SGST", minWidth: 90, align: "right", render: (row) => applySplit(row, row.credit_amount, materialLoss).split_sgst },
  { key: "split_igst", label: "IGST", minWidth: 90, align: "right", render: (row) => applySplit(row, row.credit_amount, materialLoss).split_igst },
  ...(materialLoss ? [{ key: "compensation", label: "Material compensation", minWidth: 150, align: "right", render: (row) => applySplit(row, row.credit_amount, materialLoss).compensation }] : []),
  { key: "credit_total", label: "Credit Total", minWidth: 110, align: "right", render: (row) => applySplit(row, row.credit_amount, materialLoss).credit_total },
];

const priorColumns = [
  { key: "cn_no", label: "Credit Note", minWidth: 140, align: "left" },
  { key: "cn_date", label: "Date", minWidth: 100 },
  { key: "reason", label: "Reason", minWidth: 220 },
  { key: "total_amt", label: "Amount", minWidth: 110, align: "right" },
  { key: "status", label: "Status", minWidth: 90 },
];

const emptyForm = () => ({
  cn_no: "AUTO",
  cn_date: today(),
  loc_code: String(getSessionLocCode() || "").split(" - ")[0].trim().toUpperCase(),
  invoice_no: "",
  reason_code: "01",
  narration: "",
});

const idsOf = (sm) => (sm?.ids instanceof Set ? sm.ids : new Set([...(sm?.ids ?? sm ?? [])]));

function DocketFind({ resetKey, onQuery }) {
  const [text, setText] = useState("");
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { setText(""); }, [resetKey]);
  return (
    <input
      value={text}
      onChange={(e) => {
        const next = e.target.value;
        setText(next);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => onQuery(next), 200);
      }}
      placeholder="Find docket or consignee"
      style={{ height: 32, width: 220, border: "1px solid #cbd5e1", borderRadius: 6, padding: "0 8px", fontSize: 13 }}
    />
  );
}

export default function CreditNote() {
  const { dialog, closeAlert, showError, showSuccess, showWarning } = useAlert();
  const { isLoading, showLoading, hideLoading } = useLoading();
  const [form, setForm] = useState(emptyForm);
  const [source, setSource] = useState(null);
  const [lines, setLines] = useState([]);
  const [sel, setSel] = useState(() => new Set());
  const [search, setSearch] = useState("");
  const [findKey, setFindKey] = useState(0);
  const onQuery = useCallback((value) => setSearch(value), []);
  const [choices, setChoices] = useState([]);
  const [saved, setSaved] = useState(null);
  const [editingCn, setEditingCn] = useState("");
  const [cnNoOpen, setCnNoOpen] = useState(false);

  const invoice = source?.invoice || null;
  const materialLoss = isMaterialLoss(form.reason_code);
  const columns = useMemo(() => lineColumns(materialLoss), [materialLoss]);
  const linesRef = useRef(lines);
  linesRef.current = lines;

  const loadBill = async (invoiceNo = form.invoice_no, locCode = form.loc_code, invoiceDate = "", keepSaved = false) => {
    const no = String(invoiceNo || "").trim();
    if (!no) {
      showError("Enter the original bill number");
      return;
    }
    try {
      showLoading();
      const data = await fetchCreditNoteSource(no, String(locCode || "").trim(), invoiceDate);
      if (data?.choose) {
        setChoices(data.choose);
        setSource(null);
        setLines([]);
        setSel(new Set());
        showError("More than one bill has this number. Pick the branch from the list.");
        return;
      }
      setChoices([]);
      setSource(data);
      setLines((data.lines || []).map((r) => ({ ...r, credit_taxable: "0.00", credit_amount: "0.00" })));
      setSel(new Set());
      setSearch("");
      setFindKey((k) => k + 1);
      setEditingCn("");
      setCnNoOpen(false);
      if (!keepSaved) setSaved(null);
      setForm((prev) => ({
        ...prev,
        invoice_no: data.invoice.invoice_no,
        loc_code: data.invoice.loc_code,
        narration: prev.narration || `Credit note against tax invoice ${data.invoice.invoice_no} dated ${data.invoice.invoice_date} under section 34 of the CGST Act`,
      }));
    } catch (e) {
      showError(e?.response?.data?.message || e.message || "Bill was not found");
    } finally {
      hideLoading();
    }
  };

  const shown = useMemo(() => {
    const q = search.trim().toUpperCase();
    return lines.filter((r) => !q || `${r.docket_no} ${r.consignee} ${r.route} ${r.remarks || ""}`.toUpperCase().includes(q));
  }, [lines, search]);

  const viewRows = useMemo(() => shown.map((r) => {
    const tax = splitDeduction(r, r.credit_amount, materialLoss);
    return {
      ...r,
      split_taxable: fmt(tax.taxable),
      split_cgst: fmt(tax.cgst),
      split_sgst: fmt(tax.sgst),
      split_igst: fmt(tax.igst),
      compensation: fmt(tax.compensation || 0),
      credit_total: fmt(tax.total),
    };
  }), [shown, materialLoss]);

  const totals = useMemo(() => lines.reduce((s, r) => {
    const tax = splitDeduction(r, r.credit_amount, materialLoss);
    return {
      taxable: round2(s.taxable + tax.taxable),
      cgst: round2(s.cgst + tax.cgst),
      sgst: round2(s.sgst + tax.sgst),
      igst: round2(s.igst + tax.igst),
      compensation: round2(s.compensation + (tax.compensation || 0)),
      total: round2(s.total + tax.total),
      count: s.count + (tax.total > 0.009 ? 1 : 0),
    };
  }, { taxable: 0, cgst: 0, sgst: 0, igst: 0, compensation: 0, total: 0, count: 0 }), [lines, materialLoss]);

  const gstLabel = useMemo(() => {
    const taxable = lines.reduce((s, r) => s + num(r.orig_taxable), 0);
    const cgst = lines.reduce((s, r) => s + num(r.orig_cgst), 0);
    const sgst = lines.reduce((s, r) => s + num(r.orig_sgst), 0);
    const igst = lines.reduce((s, r) => s + num(r.orig_igst), 0);
    if (!(taxable > 0)) return "";
    if (igst > 0.009 && cgst + sgst <= 0.009) return `IGST ${((igst / taxable) * 100).toFixed(2)}%`;
    if (cgst + sgst > 0.009) {
      return `CGST ${((cgst / taxable) * 100).toFixed(2)}% + SGST ${((sgst / taxable) * 100).toFixed(2)}%`;
    }
    return "No GST on this bill";
  }, [lines]);

  const onSelect = (sm) => {
    const visible = new Set(shown.map((r) => r.id));
    const picked = idsOf(sm);
    const next = new Set([...sel].filter((id) => !visible.has(id)));
    picked.forEach((id) => next.add(id));
    setSel(next);
    setLines((rows) => rows.map((r) => {
      if (!visible.has(r.id)) return r;
      if (!next.has(r.id)) return { ...r, credit_amount: "0.00" };
      if (num(r.credit_amount) > 0) return r;
      const remain = remainingTax(r).total;
      return { ...r, credit_amount: remain > 0 ? fmt(remain) : "0.00" };
    }));
  };

  const onCellChange = (id, field, value) => {
    if (field === "remarks") {
      const row = linesRef.current.find((r) => String(r.id) === String(id));
      if (!row) return undefined;
      const nextRow = { ...row, remarks: String(value || "").slice(0, 500) };
      setLines((rows) => rows.map((r) => (String(r.id) === String(id) ? nextRow : r)));
      return nextRow;
    }
    if (field !== "credit_amount") return undefined;
    const row = linesRef.current.find((r) => String(r.id) === String(id));
    if (!row) return undefined;
    let amt = round2(value);
    if (amt < 0) amt = 0;
    const pool = (source?.lines?.length ? source.lines : linesRef.current);
    const ceiling = round2(pool.reduce((s, r) => s + Math.max(0, round2(num(r.orig_taxable) - num(r.credited_taxable))), 0));
    const others = linesRef.current
      .filter((r) => String(r.id) !== String(id))
      .reduce((s, r) => s + num(r.credit_amount), 0);
    const max = round2(Math.max(0, ceiling - others));
    if (amt - 0.009 > max) {
      showError(`Deduction cannot exceed the bill taxable amount ${fmt(ceiling)}`);
      amt = max;
    }
    const nextRow = applySplit(row, amt, materialLoss);
    setLines((rows) => rows.map((r) => (String(r.id) === String(id) ? nextRow : r)));
    setSel((prev) => {
      const next = new Set(prev);
      if (amt > 0.009) next.add(id);
      else next.delete(id);
      return next;
    });
    return nextRow;
  };

  const creditAll = () => {
    showWarning(
      "Credit the full balance",
      `This prepares a credit note for the full remaining value of bill ${invoice?.invoice_no || form.invoice_no}, ${inr(lines.reduce((s, r) => s + num(r.balance_total), 0))}. You can still change lines before saving.`,
      () => {
        setLines((rows) => rows.map((r) => {
          const remain = remainingTax(r).total;
          return { ...r, credit_amount: remain > 0 ? fmt(remain) : "0.00" };
        }));
        setSel(new Set(lines.filter((r) => remainingTax(r).total > 0.009).map((r) => r.id)));
        closeAlert();
      }
    );
  };

  const clearAmounts = () => {
    setLines((rows) => rows.map((r) => ({ ...r, credit_amount: "0.00" })));
    setSel(new Set());
  };

  const doSave = async () => {
    const currentUser = JSON.parse(localStorage.getItem("current_user") || "null");
    try {
      showLoading();
      const payload = {
        header: {
          cn_date: form.cn_date,
          loc_code: invoice.loc_code,
          invoice_no: invoice.invoice_no,
          invoice_date: invoice.invoice_date,
          reason_code: form.reason_code,
          narration: form.narration,
          division_code: currentUser?.division_code ?? null,
          created_by: currentUser?.user_id || currentUser?.user_name || "",
          modified_by: currentUser?.user_id || currentUser?.user_name || "",
        },
        lines: lines.filter((r) => num(r.credit_amount) > 0.009).map((r) => ({
          inv_sr_no: r.inv_sr_no,
          credit_amount: r.credit_amount,
          remarks: r.remarks || "",
        })),
      };
      const result = editingCn
        ? await updateCreditNote(editingCn, payload)
        : await saveCreditNote(payload);
      setSaved(result);
      setForm((prev) => ({ ...prev, cn_no: result.header.cn_no }));
      if (!editingCn) {
        setLines((rows) => rows.map((r) => ({ ...r, credit_amount: "0.00" })));
        setSel(new Set());
      }
      setSource((prev) => {
        if (!prev) return prev;
        const entry = {
          cn_no: result.header.cn_no,
          cn_date: result.header.cn_date,
          loc_code: result.header.loc_code,
          total_amt: result.header.total_amt,
          cancel_flag: result.header.cancel_flag || "",
          reason: result.header.reason_label || form.reason_code,
        };
        const rest = (prev.prior || []).filter((r) => r.cn_no !== result.header.cn_no);
        return { ...prev, prior: [entry, ...rest] };
      });
      showSuccess(editingCn
        ? `Credit note ${result.header.cn_no} updated. Bill ${invoice.invoice_no} is unchanged.`
        : `Credit note ${result.header.cn_no} saved for ${inr(result.header.total_amt)}. Bill ${invoice.invoice_no} is unchanged.`);
    } catch (e) {
      showError(e?.response?.data?.message || e.message || "Credit note was not saved");
    } finally {
      hideLoading();
    }
  };

  const handleSave = () => {
    if (!invoice) {
      showError("Load the original bill first");
      return;
    }
    if (invoice.cancelled) {
      showError("This bill is cancelled");
      return;
    }
    if (!form.cn_date) {
      showError("Credit note date is required");
      return;
    }
    if (form.cn_date < invoice.invoice_date) {
      showError("Credit note date cannot be before the tax invoice date");
      return;
    }
    if (form.reason_code === "06" && !String(form.narration || "").trim()) {
      showError("Narration is required when the reason is Others");
      return;
    }
    if (totals.total <= 0.009) {
      showError("Enter the deduction on a docket. GST is worked back from that amount");
      return;
    }
    const message = editingCn
      ? `Update credit note ${editingCn} to ${inr(totals.total)}? Bill ${invoice.invoice_no} stays as it is.`
      : `Save credit note of ${inr(totals.total)} against bill ${invoice.invoice_no}? The bill stays as it is.`;
    showWarning("Save credit note", message, () => {
      closeAlert();
      doSave();
    });
  };

  const printSaved = async (row) => {
    try {
      const note = row?.header ? row : await fetchCreditNote(row.cn_no, row.loc_code || invoice?.loc_code);
      printCreditNote({ ...note, supplier: source?.supplier || {} });
    } catch (e) {
      showError(e?.response?.data?.message || e.message || "Unable to print");
    }
  };

  const cancelSaved = (row) => {
    showWarning(
      "Cancel credit note",
      `Cancel ${row.cn_no}? The amount goes back onto bill ${invoice?.invoice_no || ""}.`,
      async () => {
        closeAlert();
        try {
          showLoading();
          await cancelCreditNote(row.cn_no, row.loc_code || invoice?.loc_code);
          showSuccess(`Credit note ${row.cn_no} cancelled`);
          if (invoice) await loadBill(invoice.invoice_no, invoice.loc_code, invoice.invoice_date);
        } catch (e) {
          showError(e?.response?.data?.message || e.message || "Credit note was not cancelled");
        } finally {
          hideLoading();
        }
      }
    );
  };

  const startEdit = async (row) => {
    const cnNo = row?.cn_no || row?.header?.cn_no;
    const loc = row?.loc_code || row?.header?.loc_code || invoice?.loc_code;
    if (!cnNo) {
      showError("Choose a credit note to edit");
      return;
    }
    try {
      showLoading();
      const note = row?.header ? row : await fetchCreditNote(cnNo, loc);
      if (String(note.header.cancel_flag || "").toUpperCase() === "Y") {
        showError("A cancelled credit note cannot be edited");
        return;
      }
      const data = await fetchCreditNoteSource(
        note.header.orig_invoice_no,
        note.header.orig_invoice_loc || loc,
        note.header.orig_invoice_date,
        note.header.cn_no,
      );
      if (data?.choose) {
        showError("The original bill could not be opened");
        return;
      }
      const loss = isMaterialLoss(note.header.reason_code);
      const noteLines = note.details || [];
      const bySr = new Map(noteLines.map((d) => [String(d.orig_sr_no), d]));
      const byDocket = new Map(noteLines.map((d) => [String(d.docket_no || "").trim().toUpperCase(), d]));
      const loaded = (data.lines || []).flatMap((r) => {
        const savedLine = bySr.get(String(r.inv_sr_no))
          || byDocket.get(String(r.docket_no || "").trim().toUpperCase());
        if (!savedLine || num(savedLine.total_amt) <= 0.009) return [];
        return [applySplit({ ...r, remarks: String(savedLine.remarks || r.remarks || "").trim() }, savedLine.total_amt, loss)];
      });
      if (!loaded.length) {
        showError(`Credit note ${note.header.cn_no} has no docket lines`);
        return;
      }
      setChoices([]);
      setSource(data);
      setSearch("");
      setFindKey((k) => k + 1);
      setLines(loaded);
      setSel(new Set(loaded.filter((r) => num(r.credit_amount) > 0.009).map((r) => r.id)));
      setSaved(note);
      setEditingCn(note.header.cn_no);
      setCnNoOpen(false);
      setForm({
        cn_no: note.header.cn_no,
        cn_date: note.header.cn_date,
        loc_code: note.header.loc_code,
        invoice_no: note.header.orig_invoice_no,
        reason_code: note.header.reason_code,
        narration: note.header.narration || "",
      });
    } catch (e) {
      showError(e?.response?.data?.message || e.message || "Credit note could not be opened");
    } finally {
      hideLoading();
    }
  };

  const handleEdit = () => {
    if (!cnNoOpen) {
      setCnNoOpen(true);
      setForm((prev) => ({
        ...prev,
        cn_no: String(prev.cn_no || "").trim().toUpperCase() === "AUTO" ? "" : prev.cn_no,
      }));
      return;
    }
    const cnNo = String(form.cn_no || "").trim();
    if (!cnNo || cnNo.toUpperCase() === "AUTO") {
      showError("Enter the credit note number");
      return;
    }
    startEdit({ cn_no: cnNo, loc_code: form.loc_code });
  };

  const handleClear = () => {
    setForm(emptyForm());
    setSource(null);
    setLines([]);
    setSel(new Set());
    setChoices([]);
    setSaved(null);
    setEditingCn("");
    setCnNoOpen(false);
    setSearch("");
    setFindKey((k) => k + 1);
  };

  const priorRows = (source?.prior || []).map((r) => ({
    ...r,
    id: r.cn_no,
    status: String(r.cancel_flag || "").toUpperCase() === "Y" ? "Cancelled" : "Active",
  }));

  const entry = [
    ["Dr", "Freight and other income", totals.taxable],
    ["Dr", "Output CGST", totals.cgst],
    ["Dr", "Output SGST", totals.sgst],
    ["Dr", "Output IGST", totals.igst],
    ["Dr", "Material compensation", totals.compensation || 0],
    ["Cr", `Sundry debtors — ${invoice?.bp_name || "customer"}`, totals.total],
  ].filter((r) => r[0] === "Cr" || r[2] > 0.009);

  return (
    <MainLayout>
      <PageBody title="Credit Note">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, marginBottom: 12, flexWrap: "wrap" }}>
          <div style={{ color: "#475569", fontSize: 13, maxWidth: 720 }}>
            A credit note under section 34 reduces the taxable value and GST of a tax invoice already issued. It is linked to that invoice and reduces the amount still receivable.
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Button variant="contained" startIcon={<SaveIcon />} onClick={handleSave} sx={btn("#1ca562", "#119154")}>{editingCn ? "Update" : "Save"}</Button>
            <Button variant="contained" startIcon={<EditIcon />} onClick={handleEdit} sx={btn("#d97706", "#b45309")}>Edit</Button>
            <Button variant="contained" startIcon={<PrintIcon />} onClick={() => saved && printSaved(saved)} disabled={!saved} sx={btn("#1f6feb", "#1d4ed8")}>Print</Button>
            <Button variant="contained" startIcon={<AddIcon />} onClick={handleClear} sx={btn("#0f766e", "#0d9488")}>New</Button>
            <Button variant="contained" startIcon={<ClearIcon />} onClick={handleClear} sx={btn("#8c98ab", "#6a7280")}>Clear</Button>
          </div>
        </div>

        <div style={{ background: "#fff", border: "1px solid #dfeaf8", borderRadius: 8, marginBottom: 12 }}>
          <div style={{ padding: "10px 14px", fontWeight: 700, color: "#0d6efd", background: "#dfeeff" }}>Original tax invoice</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: "12px 14px", padding: 16, background: "#f8fafc" }}>
            <FormField
              label="Credit Note No"
              name="cn_no"
              form={form}
              setForm={setForm}
              disabled={!cnNoOpen}
              autoFocus={cnNoOpen}
              maxLength={12}
              onKeyDown={(e) => {
                if (e.key === "Enter" && cnNoOpen) {
                  e.preventDefault();
                  handleEdit();
                }
              }}
            />
            <FormField label="Credit Note Date" name="cn_date" type="date" form={form} setForm={setForm} required />
            <FormField label="Branch" name="loc_code" form={form} setForm={setForm} />
            <FormField label="Bill No" name="invoice_no" form={form} setForm={setForm} required />
            <div style={{ display: "flex", alignItems: "center" }}>
              <Button variant="contained" onClick={() => loadBill(form.invoice_no, form.loc_code)} sx={btn("#1f6feb", "#1d4ed8")}>Load bill</Button>
            </div>
            <FormField label="Reason" name="reason_code" form={form} setForm={setForm} options={REASONS} required />
            <div style={{ gridColumn: "span 6" }}>
              <FormField label="Narration" name="narration" form={form} setForm={setForm} />
            </div>
          </div>
          {invoice && (
            <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1.2fr 1fr", gap: 12, padding: 16 }}>
              <Party title="Supplier" lines={[source.supplier?.company_name || "CARGOYAAN XPRESS PRIVATE LTD", source.supplier?.branch_name, source.supplier?.branch_address, invoice.loc_gstin ? `GSTIN ${invoice.loc_gstin}` : ""]} />
              <Party title="Recipient" lines={[invoice.bp_name, invoice.bp_code ? `Code ${invoice.bp_code}` : "", invoice.bp_address, invoice.bp_gstin ? `GSTIN ${invoice.bp_gstin}` : ""]} />
              <Party title="Invoice" lines={[
                `Bill ${invoice.invoice_no} dated ${invoice.invoice_date}`,
                `Branch ${invoice.loc_code}`,
                invoice.sac_code ? `SAC ${invoice.sac_code}` : "",
                invoice.place_of_supply ? `Place of supply ${invoice.place_of_supply}` : "",
                `Invoice value ${inr(invoice.total_inv_amt)}`,
                `Collected ${inr(invoice.collected_amt)}`,
                `Already credited ${inr(invoice.credited_amt)}`,
                `Outstanding ${inr(invoice.outstanding_amt)}`,
              ]} />
            </div>
          )}
        </div>

        {choices.length > 0 && (
          <div style={{ background: "#fff", border: "1px solid #dfeaf8", borderRadius: 8, marginBottom: 12, padding: 12 }}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>Bills numbered {form.invoice_no}</div>
            {choices.map((c) => (
              <button
                key={`${c.loc_code}-${c.invoice_date}`}
                type="button"
                onClick={() => loadBill(c.invoice_no, c.loc_code, c.invoice_date)}
                style={{ display: "block", width: "100%", textAlign: "left", marginBottom: 6, padding: "8px 10px", border: "1px solid #dbe3ee", borderRadius: 6, background: "#f8fafc", cursor: "pointer" }}
              >
                {c.loc_code} · {c.invoice_date} · {c.bp_name} · {inr(c.total_inv_amt)}
              </button>
            ))}
          </div>
        )}

        <div style={{ background: "#fff", border: "1px solid #dfeaf8", borderRadius: 8, marginBottom: 12, maxWidth: "calc(100% - 72px)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", padding: "8px 12px", background: "#dfeeff" }}>
            <span style={{ fontWeight: 700, color: "#0d6efd" }}>
              {`Enter the deduction, including material added to the freight. Any amount up to the bill taxable ${inr(round2((source?.lines || lines).reduce((s, r) => s + Math.max(0, round2(num(r.orig_taxable) - num(r.credited_taxable))), 0)))} is accepted. It is split into taxable, CGST, SGST and IGST at the bill rate${gstLabel ? ` (${gstLabel})` : ""}.`}
            </span>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <DocketFind resetKey={findKey} onQuery={onQuery} />
              <Button size="small" variant="outlined" onClick={creditAll} disabled={!lines.length}>Credit full balance</Button>
              <Button size="small" variant="outlined" onClick={clearAmounts}>Clear amounts</Button>
            </div>
          </div>
          <div style={{ padding: 8 }}>
            <DataTable
              columns={columns}
              rows={viewRows}
              getKey={(r) => r.id}
              dense
              rowHeight={34}
              headerHeight={40}
              autoHeight={false}
              isHeight={420}
              scroll={{ horizontal: true }}
              checkboxSelection
              isRowSelectable={() => true}
              selectedRowColor="#dcfce7"
              rowSelectionModel={{ type: "include", ids: sel }}
              onRowSelectionModelChange={onSelect}
              singleClick
              onCellChange={onCellChange}
            />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 16, padding: "8px 12px 12px", flexWrap: "wrap" }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>
              Lines {totals.count} · Taxable {inr(totals.taxable)} · CGST {inr(totals.cgst)} · SGST {inr(totals.sgst)} · IGST {inr(totals.igst)}
              {materialLoss ? ` · Material compensation ${inr(totals.compensation)}` : ""} · Credit note {inr(totals.total)}
            </div>
            <table style={{ borderCollapse: "collapse", fontSize: 12, minWidth: 360 }}>
              <tbody>
                {entry.map((r) => (
                  <tr key={`${r[0]}-${r[1]}`}>
                    <td style={{ padding: "2px 8px", fontWeight: 700, color: r[0] === "Dr" ? "#9a3412" : "#166534" }}>{r[0]}</td>
                    <td style={{ padding: "2px 8px" }}>{r[1]}</td>
                    <td style={{ padding: "2px 8px", textAlign: "right" }}>{inr(r[2])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {priorRows.length > 0 && (
          <div style={{ background: "#fff", border: "1px solid #dfeaf8", borderRadius: 8 }}>
            <div style={{ padding: "8px 12px", fontWeight: 700, color: "#0d6efd", background: "#dfeeff" }}>Credit notes already issued on this bill</div>
            <div style={{ padding: 8 }}>
              <DataTable
                columns={priorColumns}
                rows={priorRows}
                getKey={(r) => r.id}
                dense
                rowHeight={34}
                headerHeight={40}
                autoHeight
                scroll={{ horizontal: true }}
              />
            </div>
            <div style={{ display: "flex", gap: 8, padding: "0 12px 12px", flexWrap: "wrap" }}>
              {priorRows.map((r) => (
                <Button key={`print-${r.cn_no}`} size="small" variant="outlined" onClick={() => printSaved(r)}>
                  Print {r.cn_no}
                </Button>
              ))}
              {priorRows.filter((r) => r.status === "Active").map((r) => (
                <Button key={`edit-${r.cn_no}`} size="small" variant="outlined" onClick={() => startEdit(r)}>
                  Edit {r.cn_no}
                </Button>
              ))}
              {priorRows.filter((r) => r.status === "Active").map((r) => (
                <Button key={r.cn_no} size="small" color="warning" variant="outlined" onClick={() => cancelSaved(r)}>
                  Cancel {r.cn_no}
                </Button>
              ))}
            </div>
          </div>
        )}

        <CommonAlertDialog dialog={dialog} onClose={closeAlert} />
        <LoadingOverlay isLoading={isLoading} message="Working..." />
      </PageBody>
    </MainLayout>
  );
}

function Party({ title, lines }) {
  return (
    <div style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 10, background: "#fff" }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#0369a1", marginBottom: 4 }}>{title}</div>
      {lines.filter(Boolean).map((line) => (
        <div key={line} style={{ fontSize: 12, lineHeight: 1.45 }}>{line}</div>
      ))}
    </div>
  );
}

const btn = (from, to) => ({
  background: `linear-gradient(135deg, ${from}, ${to})`,
  borderRadius: "6px",
  fontWeight: 700,
  textTransform: "none",
  boxShadow: "none",
  minWidth: "110px",
  "&:hover": { opacity: 0.92, background: `linear-gradient(135deg, ${from}, ${to})` },
});
