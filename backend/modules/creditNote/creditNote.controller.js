const db = require('../../config/db');
const { applyInvoiceTenant, applyTenant, rowOwned } = require('../../utils/tenantScope');

const REASONS = {
  '01': 'Taxable value charged in excess',
  '02': 'Tax charged in excess',
  '03': 'Deficiency in service',
  '04': 'Service cancelled',
  '05': 'Post-supply discount',
  '06': 'Others',
  '07': 'Material shortage',
  '08': 'Material damage',
};

const GST_STATE = {
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
  '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur',
  '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal',
  '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
  '26': 'Dadra and Nagar Haveli and Daman and Diu', '27': 'Maharashtra', '29': 'Karnataka',
  '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
  '97': 'Other Territory',
};

const n = (v) => {
  const x = parseFloat(v);
  return Number.isFinite(x) ? x : 0;
};
const round2 = (v) => Math.round((n(v) + Number.EPSILON) * 100) / 100;
const money = (v) => round2(v).toFixed(2);
const isoDate = (v) => {
  if (!v) return '';
  if (typeof v === 'string') return v.slice(0, 10);
  if (v instanceof Date) return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(v);
  return String(v).slice(0, 10);
};
const locOf = (v) => String(v || '').split(' - ')[0].trim().toUpperCase();
const isCancelled = (v) => ['Y', 'C', '1', 'TRUE'].includes(String(v || '').trim().toUpperCase());
const text = (v, max) => String(v ?? '').trim().slice(0, max);

function placeOfSupply(gstin) {
  const code = String(gstin || '').trim().slice(0, 2);
  if (!GST_STATE[code]) return '';
  return `${code} - ${GST_STATE[code]}`;
}

function fySuffix(dateStr) {
  const [y, m] = String(dateStr || '').split('-').map((x) => parseInt(x, 10));
  if (!y || !m) return '';
  return String(m >= 4 ? y + 1 : y).slice(-2);
}

function numberPrefix(loc, dateStr) {
  const loc4 = locOf(loc).replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(4, 'X');
  return `CN${fySuffix(dateStr)}${loc4}`;
}

function billGst(line) {
  const taxable = n(line.orig_taxable);
  const cgst = n(line.orig_cgst);
  const sgst = n(line.orig_sgst);
  const igst = n(line.orig_igst);
  const intra = cgst + sgst;
  if (igst > 0.009) {
    return { mode: 'igst', rate: taxable > 0.009 ? igst / taxable : 0, cgstShare: 0 };
  }
  if (intra > 0.009) {
    return { mode: 'intra', rate: taxable > 0.009 ? intra / taxable : 0, cgstShare: cgst / intra };
  }
  return { mode: 'none', rate: 0, cgstShare: 0 };
}

function remainingTax(line) {
  const taxable = Math.max(0, round2(n(line.orig_taxable) - n(line.credited_taxable)));
  const cgst = Math.max(0, round2(n(line.orig_cgst) - n(line.credited_cgst)));
  const sgst = Math.max(0, round2(n(line.orig_sgst) - n(line.credited_sgst)));
  const igst = Math.max(0, round2(n(line.orig_igst) - n(line.credited_igst)));
  return { taxable, cgst, sgst, igst, total: round2(taxable + cgst + sgst + igst) };
}

function taxableLeft(sourceLines) {
  return round2(sourceLines.reduce((s, r) => s + remainingTax(r).taxable, 0));
}

// The deduction is GST-inclusive. It may be more than one docket line when material is added to the freight.
// The limit is the taxable amount still left on the whole bill. GST is split at that line's bill rate.
function splitDeduction(line, deduction) {
  const gross = round2(deduction);
  if (gross <= 0.009) return null;
  const remain = remainingTax(line);
  if (remain.total > 0.009 && Math.abs(gross - remain.total) <= 0.001) {
    return { taxable: remain.taxable, cgst: remain.cgst, sgst: remain.sgst, igst: remain.igst, compensation: 0, total: remain.total };
  }
  const gst = billGst(line);
  if (gst.mode === 'none' || !(gst.rate > 0)) {
    return { taxable: gross, cgst: 0, sgst: 0, igst: 0, compensation: 0, total: gross };
  }
  const taxable = round2(gross / (1 + gst.rate));
  const taxAmt = round2(gross - taxable);
  if (gst.mode === 'igst') {
    return { taxable, cgst: 0, sgst: 0, igst: taxAmt, compensation: 0, total: gross };
  }
  const cgst = round2(taxAmt * gst.cgstShare);
  const sgst = round2(taxAmt - cgst);
  return { taxable, cgst, sgst, igst: 0, compensation: 0, total: round2(taxable + cgst + sgst) };
}

