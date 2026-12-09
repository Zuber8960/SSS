const db = require('../../config/db');
const { applyTenant, rowOwned } = require('../../utils/tenantScope');

const n = (v) => {
  const x = parseFloat(v);
  return Number.isFinite(x) ? x : 0;
};

const toDate = (v) => {
  if (!v) return null;
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    const y = v.getFullYear();
    const m = String(v.getMonth() + 1).padStart(2, '0');
    const d = String(v.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(v).trim();
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return iso ? iso[1] : null;
};

const locOf = (v) => String(v || '').split(' - ')[0].trim();

const locPrefix = (loc) => String(loc || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

function formatMrNo(loc, seq) {
  const n = parseInt(seq, 10);
  const num = Number.isFinite(n) && n > 0 ? n : 1;
  return `${locPrefix(loc)}MR${String(num).padStart(6, '0')}`;
}

function normalizeMrNo(mrNo, loc) {
  const raw = String(mrNo ?? '').trim().toUpperCase();
  if (!raw || raw === 'AUTO') return null;
  const locP = locPrefix(loc);
  const prefixed = raw.match(/^([A-Z0-9]+)MR(\d+)$/);
  if (prefixed) {
    return `${prefixed[1]}MR${String(parseInt(prefixed[2], 10)).padStart(6, '0')}`;
  }
  const digits = raw.replace(/\D/g, '');
  if (digits && locP) return formatMrNo(locP, parseInt(digits, 10));
  return raw;
}

async function getNextMrNo(loc_code, trx = db) {
  const loc = locOf(loc_code);
  if (!loc) throw new Error('Billing branch is required to generate receipt number');
  const result = await trx.raw(
    `SELECT COALESCE(MAX(
       NULLIF(RIGHT(REGEXP_REPLACE(TRIM(mr_no::text), '[^0-9]', '', 'g'), 6), '')::INTEGER
     ), 0) + 1 AS next_no
     FROM sss.sst_mr_hdr
     WHERE UPPER(TRIM(loc_code::text)) = UPPER(TRIM(?))`,
    [loc]
  );
  return formatMrNo(loc, result.rows?.[0]?.next_no || 1);
}

const BILL_LOC = 'GGRN';
const DEFAULT_SAC = '996511';
const CHARGE_COL = {
  DK01: 'freight',
  DK02: 'fuel_surcharge',
  DK03: 'fov',
  DK04: 'factory_charge',
  DK05: 'door_collection',
  DK06: 'handling',
  DK07: 'oda_charge',
  DK08: 'door_delivery',
  DK09: 'stationery',
};

const round2 = (v) => Math.round(n(v) * 100) / 100;

const gstState = (gstin) => {
  const code = String(gstin || '').replace(/\s/g, '').toUpperCase().slice(0, 2);
  return /^[0-9]{2}$/.test(code) ? code : '';
};

const splitGst = (taxable, branchGstin, customerGstin) => {
  const base = round2(taxable);
  const gst = round2(base * 0.18);
  const branch = gstState(branchGstin);
  const customer = gstState(customerGstin);
  const inter = Boolean(branch && customer && branch !== customer);
  const cgst = inter ? 0 : round2(gst / 2);
  const sgst = inter ? 0 : round2(gst - cgst);
  const igst = inter ? gst : 0;
  return { taxable_amt: base, cgst, sgst, igst, total_amt: round2(base + gst) };
};

async function nextInvoiceNo(loc, trx) {
  const result = await trx.raw(
    `SELECT COALESCE(MAX(CASE WHEN TRIM(invoice_no::text) ~ '^[0-9]+$' THEN TRIM(invoice_no::text)::integer END), 0) + 1 AS next_no
     FROM sss.sst_invoice_hdr
     WHERE UPPER(TRIM(loc_code::text)) = UPPER(TRIM(?))`,
    [loc]
  );
  return result.rows?.[0]?.next_no || 1;
}

async function nextAdjNo(loc, trx) {
  const result = await trx.raw(
    `SELECT COALESCE(MAX(
       NULLIF(RIGHT(REGEXP_REPLACE(TRIM(adj_no::text), '[^0-9]', '', 'g'), 6), '')::INTEGER
     ), 0) + 1 AS next_no
     FROM sss.sst_bill_adj_hdr
     WHERE UPPER(TRIM(loc_code::text)) = UPPER(TRIM(?))`,
    [loc]
  );
  const seq = result.rows?.[0]?.next_no || 1;
  return `${locPrefix(loc)}BA${String(seq).padStart(6, '0')}`;
}

async function buildBillLines(trx, lines) {
  const nos = [...new Set(lines.map((d) => String(d.docket_no || '').trim()).filter(Boolean))];
  if (!nos.length) return [];
  const [charges, dockets] = await Promise.all([
    trx('sss.sst_docket_charges as dc')
      .whereIn('dc.docket_no', nos)
      .andWhere('dc.record_status', 0)
      .select('dc.docket_no', 'dc.charge_code', 'dc.charge_amt'),
    trx('sss.sst_docket as d')
      .leftJoin('sss.ssm_business_partner as cnee', function () {
        this.on(trx.raw('CAST(cnee.record_id AS TEXT) = CAST(d.cnee_id AS TEXT)'));
      })
      .whereIn('d.docket_no', nos)
      .andWhere('d.record_status', 0)
      .select(
        'd.docket_no', 'd.docket_loc', 'd.docket_date', 'd.docket_to_loc',
        'd.docket_pickup_town', 'd.docket_dly_town', 'd.docket_act_wt', 'd.docket_chrg_wt',
        'd.docket_rate', 'd.docket_rate_uom', 'cnee.bp_name as cnee_name'
      ),
  ]);
  return lines.map((line) => {
    const no = String(line.docket_no || '').trim().toUpperCase();
    const locCode = String(line.docket_loc || line.loc_code || '').trim().toUpperCase();
    const docket = dockets.find((d) =>
      String(d.docket_no || '').trim().toUpperCase() === no
      && (!locCode || String(d.docket_loc || '').trim().toUpperCase() === locCode)
    ) || dockets.find((d) => String(d.docket_no || '').trim().toUpperCase() === no);
    const own = charges.filter((c) => String(c.docket_no || '').trim().toUpperCase() === no);
    const amounts = {
      freight: 0, handling: 0, fuel_surcharge: 0, factory_charge: 0, oda_charge: 0,
      fov: 0, stationery: 0, door_collection: 0, door_delivery: 0,
    };
    own.forEach((c) => {
      const key = CHARGE_COL[String(c.charge_code || '').toUpperCase().trim()];
      if (key) amounts[key] += n(c.charge_amt);
    });
    if (!own.length) amounts.freight = n(line.bill_amt);
    return { line, docket, amounts, hasCharges: own.length > 0 };
  });
}

async function getPendingCustomers({ loc_code, mr_reason, mr_date, company_code }) {
  const loc = locOf(loc_code);
  const reason = parseInt(mr_reason, 10);
  const mrDate = toDate(mr_date);
  if (!loc || company_code == null || company_code === '') return [];
  if (reason !== 1 && reason !== 2 && reason !== 3 && reason !== 4) return [];
  if ((reason === 1 || reason === 2) && !mrDate) return [];

  if (reason === 3 || reason === 4) {
    const result = await db.raw(
      `SELECT bp.record_id::text AS bp_id,
              COUNT(*)::int AS item_count,
              SUM(COALESCE(h.total_inv_amt, 0) - COALESCE(a.adj_amt, 0) - COALESCE(cn.cn_amt, 0)) AS amount
         FROM sss.sst_invoice_hdr h
         LEFT JOIN (
           SELECT UPPER(TRIM(invoice_no::text)) AS invoice_no,
                  CAST(invoice_date AS DATE) AS invoice_date,
                  UPPER(TRIM(COALESCE(invoice_loc, '')::text)) AS invoice_loc,
                  SUM(COALESCE(adj_amt, 0)) AS adj_amt
             FROM sss.sst_bill_adj_dtl
            GROUP BY 1, 2, 3
         ) a
           ON a.invoice_no = UPPER(TRIM(h.invoice_no::text))
          AND a.invoice_date = CAST(h.invoice_date AS DATE)
          AND a.invoice_loc = UPPER(TRIM(h.loc_code::text))
         LEFT JOIN (
           SELECT UPPER(TRIM(orig_invoice_no::text)) AS invoice_no,
                  CAST(orig_invoice_date AS DATE) AS invoice_date,
                  UPPER(TRIM(COALESCE(orig_invoice_loc, '')::text)) AS invoice_loc,
                  SUM(COALESCE(total_amt, 0)) AS cn_amt
             FROM sss.sst_credit_note_hdr
            WHERE COALESCE(UPPER(TRIM(cancel_flag::text)), '') NOT IN ('Y', 'C', '1', 'TRUE')
            GROUP BY 1, 2, 3
         ) cn
           ON cn.invoice_no = UPPER(TRIM(h.invoice_no::text))
          AND cn.invoice_date = CAST(h.invoice_date AS DATE)
          AND cn.invoice_loc = UPPER(TRIM(h.loc_code::text))
         JOIN LATERAL (
           SELECT p.record_id
             FROM sss.ssm_business_partner p
            WHERE COALESCE(p.bp_type::text, '') <> '2'
              AND (p.tenant_id = ? OR (? = 1 AND p.tenant_id IS NULL))
              AND (
                (NULLIF(TRIM(CAST(h.bp_code AS TEXT)), '') IS NOT NULL
                  AND TRIM(CAST(h.bp_code AS TEXT)) <> '0'
                  AND TRIM(CAST(p.bp_grp_code AS TEXT)) = TRIM(CAST(h.bp_code AS TEXT)))
                OR LOWER(TRIM(COALESCE(p.bp_name, ''))) = LOWER(TRIM(COALESCE(h.bp_name, '')))
              )
            ORDER BY CASE
              WHEN NULLIF(TRIM(CAST(h.bp_code AS TEXT)), '') IS NOT NULL
               AND TRIM(CAST(h.bp_code AS TEXT)) <> '0'
               AND TRIM(CAST(p.bp_grp_code AS TEXT)) = TRIM(CAST(h.bp_code AS TEXT)) THEN 0
              ELSE 1
            END, p.record_id
            LIMIT 1
         ) bp ON TRUE
        WHERE COALESCE(UPPER(TRIM(h.cancel_flag::text)), '') NOT IN ('Y', 'C', '1', 'TRUE')
          AND COALESCE(h.total_inv_amt, 0) - COALESCE(a.adj_amt, 0) - COALESCE(cn.cn_amt, 0) > 0.009
          AND UPPER(TRIM(h.loc_code::text)) = UPPER(TRIM(?))
          AND (
            h.tenant_id = ? OR h.company_code = ?
            OR (? = 1 AND h.tenant_id IS NULL AND h.company_code IS NULL)
          )
        GROUP BY bp.record_id`,
      [company_code, company_code, loc, company_code, company_code, company_code]
    );
    return (result.rows || []).map((r) => ({
      bp_id: String(r.bp_id),
      item_count: Number(r.item_count) || 0,
      amount: Math.round(n(r.amount) * 100) / 100,
      kind: 'bills',
    }));
  }

  const payType = reason === 1 ? 'PAID' : 'TO PAY';
  const partyCol = reason === 1 ? 'd.cnor_id' : 'd.cnee_id';
  const locClause = reason === 1
    ? 'UPPER(TRIM(d.docket_loc::text)) = UPPER(TRIM(?))'
    : 'UPPER(TRIM(COALESCE(d.docket_to_loc, \'\')::text)) = UPPER(TRIM(?))';
  const result = await db.raw(
    `SELECT bp.record_id::text AS bp_id,
            COUNT(*)::int AS item_count,
            SUM(ROUND(COALESCE(d.docket_tot_amt, 0) * 1.18, 2)) AS amount
       FROM sss.sst_docket d
       JOIN sss.ssm_business_partner bp
         ON CAST(bp.record_id AS TEXT) = CAST(${partyCol} AS TEXT)
      WHERE COALESCE(d.record_status, 0) = 0
        AND COALESCE(bp.bp_type::text, '') <> '2'
        AND UPPER(TRIM(COALESCE(d.docket_pay_type, ''))) = ?
        AND ${locClause}
        AND d.docket_date::date <= ?::date
        AND COALESCE(d.docket_tot_amt, 0) > 0.009
        AND NOT EXISTS (
          SELECT 1 FROM sss.sst_mr_dtl r
           WHERE UPPER(TRIM(COALESCE(r.docket_no, '')::text)) = UPPER(TRIM(d.docket_no::text))
             AND UPPER(TRIM(COALESCE(r.docket_loc, '')::text)) = UPPER(TRIM(d.docket_loc::text))
        )
        AND (d.tenant_id = ? OR (? = 1 AND d.tenant_id IS NULL))
        AND (bp.tenant_id = ? OR (? = 1 AND bp.tenant_id IS NULL))
      GROUP BY bp.record_id`,
    [payType, loc, mrDate, company_code, company_code, company_code, company_code]
  );
  return (result.rows || []).map((r) => ({
    bp_id: String(r.bp_id),
    item_count: Number(r.item_count) || 0,
    amount: Math.round(n(r.amount) * 100) / 100,
    kind: 'dockets',
  }));
}

async function listBanks() {
  return db('sss.ssm_bank_master')
    .select('rec_id', 'bank_name')
    .where({ is_active: true })
    .orderBy('bank_name');
}

async function getOutstandingDockets({ loc_code, bp_code, bp_name, bp_id, mr_reason, mr_date, company_code }) {
  const loc = locOf(loc_code);
  const reason = parseInt(mr_reason, 10);
  const mrDate = toDate(mr_date);
  const code = String(bp_code ?? '').trim();
  const name = String(bp_name ?? '').trim();
  const bpId = String(bp_id ?? '').trim();
  if (!loc || !mrDate || (reason !== 1 && reason !== 2)) return [];

  const payType = reason === 1 ? 'PAID' : 'TO PAY';
  const partyIdCol = reason === 1 ? 'd.cnor_id' : 'd.cnee_id';
  // Paid matches the booking (origin) branch. To Pay matches the delivery (destination) branch.
  const locClause = reason === 1
    ? 'UPPER(TRIM(d.docket_loc::text)) = UPPER(TRIM(?))'
    : 'UPPER(TRIM(COALESCE(d.docket_to_loc, \'\')::text)) = UPPER(TRIM(?))';

  const params = [payType, loc, mrDate];

  const partyParts = [];
  if (reason === 2) {
    if (code && code !== '0') {
      partyParts.push(`TRIM(CAST(bp.bp_grp_code AS TEXT)) = TRIM(?)`);
      params.push(code);
    }
    if (bpId && bpId !== '0') {
      partyParts.push(`CAST(d.cnee_id AS TEXT) = ?`);
      params.push(bpId);
    }
  } else {
    if (name) {
      partyParts.push(`LOWER(TRIM(COALESCE(bp.bp_name, ''))) = LOWER(TRIM(?))`);
      params.push(name);
    }
    if (code && code !== '0') {
      partyParts.push(`CAST(bp.bp_grp_code AS TEXT) = ?`);
      params.push(code);
    }
    if (bpId && bpId !== '0') {
      partyParts.push(`CAST(${partyIdCol} AS TEXT) = ?`);
      params.push(bpId);
    }
  }
  const partyClause = !partyParts.length
    ? ''
    : `AND (${reason === 2 && partyParts.length > 1 ? partyParts.join(' AND ') : partyParts.join(' OR ')})`;
  const tenantClause = company_code != null && company_code !== ''
    ? 'AND (d.tenant_id = ? OR (? = 1 AND d.tenant_id IS NULL))'
    : 'AND FALSE';
  if (company_code != null && company_code !== '') params.push(company_code, company_code);

  const result = await db.raw(
    `SELECT
        d.docket_no::text AS docket_no,
        to_char(d.docket_date::date, 'YYYY-MM-DD') AS docket_date,
        d.docket_loc,
        d.docket_to_loc,
        d.docket_pickup_town AS docket_from_town,
        d.docket_dly_town AS docket_to_town,
        d.docket_pay_type,
        d.cnor_id,
        COALESCE(d.docket_tot_amt, 0) AS docket_tot_amt,
        bp.record_id::text AS party_id,
        bp.bp_grp_code AS party_code,
        bp.bp_name AS party_name
      FROM sss.sst_docket d
      LEFT JOIN sss.ssm_business_partner bp
        ON CAST(bp.record_id AS TEXT) = CAST(${partyIdCol} AS TEXT)
      WHERE COALESCE(d.record_status, 0) = 0
        AND UPPER(TRIM(COALESCE(d.docket_pay_type, ''))) = ?
        AND ${locClause}
        AND d.docket_date::date <= ?::date
        AND COALESCE(d.docket_tot_amt, 0) > 0.009
        AND NOT EXISTS (
          SELECT 1 FROM sss.sst_mr_dtl r
          WHERE UPPER(TRIM(COALESCE(r.docket_no, '')::text)) = UPPER(TRIM(d.docket_no::text))
            AND UPPER(TRIM(COALESCE(r.docket_loc, '')::text)) = UPPER(TRIM(d.docket_loc::text))
        )
        ${partyClause}
        ${tenantClause}
      ORDER BY d.docket_date ASC, d.docket_no ASC`,
    params
  );

  return (result.rows || []).map((r) => {
    const bill = n(r.docket_tot_amt);
    return {
      id: `${r.docket_no}_${r.docket_date}_${r.docket_loc}`,
      docket_no: String(r.docket_no || '').trim(),
      docket_date: r.docket_date,
      loc_code: r.docket_loc,
      docket_to_loc: r.docket_to_loc,
      docket_from_town: r.docket_from_town,
      docket_to_town: r.docket_to_town,
      docket_pay_type: r.docket_pay_type,
      cnor_id: r.cnor_id,
      party_id: r.party_id,
      party_code: r.party_code,
      party_name: r.party_name,
      bill_amt: bill.toFixed(2),
      net_received: bill.toFixed(2),
      received_amt: bill.toFixed(2),
      tds_amt: '0.00',
      deduction_amt: '0.00',
    };
  });
}

async function getDetails(mrNo, mrDate, loc, trx = db) {
  const no = normalizeMrNo(mrNo, loc) || String(mrNo || '').trim();
  return trx('sss.sst_mr_dtl as r')
    .leftJoin('sss.sst_docket as d', function () {
      this.on(trx.raw("UPPER(TRIM(COALESCE(r.docket_no, '')::text)) = UPPER(TRIM(d.docket_no::text))"))
        .andOn(trx.raw("UPPER(TRIM(COALESCE(r.docket_loc, '')::text)) = UPPER(TRIM(d.docket_loc::text))"));
    })
    .leftJoin('sss.ssm_business_partner as cnor', function () {
      this.on(trx.raw('CAST(cnor.record_id AS TEXT) = CAST(d.cnor_id AS TEXT)'));
    })
    .leftJoin('sss.ssm_business_partner as cnee', function () {
      this.on(trx.raw('CAST(cnee.record_id AS TEXT) = CAST(d.cnee_id AS TEXT)'));
    })
    .select(
      'r.*',
      'd.docket_to_loc',
      'd.docket_pickup_town as docket_from_town',
      'd.docket_dly_town as docket_to_town',
      'd.docket_pay_type',
      'd.cnor_id',
      trx.raw(`CASE WHEN UPPER(TRIM(COALESCE(d.docket_pay_type, ''))) = 'TO PAY' THEN cnee.record_id::text ELSE cnor.record_id::text END AS party_id`),
      trx.raw(`CASE WHEN UPPER(TRIM(COALESCE(d.docket_pay_type, ''))) = 'TO PAY' THEN cnee.bp_name ELSE cnor.bp_name END AS party_name`),
      trx.raw(`CASE WHEN UPPER(TRIM(COALESCE(d.docket_pay_type, ''))) = 'TO PAY' THEN cnee.bp_grp_code::text ELSE cnor.bp_grp_code::text END AS party_code`)
    )
    .whereRaw('UPPER(TRIM(r.loc_code::text)) = UPPER(TRIM(?))', [loc])
    .andWhereRaw('UPPER(TRIM(r.mr_no::text)) = UPPER(TRIM(?))', [no])
    .andWhereRaw('CAST(r.mr_date AS DATE) = CAST(? AS DATE)', [toDate(mrDate) || mrDate])
    .orderBy('r.sr_no');
}

async function clearedBillsForReceipt(mr) {
  const result = await db.raw(
    `SELECT
        d.invoice_no::text AS invoice_no,
        to_char(d.invoice_date::date, 'YYYY-MM-DD') AS invoice_date,
        d.invoice_loc AS loc_code,
        COALESCE(h.total_inv_amt, d.bill_amt, 0) AS bill_amt,
        COALESCE(tax.taxable_amt, 0) AS taxable_amt,
        COALESCE(tax.igst_amt, 0) AS igst_amt,
        COALESCE(tax.cgst_amt, 0) AS cgst_amt,
        COALESCE(tax.sgst_amt, 0) AS sgst_amt,
        COALESCE(m.tds_amt, 0) AS tds_amt,
        COALESCE(m.deduction_amt, 0) AS deduction_amt,
        COALESCE(d.adj_amt, 0) AS adj_amt,
        COALESCE(h.total_inv_amt, 0) - COALESCE(alladj.adj_amt, 0) - COALESCE(cn.cn_amt, 0) + COALESCE(d.adj_amt, 0) AS balance_amt
      FROM sss.sst_bill_adj_dtl d
      LEFT JOIN sss.sst_invoice_hdr h
        ON UPPER(TRIM(h.invoice_no::text)) = UPPER(TRIM(d.invoice_no::text))
       AND CAST(h.invoice_date AS DATE) = CAST(d.invoice_date AS DATE)
       AND UPPER(TRIM(h.loc_code::text)) = UPPER(TRIM(COALESCE(d.invoice_loc, '')::text))
      LEFT JOIN (
        SELECT
          UPPER(TRIM(invoice_no::text)) AS invoice_no,
          CAST(invoice_date AS DATE) AS invoice_date,
          UPPER(TRIM(COALESCE(invoice_loc, '')::text)) AS invoice_loc,
          SUM(COALESCE(adj_amt, 0)) AS adj_amt
        FROM sss.sst_bill_adj_dtl
        GROUP BY 1, 2, 3
      ) alladj
        ON alladj.invoice_no = UPPER(TRIM(d.invoice_no::text))
       AND alladj.invoice_date = CAST(d.invoice_date AS DATE)
        AND alladj.invoice_loc = UPPER(TRIM(COALESCE(d.invoice_loc, '')::text))
      LEFT JOIN (
        SELECT UPPER(TRIM(orig_invoice_no::text)) AS invoice_no,
               CAST(orig_invoice_date AS DATE) AS invoice_date,
               UPPER(TRIM(COALESCE(orig_invoice_loc, '')::text)) AS invoice_loc,
               SUM(COALESCE(total_amt, 0)) AS cn_amt
          FROM sss.sst_credit_note_hdr
         WHERE COALESCE(UPPER(TRIM(cancel_flag::text)), '') NOT IN ('Y', 'C', '1', 'TRUE')
         GROUP BY 1, 2, 3
      ) cn
        ON cn.invoice_no = UPPER(TRIM(d.invoice_no::text))
       AND cn.invoice_date = CAST(d.invoice_date AS DATE)
       AND cn.invoice_loc = UPPER(TRIM(COALESCE(d.invoice_loc, '')::text))
      LEFT JOIN (
        SELECT
          UPPER(TRIM(invoice_no::text)) AS invoice_no,
          CAST(invoice_date AS DATE) AS invoice_date,
          UPPER(TRIM(COALESCE(invoice_loc, '')::text)) AS invoice_loc,
          SUM(COALESCE(taxable_amt, 0)) AS taxable_amt,
          SUM(COALESCE(igst, 0)) AS igst_amt,
          SUM(COALESCE(cgst, 0)) AS cgst_amt,
          SUM(COALESCE(sgst, 0)) AS sgst_amt
        FROM sss.sst_invoice_dtl
        GROUP BY 1, 2, 3
      ) tax
        ON tax.invoice_no = UPPER(TRIM(d.invoice_no::text))
       AND tax.invoice_date = CAST(d.invoice_date AS DATE)
       AND tax.invoice_loc = UPPER(TRIM(COALESCE(d.invoice_loc, '')::text))
      LEFT JOIN sss.sst_mr_dtl m
        ON UPPER(TRIM(m.mr_no::text)) = UPPER(TRIM(d.mr_no::text))
       AND CAST(m.mr_date AS DATE) = CAST(d.mr_date AS DATE)
       AND UPPER(TRIM(m.loc_code::text)) = UPPER(TRIM(COALESCE(d.mr_loc, '')::text))
       AND UPPER(TRIM(m.invoice_no::text)) = UPPER(TRIM(d.invoice_no::text))
       AND CAST(m.invoice_date AS DATE) = CAST(d.invoice_date AS DATE)
       AND UPPER(TRIM(COALESCE(m.invoice_loc, '')::text)) = UPPER(TRIM(COALESCE(d.invoice_loc, '')::text))
      WHERE UPPER(TRIM(d.mr_no::text)) = UPPER(TRIM(?))
        AND CAST(d.mr_date AS DATE) = CAST(? AS DATE)
        AND UPPER(TRIM(COALESCE(d.mr_loc, '')::text)) = UPPER(TRIM(?))
      ORDER BY d.sr_no`,
    [mr.mr_no, mr.mr_date, mr.loc_code]
  );
  return (result.rows || []).map((r) => ({
    invoice_no: r.invoice_no,
    invoice_date: r.invoice_date,
    loc_code: r.loc_code,
    taxable_amt: round2(r.taxable_amt),
    igst_amt: round2(r.igst_amt),
    cgst_amt: round2(r.cgst_amt),
    sgst_amt: round2(r.sgst_amt),
    tds_amt: round2(r.tds_amt),
    deduction_amt: round2(r.deduction_amt),
    bill_amt: round2(r.bill_amt),
    adj_amt: round2(r.adj_amt),
    balance_amt: round2(r.balance_amt),
  }));
}

async function getByNumber(mrNo, loc_code, tenantId) {
  const loc = locOf(loc_code);
  const no = normalizeMrNo(mrNo, loc);
  if (!no || !loc) return null;
  const headerQuery = db('sss.sst_mr_hdr')
    .whereRaw('UPPER(TRIM(mr_no::text)) = UPPER(TRIM(?))', [no])
    .andWhereRaw('UPPER(TRIM(loc_code::text)) = UPPER(TRIM(?))', [loc])
    .orderBy('mr_date', 'desc');
  applyTenant(headerQuery, 'tenant_id', tenantId);
  const header = await headerQuery.first();
  if (!header) return null;
  const details = await getDetails(header.mr_no, header.mr_date, header.loc_code);
  const cleared_bills = Number(header.mr_reason) === 3
    ? await clearedBillsForReceipt(header)
    : [];
  return { ...header, details, cleared_bills };
}

async function removeMrAdjustments(trx, mr) {
  const links = await trx('sss.sst_bill_adj_dtl')
    .whereRaw('UPPER(TRIM(mr_no::text)) = UPPER(TRIM(?))', [mr.mr_no])
    .andWhereRaw('CAST(mr_date AS DATE) = CAST(? AS DATE)', [mr.mr_date])
    .andWhereRaw('UPPER(TRIM(COALESCE(mr_loc, \'\'))) = UPPER(TRIM(?))', [mr.loc_code]);
  for (const link of links) {
    await trx('sss.sst_bill_adj_dtl').where({ record_id: link.record_id }).del();
    const left = await trx('sss.sst_bill_adj_dtl')
      .whereRaw('UPPER(TRIM(adj_no::text)) = UPPER(TRIM(?))', [link.adj_no])
      .andWhereRaw('CAST(adj_date AS DATE) = CAST(? AS DATE)', [link.adj_date])
      .andWhereRaw('UPPER(TRIM(loc_code::text)) = UPPER(TRIM(?))', [link.loc_code])
      .first();
    if (!left) {
      await trx('sss.sst_bill_adj_hdr')
        .whereRaw('UPPER(TRIM(adj_no::text)) = UPPER(TRIM(?))', [link.adj_no])
        .andWhereRaw('CAST(adj_date AS DATE) = CAST(? AS DATE)', [link.adj_date])
        .andWhereRaw('UPPER(TRIM(loc_code::text)) = UPPER(TRIM(?))', [link.loc_code])
        .del();
    }
  }
}

function billMatchesCustomer(inv, header) {
  const codes = [header.bp_code, header.bp_id]
    .map((v) => String(v ?? '').trim())
    .filter((v) => v && v !== '0');
  const name = String(header.bp_name ?? '').trim().toLowerCase();
  const invCode = String(inv.bp_code ?? '').trim();
  const invName = String(inv.bp_name ?? '').trim().toLowerCase();
  if (invCode && codes.includes(invCode)) return true;
  if (name && invName === name) return true;
  return false;
}

async function selectedBillBalances(trx, bills, header, loc, company_code) {
  const out = [];
  const seen = new Set();
  for (const bill of bills) {
    const invoiceNo = String(bill.invoice_no ?? '').trim();
    const invoiceDate = toDate(bill.invoice_date);
    const invoiceLoc = locOf(bill.invoice_loc || bill.loc_code);
    if (!invoiceNo || !invoiceDate || !invoiceLoc) throw new Error('Selected bill is incomplete');
    if (invoiceLoc.toUpperCase() !== loc.toUpperCase()) {
      throw new Error(`Bill ${invoiceNo} is not open at this branch`);
    }
    const key = `${invoiceNo.toUpperCase()}|${invoiceDate}|${invoiceLoc.toUpperCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const inv = await trx('sss.sst_invoice_hdr')
      .whereRaw('UPPER(TRIM(invoice_no::text)) = UPPER(TRIM(?))', [invoiceNo])
      .andWhereRaw('CAST(invoice_date AS DATE) = CAST(? AS DATE)', [invoiceDate])
      .andWhereRaw('UPPER(TRIM(loc_code::text)) = UPPER(TRIM(?))', [invoiceLoc])
      .first();
    if (!inv) throw new Error(`Bill ${invoiceNo} was not found`);
    const cancel = String(inv.cancel_flag || '').trim().toUpperCase();
    if (['Y', 'C', '1', 'TRUE'].includes(cancel)) throw new Error(`Bill ${invoiceNo} is cancelled`);
    if (company_code != null && company_code !== ''
      && !rowOwned(inv.tenant_id, company_code)
      && String(inv.company_code ?? '') !== String(company_code)) {
      throw new Error(`Bill ${invoiceNo} was not found`);
    }
    if (!billMatchesCustomer(inv, header)) throw new Error(`Bill ${invoiceNo} is not for this customer`);
    const adj = await trx('sss.sst_bill_adj_dtl')
      .whereRaw('UPPER(TRIM(invoice_no::text)) = UPPER(TRIM(?))', [invoiceNo])
      .andWhereRaw('CAST(invoice_date AS DATE) = CAST(? AS DATE)', [invoiceDate])
      .andWhereRaw('UPPER(TRIM(COALESCE(invoice_loc, \'\'))) = UPPER(TRIM(?))', [invoiceLoc])
      .sum({ adj_amt: 'adj_amt' })
      .first();
    const credited = await trx('sss.sst_credit_note_hdr')
      .whereRaw('UPPER(TRIM(orig_invoice_no::text)) = UPPER(TRIM(?))', [invoiceNo])
      .andWhereRaw('CAST(orig_invoice_date AS DATE) = CAST(? AS DATE)', [invoiceDate])
      .andWhereRaw('UPPER(TRIM(COALESCE(orig_invoice_loc, \'\'))) = UPPER(TRIM(?))', [invoiceLoc])
      .whereRaw(`COALESCE(UPPER(TRIM(cancel_flag::text)), '') NOT IN ('Y', 'C', '1', 'TRUE')`)
      .sum({ cn_amt: 'total_amt' })
      .first();
    const balance = round2(n(inv.total_inv_amt) - n(adj?.adj_amt) - n(credited?.cn_amt));
    if (balance <= 0.009) throw new Error(`Bill ${invoiceNo} is already cleared`);
    const tax = await trx('sss.sst_invoice_dtl')
      .whereRaw('UPPER(TRIM(invoice_no::text)) = UPPER(TRIM(?))', [invoiceNo])
      .andWhereRaw('CAST(invoice_date AS DATE) = CAST(? AS DATE)', [invoiceDate])
      .andWhereRaw('UPPER(TRIM(COALESCE(invoice_loc, \'\'))) = UPPER(TRIM(?))', [invoiceLoc])
      .sum({ taxable_amt: 'taxable_amt', cgst: 'cgst', sgst: 'sgst', igst: 'igst' })
      .first();
    const tds = round2(Math.max(0, n(bill.tds_amt)));
    const ded = round2(Math.max(0, n(bill.deduction_amt)));
    if (round2(tds + ded) - 0.009 > balance) {
      throw new Error(`TDS + Other Ded cannot exceed the balance of bill ${invoiceNo}`);
    }
    out.push({
      invoice_no: invoiceNo,
      invoice_date: invoiceDate,
      invoice_loc: invoiceLoc,
      taxable: round2(tax?.taxable_amt),
      cgst: round2(tax?.cgst),
      sgst: round2(tax?.sgst),
      igst: round2(tax?.igst),
      bill_amt: round2(inv.total_inv_amt),
      balance,
      tds,
      ded,
      net: round2(balance - tds - ded),
    });
  }
  return out;
}

async function clearSelectedBills(trx, { loc, saved, header, company_code, userId, billRows, received }) {
  const adjNo = await nextAdjNo(loc, trx);
  const adjDate = toDate(saved.mr_date);
  const adjSum = round2(billRows.reduce((s, b) => s + n(b.balance), 0));
  const hdr = {
    company_code: company_code || null,
    tenant_id: company_code || null,
    division_code: header.division_code || null,
    loc_code: loc,
    adj_no: adjNo,
    adj_date: adjDate,
    bp_code: n(header.bp_code) || 0,
    bp_name: header.bp_name || null,
    adj_amt: adjSum,
    remarks: header.remarks || `Receipt ${saved.mr_no}`,
    created_by: userId || null,
    created_on: new Date(),
    modified_by: userId || null,
    modified_on: new Date(),
  };
  const [savedAdj] = await trx('sss.sst_bill_adj_hdr').insert(hdr).returning('*');
  const detailRows = billRows.map((b, i) => ({
    company_code: company_code || null,
    loc_code: loc,
    adj_no: savedAdj.adj_no,
    adj_date: savedAdj.adj_date,
    sr_no: i + 1,
    mr_no: saved.mr_no,
    mr_date: toDate(saved.mr_date),
    mr_loc: loc,
    invoice_no: String(b.invoice_no),
    invoice_date: toDate(b.invoice_date),
    invoice_loc: b.invoice_loc,
    mr_amt: round2(received),
    bill_amt: round2(b.balance),
    adj_amt: round2(b.balance),
    created_by: userId || null,
    created_on: new Date(),
  }));
  if (detailRows.length) await trx('sss.sst_bill_adj_dtl').insert(detailRows);
  return { header: savedAdj, details: detailRows };
}

async function saveBranchBill(trx, { header, lines, company_code, userId, mrDate, priorBill }) {
  const invoiceDate = toDate(priorBill?.invoice_date) || toDate(mrDate) || toDate(header.mr_date);
  if (!invoiceDate) throw new Error('Bill date is required');
  let invoiceNo = String(priorBill?.invoice_no ?? '').trim();
  if (invoiceNo === '0') invoiceNo = '';
  const invoiceLoc = BILL_LOC;
  let existing = null;
  if (invoiceNo) {
    existing = await trx('sss.sst_invoice_hdr')
      .whereRaw('UPPER(TRIM(invoice_no::text)) = UPPER(TRIM(?::text))', [invoiceNo])
      .andWhereRaw('CAST(invoice_date AS DATE) = CAST(? AS DATE)', [invoiceDate])
      .andWhereRaw('UPPER(TRIM(loc_code::text)) = UPPER(TRIM(?))', [invoiceLoc])
      .first();
    if (existing?.inv_sub_date) throw new Error(`Bill ${invoiceNo} is already submitted and cannot be changed`);
    const cancelled = String(existing?.cancel_flag || '').trim().toUpperCase();
    if (['Y', 'C', '1'].includes(cancelled)) throw new Error(`Bill ${invoiceNo} is cancelled`);
  }
  if (!invoiceNo) invoiceNo = await nextInvoiceNo(invoiceLoc, trx);

  const [ggrn, partner] = await Promise.all([
    trx('sss.ssm_location').whereRaw(`UPPER(TRIM(loc_code::text)) = 'GGRN'`).first(),
    n(header.bp_code)
      ? trx('sss.ssm_business_partner').whereRaw('TRIM(CAST(bp_grp_code AS TEXT)) = TRIM(?)', [String(header.bp_code)]).first()
      : trx('sss.ssm_business_partner').whereRaw('LOWER(TRIM(bp_name)) = LOWER(TRIM(?))', [header.bp_name || '']).first(),
  ]);
  const locGstin = ggrn?.gstin_no || ggrn?.loc_gstin || null;
  const bpGstin = partner?.bp_gstin || null;
  const built = (await buildBillLines(trx, lines)).slice().sort((a, b) => {
    const ad = toDate(a.docket?.docket_date) || toDate(a.line?.docket_date) || '9999-99-99';
    const bd = toDate(b.docket?.docket_date) || toDate(b.line?.docket_date) || '9999-99-99';
    if (ad !== bd) return ad < bd ? -1 : 1;
    return String(a.line?.docket_no || '').localeCompare(String(b.line?.docket_no || ''), undefined, { numeric: true, sensitivity: 'base' });
  });
  const detailRows = built.map((row, index) => {
    const sum = Object.values(row.amounts).reduce((s, v) => s + n(v), 0);
    const gst = row.hasCharges
      ? splitGst(sum, locGstin, bpGstin)
      : {
          taxable_amt: round2(row.line.bill_amt),
          cgst: round2(row.line.cgst_amt),
          sgst: round2(row.line.sgst_amt),
          igst: round2(row.line.igst_amt),
          total_amt: round2(n(row.line.bill_amt) + n(row.line.cgst_amt) + n(row.line.sgst_amt) + n(row.line.igst_amt)),
        };
    const d = row.docket || {};
    return {
      company_code: company_code || null,
      division_code: header.division_code || null,
      invoice_loc: invoiceLoc,
      invoice_no: invoiceNo,
      invoice_date: invoiceDate,
      invoice_type: 'R',
      inv_sr_no: index + 1,
      docket_no: row.line.docket_no || null,
      docket_from_loc: d.docket_loc || row.line.docket_loc || row.line.loc_code || null,
      docket_to_loc: d.docket_to_loc || null,
      docket_from_town: d.docket_pickup_town || null,
      docket_to_town: d.docket_dly_town || null,
      docket_date: toDate(d.docket_date) || toDate(row.line.docket_date),
      docket_chrwt: n(d.docket_chrg_wt),
      docket_actwt: n(d.docket_act_wt),
      consignee: d.cnee_name || null,
      docket_rate: d.docket_rate == null ? null : n(d.docket_rate),
      docket_rate_uom: d.docket_rate_uom || null,
      ...row.amounts,
      ...gst,
      pod_flag: null,
      created_by: userId || null,
      created_on: new Date(),
    };
  });
  const total = round2(detailRows.reduce((s, d) => s + n(d.total_amt), 0));
  const billHdr = {
    company_code: company_code || null,
    tenant_id: company_code || null,
    division_code: header.division_code || null,
    loc_code: invoiceLoc,
    bp_code: n(header.bp_code) || 0,
    bp_name: header.bp_name || null,
    invoice_type: 'R',
    invoice_no: invoiceNo,
    invoice_date: invoiceDate,
    loc_gstin: locGstin,
    bp_gstin: bpGstin,
    sac_code: DEFAULT_SAC,
    total_inv_amt: total,
    modified_by: userId || null,
    modified_on: new Date(),
  };
  let savedHeader;
  if (existing) {
    [savedHeader] = await trx('sss.sst_invoice_hdr')
      .where({ record_id: existing.record_id })
      .update(billHdr)
      .returning('*');
  } else {
    billHdr.created_by = userId || null;
    billHdr.created_on = new Date();
    [savedHeader] = await trx('sss.sst_invoice_hdr').insert(billHdr).returning('*');
  }
  await trx('sss.sst_invoice_dtl')
    .whereRaw('UPPER(TRIM(invoice_no::text)) = UPPER(TRIM(?::text))', [invoiceNo])
    .andWhereRaw('CAST(invoice_date AS DATE) = CAST(? AS DATE)', [invoiceDate])
    .andWhereRaw('UPPER(TRIM(invoice_loc::text)) = UPPER(TRIM(?))', [invoiceLoc])
    .del();
  if (detailRows.length) await trx('sss.sst_invoice_dtl').insert(detailRows);
  return {
    invoice: {
      invoice_no: savedHeader.invoice_no,
      invoice_date: invoiceDate,
      invoice_loc: invoiceLoc,
      total_inv_amt: total,
    },
  };
}

async function saveReceiptAdjustment(trx, { loc, saved, invoice, header, company_code, userId, received }) {
  const billAmt = round2(invoice.total_inv_amt);
  const mrAmt = round2(received);
  const adjAmt = round2(Math.min(mrAmt, billAmt));
  const link = await trx('sss.sst_bill_adj_dtl')
    .whereRaw('UPPER(TRIM(mr_no::text)) = UPPER(TRIM(?))', [saved.mr_no])
    .andWhereRaw('CAST(mr_date AS DATE) = CAST(? AS DATE)', [saved.mr_date])
    .andWhereRaw('UPPER(TRIM(COALESCE(mr_loc, \'\'))) = UPPER(TRIM(?))', [loc])
    .first();
  let adjHeader = null;
  if (link) {
    adjHeader = await trx('sss.sst_bill_adj_hdr')
      .whereRaw('UPPER(TRIM(adj_no::text)) = UPPER(TRIM(?))', [link.adj_no])
      .andWhereRaw('CAST(adj_date AS DATE) = CAST(? AS DATE)', [link.adj_date])
      .andWhereRaw('UPPER(TRIM(loc_code::text)) = UPPER(TRIM(?))', [link.loc_code])
      .first();
  }
  if (adjHeader && String(adjHeader.loc_code || '').trim().toUpperCase() !== BILL_LOC) {
    await trx('sss.sst_bill_adj_dtl')
      .where({ loc_code: adjHeader.loc_code, adj_no: adjHeader.adj_no })
      .andWhereRaw('CAST(adj_date AS DATE) = CAST(? AS DATE)', [adjHeader.adj_date])
      .del();
    await trx('sss.sst_bill_adj_hdr').where({ record_id: adjHeader.record_id }).del();
    adjHeader = null;
  }
  const adjNo = adjHeader?.adj_no || await nextAdjNo(BILL_LOC, trx);
  const adjDate = toDate(adjHeader?.adj_date) || toDate(saved.mr_date);
  const hdr = {
    company_code: company_code || null,
    tenant_id: company_code || null,
    division_code: header.division_code || null,
    loc_code: BILL_LOC,
    adj_no: adjNo,
    adj_date: adjDate,
    bp_code: n(header.bp_code) || 0,
    bp_name: header.bp_name || null,
    adj_amt: adjAmt,
    remarks: header.remarks || `Receipt ${saved.mr_no}`,
    modified_by: userId || null,
    modified_on: new Date(),
  };
  let savedAdj;
  if (adjHeader) {
    [savedAdj] = await trx('sss.sst_bill_adj_hdr')
      .where({ record_id: adjHeader.record_id })
      .update(hdr)
      .returning('*');
    await trx('sss.sst_bill_adj_dtl')
      .where({ loc_code: adjHeader.loc_code, adj_no: adjHeader.adj_no })
      .andWhereRaw('CAST(adj_date AS DATE) = CAST(? AS DATE)', [adjHeader.adj_date])
      .del();
  } else {
    hdr.created_by = userId || null;
    hdr.created_on = new Date();
    [savedAdj] = await trx('sss.sst_bill_adj_hdr').insert(hdr).returning('*');
  }
  const detail = {
    company_code: company_code || null,
    loc_code: BILL_LOC,
    adj_no: savedAdj.adj_no,
    adj_date: savedAdj.adj_date,
    sr_no: 1,
    mr_no: saved.mr_no,
    mr_date: toDate(saved.mr_date),
    mr_loc: loc,
    invoice_no: String(invoice.invoice_no),
    invoice_date: toDate(invoice.invoice_date),
    invoice_loc: BILL_LOC,
    mr_amt: mrAmt,
    bill_amt: billAmt,
    adj_amt: adjAmt,
    created_by: userId || null,
    created_on: new Date(),
  };
  await trx('sss.sst_bill_adj_dtl').insert(detail);
  return { header: savedAdj, detail };
}

async function saveReceipt(payload = {}, company_code = null, userId = null) {
  const { header = {}, details = [] } = payload;
  const loc = locOf(header.loc_code);
  if (!loc) throw new Error('Branch is required');
  if (!header.mr_date) throw new Error('Receipt date is required');
  if (!header.bp_name && !header.bp_code) throw new Error('Customer is required');
  const mrReason = parseInt(header.mr_reason, 10);
  if (![1, 2, 3, 4].includes(mrReason)) throw new Error('Please select MR Reason');

  const needsDetails = mrReason === 1 || mrReason === 2;
  const pickedBills = mrReason === 3
    ? (Array.isArray(payload.bills) ? payload.bills : []).filter((b) => String(b.invoice_no ?? '').trim())
    : [];
  const tbbClear = mrReason === 3 && pickedBills.length > 0;
  const lines = (Array.isArray(details) ? details : []).filter((d) => n(d.received_amt) > 0 || n(d.tds_amt) > 0 || n(d.deduction_amt) > 0);
  if (needsDetails && !lines.length) throw new Error('Select at least one docket and enter received amount');
  if (!needsDetails && !tbbClear && n(header.received_amt) <= 0) throw new Error('Enter received amount');
  if (needsDetails && lines.length > 1) {
    const nos = [...new Set(lines.map((d) => String(d.docket_no || '').trim()).filter(Boolean))];
    const found = await db('sss.sst_docket')
      .where('record_status', 0)
      .whereIn('docket_no', nos)
      .select('docket_no', 'docket_loc', 'cnor_id');
    const consignors = new Set(lines.map((line) => {
      const hit = found.find((d) =>
        String(d.docket_no || '').trim().toUpperCase() === String(line.docket_no || '').trim().toUpperCase()
        && String(d.docket_loc || '').trim().toUpperCase() === String(line.docket_loc || loc).trim().toUpperCase()
      );
      return String(hit?.cnor_id ?? '');
    }));
    if (consignors.size > 1) {
      throw new Error('Dockets of different consignors cannot be selected together');
    }
  }
  if (mrReason === 1) {
    const partial = lines.find((d) => {
      const gross = n(d.bill_amt) + n(d.sgst_amt) + n(d.cgst_amt) + n(d.igst_amt);
      return Math.abs(n(d.received_amt) + n(d.tds_amt) + n(d.deduction_amt) - gross) > 0.009;
    });
    if (partial) {
      throw new Error(`Paid booking must clear docket ${partial.docket_no} in full including GST`);
    }
  }

  const trx = await db.transaction();
  try {
    let mrNo = normalizeMrNo(header.mr_no, loc);
    if (!mrNo) mrNo = await getNextMrNo(loc, trx);

    const existingQuery = trx('sss.sst_mr_hdr')
      .where({ loc_code: loc })
      .andWhereRaw('UPPER(TRIM(mr_no::text)) = UPPER(TRIM(?))', [mrNo])
      .andWhereRaw('CAST(mr_date AS DATE) = CAST(? AS DATE)', [toDate(header.mr_date)]);
    const existingAny = await existingQuery.clone().first();
    if (existingAny && !rowOwned(existingAny.tenant_id, company_code)) {
      const err = new Error('Receipt not found');
      err.status = 404;
      throw err;
    }
    const existing = existingAny;

    const wasTbb = existing && Number(existing.mr_reason) === 3;
    if (existing && (tbbClear || wasTbb)) {
      await removeMrAdjustments(trx, existing);
    }

    let billRows = [];
    if (tbbClear) {
      billRows = await selectedBillBalances(trx, pickedBills, header, loc, company_code);
      if (!billRows.length) throw new Error('Select at least one bill to clear');
    }

    const collectionReceipt = mrReason === 4 || (mrReason === 3 && !tbbClear);
    let recSum;
    let billSum;
    let tdsSum;
    let dedSum;
    let tdsBase = 0;
    if (tbbClear) {
      const headerNet = round2(n(header.received_amt));
      const headerTds = round2(Math.max(0, n(header.tds_amt)));
      const headerDed = round2(Math.max(0, n(header.deduction_amt)));
      const headerBill = round2(headerNet + headerTds + headerDed);
      const usedNet = round2(billRows.reduce((s, b) => s + n(b.net), 0));
      const usedTds = round2(billRows.reduce((s, b) => s + n(b.tds), 0));
      const usedDed = round2(billRows.reduce((s, b) => s + n(b.ded), 0));
      const usedBill = round2(billRows.reduce((s, b) => s + n(b.balance), 0));
      if (headerNet <= 0) throw new Error('Enter net received amount');
      if (usedNet - headerNet > 0.009) {
        throw new Error(`Net received of the selected bills (${usedNet.toFixed(2)}) cannot exceed the header net received (${headerNet.toFixed(2)})`);
      }
      if (usedTds - headerTds > 0.009) {
        throw new Error(`TDS of the selected bills (${usedTds.toFixed(2)}) cannot exceed the header TDS (${headerTds.toFixed(2)})`);
      }
      if (usedDed - headerDed > 0.009) {
        throw new Error(`Other deduction of the selected bills (${usedDed.toFixed(2)}) cannot exceed the header other deduction (${headerDed.toFixed(2)})`);
      }
      if (usedBill - headerBill > 0.009) {
        throw new Error(`Bill amount of the selected bills (${usedBill.toFixed(2)}) cannot exceed the header bill amount (${headerBill.toFixed(2)})`);
      }
      recSum = headerNet;
      tdsSum = headerTds;
      dedSum = headerDed;
      billSum = headerBill;
      tdsBase = headerBill / 1.18;
    } else {
      tdsSum = needsDetails
        ? lines.reduce((s, d) => s + n(d.tds_amt), 0)
        : n(header.tds_amt);
      dedSum = needsDetails
        ? lines.reduce((s, d) => s + n(d.deduction_amt), 0)
        : n(header.deduction_amt);
      recSum = needsDetails ? lines.reduce((s, d) => s + n(d.received_amt), 0) : n(header.received_amt);
      billSum = needsDetails
        ? lines.reduce((s, d) => s + n(d.bill_amt) + n(d.sgst_amt) + n(d.cgst_amt) + n(d.igst_amt), 0)
        : collectionReceipt
          ? recSum + tdsSum + dedSum
          : n(header.bill_amt);
    }
    if (!tbbClear) {
      tdsBase = needsDetails
        ? lines.reduce((s, d) => s + n(d.bill_amt), 0)
        : collectionReceipt
          ? billSum / 1.18
          : 0;
    }
    const tdsRate = needsDetails || collectionReceipt || tbbClear
      ? (tdsBase > 0 ? Math.round((tdsSum / tdsBase) * 10000) / 100 : 0)
      : n(header.tds_rate);

    const hdr = {
      company_code: company_code || null,
      tenant_id: company_code || null,
      division_code: header.division_code || null,
      loc_code: loc,
      mr_no: mrNo,
      mr_date: toDate(header.mr_date),
      bp_code: n(header.bp_code) || 0,
      bp_name: header.bp_name || null,
      pay_mode: header.pay_mode || 'CASH',
      chq_utr_no: header.chq_utr_no || null,
      chq_utr_date: toDate(header.chq_utr_date),
      issuing_bank: header.issuing_bank || null,
      receiver_bank: header.receiver_bank || null,
      mr_reason: mrReason,
      received_amt: Math.round(recSum * 100) / 100,
      tds_amt: Math.round(tdsSum * 100) / 100,
      deduction_amt: Math.round(dedSum * 100) / 100,
      bill_amt: Math.round(billSum * 100) / 100,
      tds_rate: Math.round(tdsRate * 100) / 100,
      remarks: header.remarks || null,
      modified_by: userId || null,
      modified_on: new Date(),
    };

    let priorBill = null;
    if (existing) {
      priorBill = await trx('sss.sst_mr_dtl')
        .where({ loc_code: loc, mr_no: existing.mr_no })
        .andWhereRaw('CAST(mr_date AS DATE) = CAST(? AS DATE)', [existing.mr_date])
        .whereRaw("TRIM(COALESCE(invoice_no::text, '')) <> '' AND TRIM(invoice_no::text) <> '0'")
        .first();
    }

    let saved;
    if (existing) {
      [saved] = await trx('sss.sst_mr_hdr')
        .where({ record_id: existing.record_id })
        .update(hdr)
        .returning('*');
      await trx('sss.sst_mr_dtl')
        .where({ loc_code: loc, mr_no: existing.mr_no })
        .andWhereRaw('CAST(mr_date AS DATE) = CAST(? AS DATE)', [existing.mr_date])
        .del();
    } else {
      hdr.created_by = userId || null;
      hdr.created_on = new Date();
      [saved] = await trx('sss.sst_mr_hdr').insert(hdr).returning('*');
    }

    let invoice = null;
    let adjustment = null;
    if (needsDetails) {
      const made = await saveBranchBill(trx, {
        header,
        lines,
        company_code: hdr.company_code,
        userId,
        mrDate: saved.mr_date,
        priorBill,
      });
      invoice = made.invoice;
      const detailRows = lines.map((d, i) => ({
        company_code: hdr.company_code,
        loc_code: loc,
        mr_no: saved.mr_no,
        mr_date: saved.mr_date,
        sr_no: i + 1,
        invoice_no: invoice.invoice_no,
        invoice_date: invoice.invoice_date,
        invoice_loc: BILL_LOC,
        docket_no: d.docket_no || null,
        docket_date: toDate(d.docket_date),
        docket_loc: d.docket_loc || d.loc_code || loc,
        bill_amt: n(d.bill_amt),
        sgst_amt: n(d.sgst_amt),
        cgst_amt: n(d.cgst_amt),
        igst_amt: n(d.igst_amt),
        received_amt: n(d.received_amt),
        tds_amt: n(d.tds_amt),
        deduction_amt: n(d.deduction_amt),
        created_by: userId || null,
      }));
      if (detailRows.length) await trx('sss.sst_mr_dtl').insert(detailRows);
      adjustment = await saveReceiptAdjustment(trx, {
        loc,
        saved,
        invoice,
        header,
        company_code: hdr.company_code,
        userId,
        received: hdr.received_amt,
      });
    } else {
      const detailRows = lines.map((d, i) => ({
        company_code: hdr.company_code,
        loc_code: loc,
        mr_no: saved.mr_no,
        mr_date: saved.mr_date,
        sr_no: i + 1,
        invoice_no: String(d.invoice_no ?? '').trim() || '0',
        invoice_date: toDate(d.invoice_date),
        invoice_loc: d.invoice_loc || loc,
        docket_no: d.docket_no || null,
        docket_date: toDate(d.docket_date),
        docket_loc: d.docket_loc || d.loc_code || loc,
        bill_amt: n(d.bill_amt),
        sgst_amt: n(d.sgst_amt),
        cgst_amt: n(d.cgst_amt),
        igst_amt: n(d.igst_amt),
        received_amt: n(d.received_amt),
        tds_amt: n(d.tds_amt),
        deduction_amt: n(d.deduction_amt),
        created_by: userId || null,
      }));
      if (detailRows.length) await trx('sss.sst_mr_dtl').insert(detailRows);
    }

    if (tbbClear) {
      adjustment = await clearSelectedBills(trx, {
        loc,
        saved,
        header,
        company_code: hdr.company_code,
        userId,
        billRows,
        received: recSum,
      });
      const detailRows = billRows.map((b, i) => ({
        company_code: hdr.company_code,
        loc_code: loc,
        mr_no: saved.mr_no,
        mr_date: saved.mr_date,
        sr_no: i + 1,
        invoice_no: String(b.invoice_no ?? '').trim() || '0',
        invoice_date: toDate(b.invoice_date),
        invoice_loc: b.invoice_loc,
        bill_amt: n(b.taxable),
        sgst_amt: n(b.sgst),
        cgst_amt: n(b.cgst),
        igst_amt: n(b.igst),
        received_amt: n(b.net),
        tds_amt: n(b.tds),
        deduction_amt: n(b.ded),
        created_by: userId || null,
      }));
      if (detailRows.length) await trx('sss.sst_mr_dtl').insert(detailRows);
    }

    await trx.commit();
    const detailsOut = await getDetails(saved.mr_no, saved.mr_date, saved.loc_code);
    return { header: saved, details: detailsOut, invoice, adjustment };
  } catch (e) {
    await trx.rollback();
    throw e;
  }
}

async function deleteReceipt(mrNo, mrDate, loc_code, tenantId) {
  const loc = locOf(loc_code);
  const trx = await db.transaction();
  try {
    const no = normalizeMrNo(mrNo, loc) || String(mrNo || '').trim();
    const existingQuery = trx('sss.sst_mr_hdr')
      .where({ loc_code: loc })
      .andWhereRaw('UPPER(TRIM(mr_no::text)) = UPPER(TRIM(?))', [no])
      .andWhereRaw('CAST(mr_date AS DATE) = CAST(? AS DATE)', [toDate(mrDate)]);
    applyTenant(existingQuery, 'tenant_id', tenantId);
    const existing = await existingQuery.first();
    if (!existing) {
      await trx.rollback();
      return 0;
    }
    const details = await trx('sss.sst_mr_dtl')
      .where({ loc_code: loc, mr_no: existing.mr_no })
      .andWhereRaw('CAST(mr_date AS DATE) = CAST(? AS DATE)', [existing.mr_date]);
    const bill = details.find((d) => {
      const no = String(d.invoice_no ?? '').trim();
      return no && no !== '0';
    });
    await removeMrAdjustments(trx, existing);
    await trx('sss.sst_mr_dtl')
      .where({ loc_code: loc, mr_no: existing.mr_no })
      .andWhereRaw('CAST(mr_date AS DATE) = CAST(? AS DATE)', [existing.mr_date])
      .del();
    if (bill && (Number(existing.mr_reason) === 1 || Number(existing.mr_reason) === 2)) {
      const stillUsed = await trx('sss.sst_mr_dtl')
        .whereRaw('UPPER(TRIM(invoice_no::text)) = UPPER(TRIM(?::text))', [bill.invoice_no])
        .andWhereRaw('CAST(invoice_date AS DATE) = CAST(? AS DATE)', [bill.invoice_date])
        .andWhereRaw('UPPER(TRIM(invoice_loc::text)) = UPPER(TRIM(?))', [bill.invoice_loc || BILL_LOC])
        .first();
      const inv = await trx('sss.sst_invoice_hdr')
        .whereRaw('UPPER(TRIM(invoice_no::text)) = UPPER(TRIM(?::text))', [bill.invoice_no])
        .andWhereRaw('CAST(invoice_date AS DATE) = CAST(? AS DATE)', [bill.invoice_date])
        .andWhereRaw('UPPER(TRIM(loc_code::text)) = UPPER(TRIM(?))', [bill.invoice_loc || BILL_LOC])
        .first();
      if (!stillUsed && inv && !inv.inv_sub_date) {
        await trx('sss.sst_invoice_dtl')
          .whereRaw('UPPER(TRIM(invoice_no::text)) = UPPER(TRIM(?::text))', [bill.invoice_no])
          .andWhereRaw('CAST(invoice_date AS DATE) = CAST(? AS DATE)', [bill.invoice_date])
          .andWhereRaw('UPPER(TRIM(invoice_loc::text)) = UPPER(TRIM(?))', [bill.invoice_loc || BILL_LOC])
          .del();
        await trx('sss.sst_invoice_hdr').where({ record_id: inv.record_id }).del();
      }
    }
    const deleted = await trx('sss.sst_mr_hdr').where({ record_id: existing.record_id }).del();
    await trx.commit();
    return deleted;
  } catch (e) {
    await trx.rollback();
    throw e;
  }
}

async function getAllReceipts(tenantId) {
  const query = db('sss.sst_mr_hdr as h')
    .select(
      'h.record_id',
      'h.loc_code',
      'h.mr_no',
      'h.mr_date',
      'h.bp_code',
      'h.bp_name',
      'h.pay_mode',
      'h.chq_utr_no',
      'h.chq_utr_date',
      'h.issuing_bank',
      'h.receiver_bank',
      'h.mr_reason',
      'h.received_amt',
      'h.tds_amt',
      'h.tds_rate',
      'h.deduction_amt',
      'h.bill_amt',
      'h.remarks',
    )
    .select(db.raw(`(
      SELECT COALESCE(SUM(COALESCE(d.bill_amt, 0)), 0)
      FROM sss.sst_mr_dtl d
      WHERE UPPER(TRIM(d.mr_no::text)) = UPPER(TRIM(h.mr_no::text))
        AND CAST(d.mr_date AS DATE) = CAST(h.mr_date AS DATE)
        AND UPPER(TRIM(COALESCE(d.loc_code, '')::text)) = UPPER(TRIM(h.loc_code::text))
    ) AS line_taxable`))
    .select(db.raw(`(
      SELECT COALESCE(SUM(COALESCE(d.sgst_amt, 0) + COALESCE(d.cgst_amt, 0) + COALESCE(d.igst_amt, 0)), 0)
      FROM sss.sst_mr_dtl d
      WHERE UPPER(TRIM(d.mr_no::text)) = UPPER(TRIM(h.mr_no::text))
        AND CAST(d.mr_date AS DATE) = CAST(h.mr_date AS DATE)
        AND UPPER(TRIM(COALESCE(d.loc_code, '')::text)) = UPPER(TRIM(h.loc_code::text))
    ) AS line_gst`))
    .select(db.raw(`(
      SELECT COALESCE(SUM(COALESCE(d.adj_amt, 0)), 0)
      FROM sss.sst_bill_adj_dtl d
      WHERE UPPER(TRIM(d.mr_no::text)) = UPPER(TRIM(h.mr_no::text))
        AND CAST(d.mr_date AS DATE) = CAST(h.mr_date AS DATE)
        AND UPPER(TRIM(COALESCE(d.mr_loc, '')::text)) = UPPER(TRIM(h.loc_code::text))
    ) AS adjusted_amt`));
  applyTenant(query, 'h.tenant_id', tenantId);
  return query
    .orderBy('h.mr_date', 'desc')
    .orderByRaw(`COALESCE(NULLIF(RIGHT(REGEXP_REPLACE(TRIM(h.mr_no::text), '[^0-9]', '', 'g'), 6), '')::INTEGER, 0) DESC`);
}

module.exports = {
  listBanks,
  getPendingCustomers,
  getOutstandingDockets,
  getByNumber,
  saveReceipt,
  deleteReceipt,
  getAllReceipts,
};
