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
  const compensationOf = (r) => {
    const n = parseFloat(r.total_amt) - parseFloat(r.taxable_amt) - parseFloat(r.cgst_amt) - parseFloat(r.sgst_amt) - parseFloat(r.igst_amt);
    return Number.isFinite(n) ? Math.max(0, Math.round(n * 100) / 100) : 0;
  };
  const showCompensation = lines.some((r) => compensationOf(r) > 0.009);
  const compensationTotal = lines.reduce((s, r) => s + compensationOf(r), 0);
  const rows = lines.map((r, i) => `
    <tr>
      <td>${i + 1}</td>
      <td>${esc(r.docket_no)}</td>
      <td>${esc(r.docket_date || "")}</td>
      <td>${esc(r.description || "")}</td>
      <td>${esc(r.remarks || "")}</td>
      <td class="num">${fmt(r.taxable_amt)}</td>
      <td class="num">${fmt(r.cgst_amt)}</td>
      <td class="num">${fmt(r.sgst_amt)}</td>
      <td class="num">${fmt(r.igst_amt)}</td>
      ${showCompensation ? `<td class="num">${fmt(compensationOf(r))}</td>` : ""}
      <td class="num">${fmt(r.total_amt)}</td>
    </tr>`).join("");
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
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { border: 1px solid #cbd5e1; padding: 4px 6px; vertical-align: top; }
  th { background: #f1f5f9; text-align: left; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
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
        <th>Sr</th><th>Docket</th><th>Date</th><th>Description</th><th>Remarks</th>
        <th class="num">Taxable</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">IGST</th>${showCompensation ? `<th class="num">Material compensation</th>` : ""}<th class="num">Total</th>
      </tr>
    </thead>
    <tbody>${rows || `<tr><td colspan="${showCompensation ? 11 : 10}">No lines</td></tr>`}</tbody>
  </table>
  <table class="totals">
    <tr><td>Taxable value</td><td class="num">${fmt(h.taxable_amt)}</td></tr>
    <tr><td>CGST</td><td class="num">${fmt(h.cgst_amt)}</td></tr>
    <tr><td>SGST</td><td class="num">${fmt(h.sgst_amt)}</td></tr>
    <tr><td>IGST</td><td class="num">${fmt(h.igst_amt)}</td></tr>
    ${showCompensation ? `<tr><td>Material compensation</td><td class="num">${fmt(compensationTotal)}</td></tr>` : ""}
    <tr><td><strong>Credit note total</strong></td><td class="num"><strong>${fmt(h.total_amt)}</strong></td></tr>
  </table>
  <p class="muted">This credit note reduces the taxable value and tax of the original tax invoice. It reduces the amount receivable from the customer.</p>
  <div class="sign">For ${esc(sup.company_name || "CARGOYAAN XPRESS PRIVATE LTD")}<br/><br/><br/>Authorised signatory</div>
</body></html>`;
  openPrintDocument({ html, title: `Credit Note ${h.cn_no || ""}`, autoPrint: true });
}