async function nextCnNo(trx, loc, dateStr) {
  const prefix = numberPrefix(loc, dateStr);
  const row = await trx('sss.sst_credit_note_hdr')
    .whereRaw('UPPER(TRIM(loc_code::text)) = ?', [loc])
    .andWhereRaw('cn_no LIKE ?', [`${prefix}%`])
    .max({ cn_no: 'cn_no' })
    .first();
  const last = String(row?.cn_no || '');
  const seq = parseInt(last.slice(prefix.length), 10);
  const next = Number.isFinite(seq) ? seq + 1 : 1;
  if (next > 9999) throw new Error('Credit note series for this year is full');
  const cnNo = `${prefix}${String(next).padStart(4, '0')}`;
  if (cnNo.length > 12) throw new Error('Credit note number cannot exceed 12 characters');
  return cnNo;
}

async function loadInvoice(invoiceNo, locCode, invoiceDate, tenantId) {
  const no = text(invoiceNo, 30);
  if (!no) throw new Error('Bill number is required');
  const query = db('sss.sst_invoice_hdr')
    .whereRaw('UPPER(TRIM(invoice_no::text)) = UPPER(TRIM(?))', [no]);
  if (locCode) query.andWhereRaw('UPPER(TRIM(loc_code::text)) = ?', [locOf(locCode)]);
  if (invoiceDate) query.andWhereRaw('CAST(invoice_date AS DATE) = CAST(? AS DATE)', [invoiceDate]);
  applyInvoiceTenant(query, tenantId);
  const rows = await query.orderBy('invoice_date', 'desc');
  const open = rows.filter((r) => !isCancelled(r.cancel_flag));
  return { no, rows: open.length ? open : rows };
}

async function invoiceContext(header, tenantId) {
  const loc = locOf(header.loc_code);
  const companyQuery = db('sss.ssm_company').where({ record_status: 0 });
  if (tenantId) companyQuery.andWhere({ tenant_id: tenantId });
  const [location, companies, partner, collected] = await Promise.all([
    db('sss.ssm_location').whereRaw('UPPER(TRIM(loc_code::text)) = ?', [loc]).first(),
    companyQuery.orderBy('company_code', 'asc'),
    db('sss.ssm_business_partner')
      .whereRaw('TRIM(CAST(bp_grp_code AS TEXT)) = TRIM(CAST(? AS TEXT))', [header.bp_code])
      .orderBy('record_id')
      .first(),
    db('sss.sst_bill_adj_dtl')
      .whereRaw('UPPER(TRIM(invoice_no::text)) = UPPER(TRIM(?))', [String(header.invoice_no)])
      .andWhereRaw('CAST(invoice_date AS DATE) = CAST(? AS DATE)', [isoDate(header.invoice_date)])
      .andWhereRaw('UPPER(TRIM(COALESCE(invoice_loc, \'\'))) = ?', [loc])
      .sum({ adj_amt: 'adj_amt' })
      .first(),
  ]);
  const locGstin = String(header.loc_gstin || location?.gstin_no || '').trim().toUpperCase();
  const company = (companies || []).find((r) => locGstin && String(r.gstin_no || '').trim().toUpperCase() === locGstin)
    || (companies || [])[0]
    || {};
  return { location: location || {}, company, partner: partner || {}, collected: n(collected?.adj_amt) };
}

