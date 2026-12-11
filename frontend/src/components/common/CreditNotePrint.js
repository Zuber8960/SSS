import { openPrintDocument } from "../../utils/printBridge";
import { getTenantConfig } from "../../utils/tenantService";

const esc = (v) => String(v ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");

const fmt = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00";
};

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

// The goods invoice amount is GST-inclusive. Split it at the GST rate charged on the docket.
const invoiceSplit = (gross, line) => {
  const total = round2(num(gross));
  if (!total) return { taxable: "", gst: "", total: "" };
  const base = num(line?.freight);
  const gstAmt = num(line?.billed_gst);
  const rate = base > 0.009 ? gstAmt / base : 0.18;
  const taxable = rate > 0 ? Math.round(total / (1 + rate)) : Math.round(total);
  const tax = round2(total - taxable);
  return { taxable, gst: tax, total };
};

const REASONS = {
  "01": "Taxable value charged in excess",
  "02": "Tax charged in excess",
  "03": "Deficiency in service",
  "04": "Service cancelled",
  "05": "Post-supply discount",
  "06": "Others",
  "07": "Material shortage",
  "08": "Material damage",
};

export function printCreditNote({ header, details, supplier }) {
  const h = header || {};
  const lines = Array.isArray(details) ? details : [];
  const sup = supplier || {};
  const logoUrl = getTenantConfig()?.logo_url || "";
  const logoSrc = logoUrl ? encodeURI(logoUrl) : "";
  const reason = h.reason_label || REASONS[h.reason_code] || h.reason_code || "";
  const colCount = 7;
  let sumTaxable = 0;
  let sumGst = 0;
  let sumTotal = 0;
  const invoiceLines = (r) => {
    if (Array.isArray(r.invoices) && r.invoices.length) return r.invoices;
    if (!r.inv_nos && (r.inv_value === "" || r.inv_value == null)) return [{ inv_no: "", inv_date: "", inv_value: "" }];
    return [{ inv_no: r.inv_nos || "", inv_date: r.inv_dates || "", inv_value: r.inv_value }];
  };
  let sr = 0;
  const rows = lines.map((r) => {
    sr += 1;
    const docketSr = sr;
    const invoiceRows = invoiceLines(r).map((inv) => {
      sr += 1;
      const split = inv.inv_value === "" || inv.inv_value == null
        ? { taxable: 0, gst: 0, total: 0 }
        : invoiceSplit(inv.inv_value, r);
      sumTaxable = round2(sumTaxable + split.taxable);
      sumGst = round2(sumGst + split.gst);
      sumTotal = round2(sumTotal + split.total);
      return `
    <tr class="inv-row">
      <td>${sr}</td>
      <td>${esc(inv.inv_no || "")}</td>
      <td>${esc(inv.inv_date || "")}</td>
      <td class="num">${fmt(split.taxable)}</td>
      <td class="num">${fmt(split.gst)}</td>
      <td class="num">${fmt(split.total)}</td>
      <td>${esc(r.remarks || "")}</td>
    </tr>`;
    }).join("");
    const docketTaxable = num(r.freight);
    const docketGst = num(r.billed_gst);
    const docketTotal = num(r.billed_amt);
    sumTaxable = round2(sumTaxable + docketTaxable);
    sumGst = round2(sumGst + docketGst);
    sumTotal = round2(sumTotal + docketTotal);
    return `
    <tr>
      <td>${docketSr}</td>
      <td>${esc(r.docket_no)}</td>
      <td>${esc(r.docket_date || "")}</td>
      <td class="num">${fmt(docketTaxable)}</td>
      <td class="num">${fmt(docketGst)}</td>
      <td class="num">${fmt(docketTotal)}</td>
      <td>${esc(r.remarks || "")}</td>
    </tr>
    ${invoiceRows}`;
  }).join("");
  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"/><title>Credit Note ${esc(h.cn_no)}</title>
<style>
  * { box-sizing: border-box; }
  @page { size: A4 landscape; margin: 1.5in 8mm 8mm 8mm; }
  @page :first { margin: 8mm; }
  html, body { height: auto; }
  body { font-family: Arial, sans-serif; color: #1e293b; background: #fff; margin: 0; padding: 12px; font-size: 12px; }
  @media print {
    html, body {
      width: auto !important;
      height: auto !important;
      min-height: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
    }
  }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #333; padding-bottom: 12px; margin-bottom: 16px; }
  .company { font-size: 22px; font-weight: 800; }
  h1 { letter-spacing: 1px; margin: 0 0 4px; font-size: 20px; }
  .sub { color: #475569; margin-bottom: 0; }
  .doc-box { text-align: center; border: 2px solid #333; padding: 10px 24px; }
  .doc-box h1 { font-size: 16px; }
  .box { display: flex; gap: 16px; margin-bottom: 12px; }
  .box > div { flex: 1; border: 1px solid #cbd5e1; padding: 8px 10px; }
  .box h2 { margin: 0 0 6px; font-size: 11px; color: #0369a1; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 9px; }
  th, td { border: 1px solid #cbd5e1; padding: 3px 4px; vertical-align: top; }
  th { background: #f1f5f9; text-align: left; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  tr.inv-row td { background: #f8fafc; font-size: 10px; }
  .totals { width: 320px; margin-left: auto; margin-top: 8px; }
  .sign { margin-top: 36px; text-align: right; }
  .muted { color: #64748b; }
</style></head><body>
  <div class="header">
    <div>
      ${logoSrc ? `<img src="${logoSrc}" alt="Logo" style="max-height:60px;max-width:120px;object-fit:contain"/>` : ""}
      <div class="company">${esc(sup.company_name || "CARGOYAAN XPRESS PRIVATE LTD")}</div>
    </div>
    <div class="doc-box">
      <h1>CREDIT NOTE</h1>
      <div class="sub">Issued under section 34 of the CGST Act, 2017</div>
    </div>
  </div>
  <div class="box">
    <div>
      <h2>SUPPLIER</h2>
      <strong>${esc(sup.company_name || "CARGOYAAN XPRESS PRIVATE LTD")}</strong><br/>
      ${esc(sup.branch_name || h.loc_code || "")}<br/>
      ${esc(sup.branch_address || sup.address || "")}<br/>
      GSTIN: ${esc(h.loc_gstin || sup.branch_gstin || sup.gstin || "")}
    </div>
    <div>
      <h2>RECIPIENT</h2>
      <strong>${esc(h.bp_name || "")}</strong><br/>
      ${esc(h.bp_address || "")}<br/>
      GSTIN: ${esc(h.bp_gstin || "")}<br/>
      Customer code: ${esc(h.bp_code || "")}
    </div>
    <div>
      <h2>DOCUMENT</h2>
      Credit note no: <strong>${esc(h.cn_no)}</strong><br/>
      Date: ${esc(h.cn_date)}<br/>
      Original tax invoice: <strong>${esc(h.orig_invoice_no)}</strong><br/>
      Invoice date: ${esc(h.orig_invoice_date)}<br/>
      Invoice branch: ${esc(h.orig_invoice_loc || h.loc_code)}<br/>
      Place of supply: ${esc(h.place_of_supply || "")}<br/>
      SAC: ${esc(h.sac_code || "")}
    </div>
  </div>
  <div><strong>Reason:</strong> ${esc(reason)}</div>
  <div style="margin-top:4px"><strong>Narration:</strong> ${esc(h.narration || "")}</div>
  <table>
    <thead>
      <tr>
        <th>Sr</th><th>Docket/Inv No</th><th>Date</th>
        <th class="num">Docket/Inv Taxable</th><th class="num">GST</th><th class="num">Total</th>
        <th>Remarks</th>
      </tr>
    </thead>
    <tbody>${rows || `<tr><td colspan="${colCount}">No lines</td></tr>`}</tbody>
  </table>
  <table class="totals">
    <tr><td>Taxable value</td><td class="num">${fmt(sumTaxable)}</td></tr>
    <tr><td>GST</td><td class="num">${fmt(sumGst)}</td></tr>
    <tr><td><strong>Total</strong></td><td class="num"><strong>${fmt(sumTotal)}</strong></td></tr>
  </table>
  <p class="muted">This credit note reduces the taxable value and tax of the original tax invoice. It reduces the amount receivable from the customer.</p>
  <div class="sign">For ${esc(sup.company_name || "CARGOYAAN XPRESS PRIVATE LTD")}<br/><br/><br/>Authorised signatory</div>
</body></html>`;
  openPrintDocument({ html, title: `Credit Note ${h.cn_no || ""}`, autoPrint: true });
}