async function linesForInvoice(header, excludeCnNo) {
  const loc = locOf(header.loc_code);
  const exclude = text(excludeCnNo, 16);
  const result = await db.raw(
    `SELECT d.inv_sr_no,
            d.docket_no,
            to_char(d.docket_date::date, 'YYYY-MM-DD') AS docket_date,
            d.docket_from_town,
            d.docket_to_town,
            d.consignee,
            COALESCE(d.freight, 0) AS freight,
            COALESCE(d.taxable_amt, 0) AS orig_taxable,
            COALESCE(d.cgst, 0) AS orig_cgst,
            COALESCE(d.sgst, 0) AS orig_sgst,
            COALESCE(d.igst, 0) AS orig_igst,
            COALESCE(d.total_amt, 0) AS orig_total,
            COALESCE(c.taxable_amt, 0) AS credited_taxable,
            COALESCE(c.cgst_amt, 0) AS credited_cgst,
            COALESCE(c.sgst_amt, 0) AS credited_sgst,
            COALESCE(c.igst_amt, 0) AS credited_igst,
            COALESCE(c.total_amt, 0) AS credited_total,
            dk.docket_remark AS remarks
       FROM sss.sst_invoice_dtl d
       LEFT JOIN LATERAL (
         SELECT doc.docket_remark
           FROM sss.sst_docket doc
          WHERE UPPER(TRIM(doc.docket_no::text)) = UPPER(TRIM(d.docket_no::text))
          ORDER BY doc.docket_date DESC NULLS LAST
          LIMIT 1
       ) dk ON TRUE
       LEFT JOIN (
         SELECT dt.orig_sr_no,
                SUM(dt.taxable_amt) AS taxable_amt,
                SUM(dt.cgst_amt) AS cgst_amt,
                SUM(dt.sgst_amt) AS sgst_amt,
                SUM(dt.igst_amt) AS igst_amt,
                SUM(dt.total_amt) AS total_amt
           FROM sss.sst_credit_note_dtl dt
           JOIN sss.sst_credit_note_hdr h
             ON h.cn_no = dt.cn_no
            AND UPPER(TRIM(h.loc_code::text)) = UPPER(TRIM(dt.loc_code::text))
            AND h.cn_date = dt.cn_date
          WHERE UPPER(TRIM(h.orig_invoice_no::text)) = UPPER(TRIM(?))
            AND h.orig_invoice_date::date = CAST(? AS DATE)
            AND UPPER(TRIM(h.orig_invoice_loc::text)) = ?
            AND COALESCE(UPPER(TRIM(h.cancel_flag::text)), '') NOT IN ('Y', 'C', '1', 'TRUE')
            AND (? = '' OR UPPER(TRIM(h.cn_no::text)) <> UPPER(TRIM(?)))
          GROUP BY dt.orig_sr_no
       ) c ON c.orig_sr_no = d.inv_sr_no
      WHERE UPPER(TRIM(d.invoice_no::text)) = UPPER(TRIM(?))
        AND d.invoice_date::date = CAST(? AS DATE)
        AND UPPER(TRIM(d.invoice_loc::text)) = ?
      ORDER BY d.inv_sr_no`,
    [String(header.invoice_no), isoDate(header.invoice_date), loc, exclude, exclude, String(header.invoice_no), isoDate(header.invoice_date), loc]
  );
  return (result.rows || []).map((r) => {
    const remainTaxable = round2(n(r.orig_taxable) - n(r.credited_taxable));
    const remainTotal = round2(n(r.orig_total) - n(r.credited_total));
    return {
      id: String(r.inv_sr_no),
      inv_sr_no: r.inv_sr_no,
      docket_no: r.docket_no,
      docket_date: r.docket_date,
      route: [r.docket_from_town, r.docket_to_town].filter(Boolean).join(' → '),
      consignee: r.consignee || '',
      freight: money(r.freight),
      orig_taxable: money(r.orig_taxable),
      orig_cgst: money(r.orig_cgst),
      orig_sgst: money(r.orig_sgst),
      orig_igst: money(r.orig_igst),
      orig_total: money(r.orig_total),
      credited_taxable: money(r.credited_taxable),
      credited_cgst: money(r.credited_cgst),
      credited_sgst: money(r.credited_sgst),
      credited_igst: money(r.credited_igst),
      credited_total: money(r.credited_total),
      balance_taxable: money(Math.max(0, remainTaxable)),
      balance_total: money(Math.max(0, remainTotal)),
      remarks: String(r.remarks || '').trim(),
    };
  });
}

function packSource(header, lines, ctx, prior) {
  const loc = ctx.location || {};
  const partner = ctx.partner || {};
  const company = ctx.company || {};
  const invoiceDate = isoDate(header.invoice_date);
  const credited = lines.reduce((s, r) => s + n(r.credited_total), 0);
  const bill = n(header.total_inv_amt);
  const posGstin = lines.some((r) => n(r.orig_igst) > 0.009)
    ? (header.bp_gstin || partner.bp_gstin)
    : (header.loc_gstin || loc.gstin_no);
  const address = [partner.bp_addres, partner.bp_city, partner.bp_state, partner.bp_pincode].filter(Boolean).join(', ');
  const branchAddress = [loc.loc_address, loc.loc_town, loc.loc_state, loc.loc_postal_code].filter(Boolean).join(', ');
  return {
    invoice: {
      invoice_no: String(header.invoice_no),
      invoice_date: invoiceDate,
      loc_code: locOf(header.loc_code),
      loc_name: loc.loc_name || '',
      invoice_type: header.invoice_type,
      bp_code: header.bp_code,
      bp_name: header.bp_name || partner.bp_name || '',
      bp_gstin: header.bp_gstin || partner.bp_gstin || '',
      bp_address: address,
      loc_gstin: header.loc_gstin || loc.gstin_no || '',
      sac_code: header.sac_code || '',
      total_inv_amt: money(bill),
      collected_amt: money(ctx.collected),
      credited_amt: money(credited),
      outstanding_amt: money(bill - ctx.collected - credited),
      place_of_supply: placeOfSupply(posGstin),
      cancelled: isCancelled(header.cancel_flag),
    },
    supplier: {
      company_name: company.company_name || 'CARGOYAAN XPRESS PRIVATE LTD',
      gstin: company.gstin_no || header.loc_gstin || loc.gstin_no || '',
      address: company.regoff_address || '',
      branch_name: loc.loc_name || locOf(header.loc_code),
      branch_address: branchAddress,
      branch_gstin: header.loc_gstin || loc.gstin_no || '',
    },
    lines,
    prior: prior || [],
    reasons: Object.entries(REASONS).map(([code, label]) => ({ code, label })),
  };
}

async function priorNotes(header) {
  const rows = await db('sss.sst_credit_note_hdr')
    .whereRaw('UPPER(TRIM(orig_invoice_no::text)) = UPPER(TRIM(?))', [String(header.invoice_no)])
    .andWhereRaw('orig_invoice_date::date = CAST(? AS DATE)', [isoDate(header.invoice_date)])
    .andWhereRaw('UPPER(TRIM(orig_invoice_loc::text)) = ?', [locOf(header.loc_code)])
    .orderBy('cn_date', 'desc')
    .orderBy('cn_no', 'desc');
  return rows.map((r) => ({
    cn_no: r.cn_no,
    cn_date: isoDate(r.cn_date),
    loc_code: r.loc_code,
    total_amt: money(r.total_amt),
    cancel_flag: r.cancel_flag || '',
    reason: REASONS[r.reason_code] || r.reason_code,
  }));
}

async function getSource({ invoice_no, loc_code, invoice_date, tenant_id, exclude_cn }) {
  const { no, rows } = await loadInvoice(invoice_no, loc_code, invoice_date, tenant_id);
  if (!rows.length) throw new Error(`Bill ${no} was not found`);
  if (!invoice_date && rows.length > 1 && !loc_code) {
    return {
      choose: rows.map((r) => ({
        invoice_no: String(r.invoice_no),
        invoice_date: isoDate(r.invoice_date),
        loc_code: locOf(r.loc_code),
        bp_name: r.bp_name,
        total_inv_amt: money(r.total_inv_amt),
      })),
    };
  }
  const header = rows[0];
  const [lines, ctx, prior] = await Promise.all([
    linesForInvoice(header, exclude_cn),
    invoiceContext(header, tenant_id),
    priorNotes(header),
  ]);
  return packSource(header, lines, ctx, prior);
}

async function listNotes({ loc_code, tenant_id, report }) {
  const query = db('sss.sst_credit_note_hdr').orderBy('cn_date', 'desc').orderBy('cn_no', 'desc');
  if (!report) query.limit(30);
  if (loc_code) query.whereRaw('UPPER(TRIM(loc_code::text)) = ?', [locOf(loc_code)]);
  applyTenant(query, 'tenant_id', tenant_id);
  const rows = await query;
  const docketMap = new Map();
  if (report && rows.length) {
    const lines = await db('sss.sst_credit_note_dtl')
      .select('cn_no', 'loc_code', 'docket_no')
      .whereIn('cn_no', rows.map((r) => r.cn_no))
      .orderBy('sr_no');
    lines.forEach((line) => {
      const key = `${locOf(line.loc_code)}|${String(line.cn_no || '').trim().toUpperCase()}`;
      const list = docketMap.get(key) || [];
      if (line.docket_no) list.push(line.docket_no);
      docketMap.set(key, list);
    });
  }
  return rows.map((r) => {
    const base = {
      cn_no: r.cn_no,
      cn_date: isoDate(r.cn_date),
      loc_code: r.loc_code,
      orig_invoice_no: r.orig_invoice_no,
      orig_invoice_date: isoDate(r.orig_invoice_date),
      bp_name: r.bp_name,
      total_amt: money(r.total_amt),
      cancel_flag: r.cancel_flag || '',
      reason: REASONS[r.reason_code] || r.reason_code,
    };
    if (!report) return base;
    const dockets = docketMap.get(`${locOf(r.loc_code)}|${String(r.cn_no || '').trim().toUpperCase()}`) || [];
    return {
      ...base,
      bp_code: r.bp_code,
      sac_code: r.sac_code || '',
      taxable_amt: money(r.taxable_amt),
      cgst_amt: money(r.cgst_amt),
      sgst_amt: money(r.sgst_amt),
      igst_amt: money(r.igst_amt),
      docket_nos: dockets.join(', '),
      docket_count: dockets.length,
    };
  });
}

async function getOne(cnNo, locCode, tenantId) {
  const query = db('sss.sst_credit_note_hdr')
    .whereRaw('UPPER(TRIM(cn_no::text)) = UPPER(TRIM(?))', [text(cnNo, 16)]);
  if (locCode) query.andWhereRaw('UPPER(TRIM(loc_code::text)) = ?', [locOf(locCode)]);
  applyTenant(query, 'tenant_id', tenantId);
  const header = await query.orderBy('cn_date', 'desc').first();
  if (!header) return null;
  const details = await db('sss.sst_credit_note_dtl')
    .where({ cn_no: header.cn_no })
    .andWhereRaw('UPPER(TRIM(loc_code::text)) = ?', [locOf(header.loc_code)])
    .andWhereRaw('cn_date = CAST(? AS DATE)', [isoDate(header.cn_date)])
    .orderBy('sr_no');
  const facts = await docketPrintFacts(header, details);
  return {
    header: {
      ...header,
      cn_date: isoDate(header.cn_date),
      orig_invoice_date: isoDate(header.orig_invoice_date),
      reason_label: REASONS[header.reason_code] || header.reason_code,
      taxable_amt: money(header.taxable_amt),
      cgst_amt: money(header.cgst_amt),
      sgst_amt: money(header.sgst_amt),
      igst_amt: money(header.igst_amt),
      total_amt: money(header.total_amt),
    },
    details: details.map((d) => {
      const fact = facts.get(String(d.docket_no || '').trim().toUpperCase()) || {};
      const billed = fact.billed != null ? fact.billed : n(d.orig_total);
      const billedGst = fact.gst != null ? fact.gst : round2(n(d.orig_total) - n(d.orig_taxable));
      return {
        ...d,
        docket_date: isoDate(d.docket_date),
        taxable_amt: money(d.taxable_amt),
        cgst_amt: money(d.cgst_amt),
        sgst_amt: money(d.sgst_amt),
        igst_amt: money(d.igst_amt),
        total_amt: money(d.total_amt),
        freight: money(fact.freight != null ? fact.freight : n(d.orig_taxable)),
        billed_gst: money(billedGst),
        billed_amt: money(billed),
        inv_nos: fact.inv_nos || '',
        inv_dates: fact.inv_dates || '',
        inv_value: fact.inv_value != null ? money(fact.inv_value) : '',
        invoices: (fact.invoices || []).map((inv) => ({
          inv_no: inv.inv_no,
          inv_date: inv.inv_date,
          inv_value: inv.inv_value != null && inv.inv_value !== '' ? money(inv.inv_value) : '',
        })),
      };
    }),
  };
}

async function docketPrintFacts(header, details) {
  const nos = [...new Set(details.map((d) => String(d.docket_no || '').trim().toUpperCase()).filter(Boolean))];
  const map = new Map();
  if (!nos.length) return map;
  const bill = await db.raw(
    `SELECT UPPER(TRIM(docket_no::text)) AS docket_no,
            COALESCE(taxable_amt, 0) AS freight,
            COALESCE(cgst, 0) + COALESCE(sgst, 0) + COALESCE(igst, 0) AS gst,
            COALESCE(total_amt, 0) AS billed
       FROM sss.sst_invoice_dtl
      WHERE UPPER(TRIM(invoice_no::text)) = UPPER(TRIM(?))
        AND invoice_date::date = CAST(? AS DATE)
        AND UPPER(TRIM(invoice_loc::text)) = ?
        AND UPPER(TRIM(docket_no::text)) = ANY(?)`,
    [String(header.orig_invoice_no), isoDate(header.orig_invoice_date), locOf(header.orig_invoice_loc || header.loc_code), nos]
  );
  (bill.rows || []).forEach((r) => {
    map.set(r.docket_no, { freight: n(r.freight), gst: n(r.gst), billed: n(r.billed), inv_nos: '', inv_dates: '', inv_value: null, invoices: [] });
  });
  const inv = await db.raw(
    `SELECT UPPER(TRIM(docket_no::text)) AS docket_no,
            inv_no,
            to_char(inv_date::date, 'YYYY-MM-DD') AS inv_date,
            inv_value,
            sr_no
       FROM sss.sst_docket_inv
      WHERE UPPER(TRIM(docket_no::text)) = ANY(?)
      ORDER BY sr_no`,
    [nos]
  );
  (inv.rows || []).forEach((r) => {
    const row = map.get(r.docket_no) || { freight: null, gst: null, billed: null, inv_nos: '', inv_dates: '', inv_value: null, invoices: [] };
    const no = String(r.inv_no || '').trim();
    const date = String(r.inv_date || '').trim();
    if (no) row.inv_nos = row.inv_nos ? `${row.inv_nos}, ${no}` : no;
    if (date) row.inv_dates = row.inv_dates ? `${row.inv_dates}, ${date}` : date;
    if (r.inv_value != null && r.inv_value !== '') row.inv_value = round2((row.inv_value || 0) + n(r.inv_value));
    row.invoices.push({
      inv_no: no,
      inv_date: date,
      inv_value: r.inv_value != null && r.inv_value !== '' ? n(r.inv_value) : '',
    });
    map.set(r.docket_no, row);
  });
  return map;
}

async function saveNote(payload = {}, tenantId, userId) {
  const header = payload.header || {};
  const loc = locOf(header.loc_code);
  const cnDate = text(header.cn_date, 10);
  const reason = text(header.reason_code, 2);
  const invoiceNo = text(header.invoice_no, 30);
  const invoiceDate = text(header.invoice_date, 10);
  if (!loc) throw new Error('Branch is required');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cnDate)) throw new Error('Credit note date is required');
  if (!REASONS[reason]) throw new Error('Select a reason under section 34');
  if (reason === '06' && !text(header.narration, 500)) throw new Error('Narration is required when the reason is Others');
  if (cnDate > new Date().toISOString().slice(0, 10)) throw new Error('Credit note date cannot be in the future');

  const { rows } = await loadInvoice(invoiceNo, loc, invoiceDate, tenantId);
  const invoice = rows[0];
  if (!invoice) throw new Error(`Bill ${invoiceNo} was not found`);
  if (isCancelled(invoice.cancel_flag)) throw new Error(`Bill ${invoiceNo} is cancelled`);
  const invoiceIso = isoDate(invoice.invoice_date);
  if (cnDate < invoiceIso) throw new Error('Credit note date cannot be before the tax invoice date');

  const sourceLines = await linesForInvoice(invoice);
  const bySr = new Map(sourceLines.map((r) => [String(r.inv_sr_no), r]));
  const requested = (Array.isArray(payload.lines) ? payload.lines : [])
    .map((r) => ({
      sr: String(r.inv_sr_no || r.id || ''),
      deduction: n(r.credit_amount ?? r.deduction),
      remarks: text(r.remarks, 500),
    }))
    .filter((r) => r.deduction > 0.009);
  if (!requested.length) {
    throw new Error('Enter the deduction on at least one docket');
  }
  const ceiling = taxableLeft(sourceLines);
  const asked = round2(requested.reduce((s, r) => s + r.deduction, 0));
  if (asked - ceiling > 0.009) {
    throw new Error(`Deduction cannot exceed the bill taxable amount ${money(ceiling)}`);
  }

  const prepared = [];
  const seen = new Set();
  for (const row of requested) {
    if (seen.has(row.sr)) throw new Error('A docket line is repeated on this credit note');
    seen.add(row.sr);
    const src = bySr.get(row.sr);
    if (!src) throw new Error('A selected line is not on this bill');
    const tax = splitDeduction(src, row.deduction);
    if (!tax) throw new Error(`Enter an amount for ${src.docket_no || 'the selected docket'}`);
    prepared.push({ src, tax, remarks: row.remarks });
  }

  const totals = prepared.reduce((s, r) => ({
    taxable: round2(s.taxable + r.tax.taxable),
    cgst: round2(s.cgst + r.tax.cgst),
    sgst: round2(s.sgst + r.tax.sgst),
    igst: round2(s.igst + r.tax.igst),
    total: round2(s.total + r.tax.total),
  }), { taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 });

  const ctx = await invoiceContext(invoice, tenantId);
  const who = text(userId || header.created_by, 30) || 'USER';
  const trx = await db.transaction();
  try {
    await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?)::bigint)', [`credit-note:${loc}:${fySuffix(cnDate)}`]);
    const cnNo = await nextCnNo(trx, loc, cnDate);
    const pos = placeOfSupply(
      prepared.some((r) => n(r.src.orig_igst) > 0.009)
        ? (invoice.bp_gstin || ctx.partner.bp_gstin)
        : (invoice.loc_gstin || ctx.location.gstin_no)
    );
    const partner = ctx.partner || {};
    const [saved] = await trx('sss.sst_credit_note_hdr').insert({
      tenant_id: tenantId || null,
      company_code: tenantId != null ? String(tenantId) : null,
      division_code: text(header.division_code, 20) || null,
      loc_code: loc,
      cn_no: cnNo,
      cn_date: cnDate,
      reason_code: reason,
      narration: text(header.narration, 500) || `Credit note against tax invoice ${invoiceNo} dated ${invoiceIso} under section 34 of the CGST Act`,
      orig_invoice_no: String(invoice.invoice_no),
      orig_invoice_date: invoiceIso,
      orig_invoice_loc: loc,
      bp_code: invoice.bp_code,
      bp_name: invoice.bp_name || partner.bp_name || null,
      bp_gstin: invoice.bp_gstin || partner.bp_gstin || null,
      bp_address: text([partner.bp_addres, partner.bp_city, partner.bp_state, partner.bp_pincode].filter(Boolean).join(', '), 500) || null,
      loc_gstin: invoice.loc_gstin || ctx.location.gstin_no || null,
      sac_code: invoice.sac_code || null,
      place_of_supply: pos || null,
      taxable_amt: totals.taxable,
      cgst_amt: totals.cgst,
      sgst_amt: totals.sgst,
      igst_amt: totals.igst,
      total_amt: totals.total,
      created_by: who,
      created_on: trx.fn.now(),
    }).returning('*');

    await trx('sss.sst_credit_note_dtl').insert(prepared.map((r, i) => ({
      loc_code: loc,
      cn_no: cnNo,
      cn_date: cnDate,
      sr_no: i + 1,
      orig_sr_no: r.src.inv_sr_no,
      docket_no: r.src.docket_no,
      docket_date: r.src.docket_date || null,
      description: text([r.src.docket_no, r.src.route, r.src.consignee].filter(Boolean).join(' | '), 200),
      orig_taxable: n(r.src.orig_taxable),
      orig_total: n(r.src.orig_total),
      taxable_amt: r.tax.taxable,
      cgst_amt: r.tax.cgst,
      sgst_amt: r.tax.sgst,
      igst_amt: r.tax.igst,
      total_amt: r.tax.total,
      remarks: r.remarks || null,
    })));
    await trx.commit();
    const note = await getOne(saved.cn_no, loc, tenantId);
    const creditedBefore = sourceLines.reduce((s, r) => s + n(r.credited_total), 0);
    const outstandingAfter = round2(n(invoice.total_inv_amt) - ctx.collected - creditedBefore - totals.total);
    return { ...note, outstanding_after: money(outstandingAfter), collected_amt: money(ctx.collected) };
  } catch (err) {
    await trx.rollback();
    throw err;
  }
}

async function updateNote(cnNo, payload = {}, tenantId, userId) {
  const existing = await getOne(cnNo, payload.header?.loc_code, tenantId);
  if (!existing) return null;
  if (isCancelled(existing.header.cancel_flag)) throw new Error('A cancelled credit note cannot be edited');
  const header = payload.header || {};
  const loc = locOf(existing.header.loc_code);
  const cnDate = text(header.cn_date, 10) || isoDate(existing.header.cn_date);
  const reason = text(header.reason_code, 2) || existing.header.reason_code;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cnDate)) throw new Error('Credit note date is required');
  if (!REASONS[reason]) throw new Error('Select a reason under section 34');
  if (reason === '06' && !text(header.narration, 500)) throw new Error('Narration is required when the reason is Others');
  if (cnDate > new Date().toISOString().slice(0, 10)) throw new Error('Credit note date cannot be in the future');

  const invoiceNo = String(existing.header.orig_invoice_no);
  const invoiceDate = isoDate(existing.header.orig_invoice_date);
  const { rows } = await loadInvoice(invoiceNo, loc, invoiceDate, tenantId);
  const invoice = rows[0];
  if (!invoice) throw new Error(`Bill ${invoiceNo} was not found`);
  if (isCancelled(invoice.cancel_flag)) throw new Error(`Bill ${invoiceNo} is cancelled`);
  const invoiceIso = isoDate(invoice.invoice_date);
  if (cnDate < invoiceIso) throw new Error('Credit note date cannot be before the tax invoice date');

  const sourceLines = await linesForInvoice(invoice, existing.header.cn_no);
  const bySr = new Map(sourceLines.map((r) => [String(r.inv_sr_no), r]));
  const requested = (Array.isArray(payload.lines) ? payload.lines : [])
    .map((r) => ({
      sr: String(r.inv_sr_no || r.id || ''),
      deduction: n(r.credit_amount ?? r.deduction),
      remarks: text(r.remarks, 500),
    }))
    .filter((r) => r.deduction > 0.009);
  if (!requested.length) throw new Error('Enter the deduction on at least one docket');
  const ceiling = taxableLeft(sourceLines);
  const asked = round2(requested.reduce((s, r) => s + r.deduction, 0));
  if (asked - ceiling > 0.009) {
    throw new Error(`Deduction cannot exceed the bill taxable amount ${money(ceiling)}`);
  }

  const prepared = [];
  const seen = new Set();
  for (const row of requested) {
    if (seen.has(row.sr)) throw new Error('A docket line is repeated on this credit note');
    seen.add(row.sr);
    const src = bySr.get(row.sr);
    if (!src) throw new Error('A selected line is not on this bill');
    const tax = splitDeduction(src, row.deduction);
    if (!tax) throw new Error(`Enter an amount for ${src.docket_no || 'the selected docket'}`);
    prepared.push({ src, tax, remarks: row.remarks });
  }
  const totals = prepared.reduce((s, r) => ({
    taxable: round2(s.taxable + r.tax.taxable),
    cgst: round2(s.cgst + r.tax.cgst),
    sgst: round2(s.sgst + r.tax.sgst),
    igst: round2(s.igst + r.tax.igst),
    total: round2(s.total + r.tax.total),
  }), { taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 });

  const who = text(userId || header.modified_by, 30) || 'USER';
  const noteNo = existing.header.cn_no;
  const trx = await db.transaction();
  try {
    await trx('sss.sst_credit_note_hdr')
      .where({ record_id: existing.header.record_id })
      .update({
        cn_date: cnDate,
        reason_code: reason,
        narration: text(header.narration, 500) || existing.header.narration,
        taxable_amt: totals.taxable,
        cgst_amt: totals.cgst,
        sgst_amt: totals.sgst,
        igst_amt: totals.igst,
        total_amt: totals.total,
        modified_by: who,
        modified_on: trx.fn.now(),
      });
    await trx('sss.sst_credit_note_dtl')
      .where({ cn_no: noteNo })
      .andWhereRaw('UPPER(TRIM(loc_code::text)) = ?', [loc])
      .del();
    await trx('sss.sst_credit_note_dtl').insert(prepared.map((r, i) => ({
      loc_code: loc,
      cn_no: noteNo,
      cn_date: cnDate,
      sr_no: i + 1,
      orig_sr_no: r.src.inv_sr_no,
      docket_no: r.src.docket_no,
      docket_date: r.src.docket_date || null,
      description: text([r.src.docket_no, r.src.route, r.src.consignee].filter(Boolean).join(' | '), 200),
      orig_taxable: n(r.src.orig_taxable),
      orig_total: n(r.src.orig_total),
      taxable_amt: r.tax.taxable,
      cgst_amt: r.tax.cgst,
      sgst_amt: r.tax.sgst,
      igst_amt: r.tax.igst,
      total_amt: r.tax.total,
      remarks: r.remarks || null,
    })));
    await trx.commit();
    return getOne(noteNo, loc, tenantId);
  } catch (err) {
    await trx.rollback();
    throw err;
  }
}

async function cancelNote(cnNo, locCode, tenantId, userId) {
  const note = await getOne(cnNo, locCode, tenantId);
  if (!note) return null;
  if (isCancelled(note.header.cancel_flag)) throw new Error('This credit note is already cancelled');
  if (tenantId != null && tenantId !== '' && !rowOwned(note.header.tenant_id, tenantId) && String(note.header.company_code ?? '') !== String(tenantId)) {
    return null;
  }
  await db('sss.sst_credit_note_hdr')
    .where({ record_id: note.header.record_id })
    .update({
      cancel_flag: 'Y',
      modified_by: text(userId, 30) || 'USER',
      modified_on: db.fn.now(),
    });
  return getOne(note.header.cn_no, note.header.loc_code, tenantId);
}

module.exports = {
  REASONS,
  getSource,
  listNotes,
  getOne,
  saveNote,
  updateNote,
  cancelNote,
};
