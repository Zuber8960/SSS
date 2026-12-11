const db = require('../../config/db');
const { applyTenant } = require('../../utils/tenantScope');

const text = (v, max) => String(v ?? '').trim().slice(0, max);
const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (n) => Math.round((num(n) + Number.EPSILON) * 100) / 100;
const locOf = (v) => text(v, 10).toUpperCase();
const COST_TYPES = ['Branch', 'Fleet', 'Employee'];

function todayIso() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function isoDate(value) {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
}

function fySuffix(dateStr) {
  const [y, m] = String(dateStr || '').split('-').map((x) => parseInt(x, 10));
  if (!y || !m) return '';
  return String(m >= 4 ? y + 1 : y).slice(-2);
}

function isPayAccount(account) {
  if (!account || account.is_group) return false;
  if (String(account.classification || '').toUpperCase() !== 'ASSET') return false;
  const code = String(account.account_code || '');
  const parent = String(account.parent_code || '');
  return code === '1210' || parent === '1210' || parent === '1220';
}

function isLiabilityCredit(account) {
  return Boolean(account)
    && !account.is_group
    && String(account.account_code || '') === '2380';
}

function isCreditAccount(account) {
  return isPayAccount(account) || isLiabilityCredit(account);
}

function isExpenseAccount(account) {
  return isClassAccount(account, 'EXPENSE');
}

function isIncomeAccount(account) {
  return isClassAccount(account, 'INCOME');
}

function isClassAccount(account, classification) {
  return Boolean(account)
    && !account.is_group
    && String(account.classification || '').toUpperCase() === classification;
}

function voucherTypeOf(value) {
  return text(value, 20).toLowerCase().startsWith('credit') ? 'Credit Voucher' : 'Debit Voucher';
}

function invoiceFileOf(value) {
  const file = text(value, 300);
  if (!file) return null;
  if (!file.startsWith('/uploads/vouchers/') || file.includes('..') || file.includes('\\')) {
    throw new Error('Upload the invoice again');
  }
  return file;
}

async function accountsFor(tenantId) {
  const query = db('sss.ssm_account_master')
    .select('account_code', 'account_name', 'parent_code', 'is_group', 'classification', 'expense_type')
    .where({ record_status: 0 })
    .orderBy('account_code');
  query.where(function scope() {
    this.whereNull('tenant_id');
    if (tenantId) this.orWhere('tenant_id', tenantId);
  });
  const rows = await query;
  const bankQuery = db('sss.ssm_bank_acct')
    .select('record_id', 'bank_name', 'account_no', 'account_type', 'account_name', 'branch_name', 'gl_code')
    .where({ record_status: 0 })
    .orderBy(['bank_name', 'account_no']);
  applyTenant(bankQuery, 'tenant_id', tenantId);
  const bankAccounts = await bankQuery;
  return {
    pay: [
      ...rows.filter(isPayAccount).map((row) => ({
        account_code: row.account_code,
        account_name: row.account_name,
        is_bank: String(row.parent_code || '') === '1220',
      })),
      ...rows.filter(isLiabilityCredit).map((row) => ({
        account_code: row.account_code,
        account_name: 'Create Liability',
        is_bank: false,
      })),
    ],
    bank_accounts: bankAccounts,
    expense: rows.filter((row) => isClassAccount(row, 'EXPENSE')).map(lineAccount),
    income: rows.filter((row) => isClassAccount(row, 'INCOME')).map(lineAccount),
    groups: lineGroups(rows),
  };
}

function lineAccount(row) {
  return {
    account_code: row.account_code,
    account_name: row.account_name,
    parent_code: row.parent_code || '',
    classification: row.classification,
    expense_type: row.expense_type,
  };
}

function lineGroups(rows) {
  const parents = new Set(
    rows
      .filter((row) => !row.is_group && (isClassAccount(row, 'EXPENSE') || isClassAccount(row, 'INCOME')))
      .map((row) => String(row.parent_code || ''))
      .filter(Boolean)
  );
  return rows
    .filter((row) => row.is_group && parents.has(String(row.account_code)))
    .map((row) => ({
      account_code: row.account_code,
      account_name: row.account_name,
      classification: row.classification,
    }));
}

async function lookups(tenantId) {
  const suppliers = db('sss.ssm_business_partner as bp')
    .leftJoin('sss.ssm_business_partner_type as bpt', 'bp.bp_type', 'bpt.rec_id')
    .select('bp.record_id', 'bp.bp_grp_code', 'bp.bp_name', 'bp.loc_code', 'bpt.rec_name as bp_type_name', 'bp.bp_supplier_type')
    .where(function supplier() {
      this.whereRaw("LOWER(TRIM(COALESCE(bpt.rec_name, ''))) = ?", ['supplier'])
        .orWhereRaw("NULLIF(TRIM(COALESCE(bp.bp_supplier_type, '')), '') IS NOT NULL");
    })
    .orderByRaw(`CASE WHEN UPPER(TRIM(COALESCE(bp.bp_name, ''))) = 'PETTY SUPPLIER' THEN 0 ELSE 1 END`)
    .orderBy('bp.bp_name');
  applyTenant(suppliers, 'bp.tenant_id', tenantId);

  const branches = db('sss.ssm_location')
    .select('loc_code', 'loc_name')
    .whereRaw("NULLIF(TRIM(COALESCE(loc_code::text, '')), '') IS NOT NULL")
    .orderBy('loc_code');
  applyTenant(branches, 'tenant_id', tenantId);

  const fleets = db('sss.ssm_vehicle_master')
    .select('lry_fleet_no', 'lry_regis_no')
    .whereRaw("NULLIF(TRIM(COALESCE(lry_fleet_no, '')), '') IS NOT NULL")
    .orderBy('lry_fleet_no');
  applyTenant(fleets, 'tenant_id', tenantId);

  const customers = db('sss.ssm_business_partner as bp')
    .leftJoin('sss.ssm_business_partner_type as bpt', 'bp.bp_type', 'bpt.rec_id')
    .select('bp.record_id', 'bp.bp_grp_code', 'bp.bp_name', 'bp.loc_code', 'bpt.rec_name as bp_type_name', 'bp.bp_supplier_type')
    .whereRaw("LOWER(TRIM(COALESCE(bpt.rec_name, ''))) IN ('customer', 'both')")
    .orderBy('bp.bp_name');
  applyTenant(customers, 'bp.tenant_id', tenantId);

  const employees = db('sss.ssm_user')
    .select('user_id', 'user_name')
    .where({ record_status: 0 })
    .orderBy('user_name');
  applyTenant(employees, 'tenant_id', tenantId);

  const [supplierRows, customerRows, branchRows, fleetRows, employeeRows] = await Promise.all([
    suppliers, customers, branches, fleets, employees,
  ]);
  const seenFleet = new Set();
  const partyOf = (row) => ({
    record_id: row.record_id,
    bp_code: String(row.bp_grp_code || '').trim(),
    name: row.bp_name || '',
    bp_type: row.bp_type_name || '',
    loc_code: String(row.loc_code || '').trim(),
    supplier_type: row.bp_supplier_type || '',
  });
  return {
    suppliers: supplierRows.map(partyOf),
    customers: customerRows.map(partyOf),
    branches: branchRows.map((row) => ({
      code: String(row.loc_code || '').trim(),
      name: row.loc_name || '',
    })).filter((row) => row.code),
    fleets: fleetRows.reduce((list, row) => {
      const code = String(row.lry_fleet_no || '').trim();
      const key = code.toUpperCase();
      if (!code || seenFleet.has(key)) return list;
      seenFleet.add(key);
      list.push({ code, vehicle_no: row.lry_regis_no || '' });
      return list;
    }, []),
    employees: employeeRows.map((row) => ({
      code: String(row.user_id || '').trim(),
      name: row.user_name || '',
    })).filter((row) => row.code),
  };
}

async function costFields(trx, header, tenantId) {
  const paidToId = parseInt(header.paid_to_id, 10);
  const costCenter = locOf(header.cost_center);
  const costType = COST_TYPES.find((item) => item.toLowerCase() === text(header.cost_type, 20).toLowerCase()) || '';
  const costCode = text(header.cost_code, 30);
  if (!paidToId) throw new Error('Select the supplier in Paid to');
  if (!costCenter) throw new Error('Select the cost center');
  if (!costType) throw new Error('Select the cost type');
  if (!costCode) throw new Error('Select the cost code');

  const supplier = trx('sss.ssm_business_partner as bp')
    .leftJoin('sss.ssm_business_partner_type as bpt', 'bp.bp_type', 'bpt.rec_id')
    .where('bp.record_id', paidToId)
    .where(function supplierOnly() {
      this.whereRaw("LOWER(TRIM(COALESCE(bpt.rec_name, ''))) = ?", ['supplier'])
        .orWhereRaw("NULLIF(TRIM(COALESCE(bp.bp_supplier_type, '')), '') IS NOT NULL");
    });
  applyTenant(supplier, 'bp.tenant_id', tenantId);
  if (!(await supplier.first())) throw new Error('Paid to must be a supplier');

  const center = trx('sss.ssm_location').whereRaw('UPPER(TRIM(loc_code::text)) = ?', [costCenter]);
  applyTenant(center, 'tenant_id', tenantId);
  if (!(await center.first())) throw new Error('Cost center must be a branch');

  if (costType === 'Branch') {
    const branch = trx('sss.ssm_location').whereRaw('UPPER(TRIM(loc_code::text)) = ?', [costCode.toUpperCase()]);
    applyTenant(branch, 'tenant_id', tenantId);
    if (!(await branch.first())) throw new Error('Cost code must be a branch');
  } else if (costType === 'Fleet') {
    const fleet = trx('sss.ssm_vehicle_master')
      .whereRaw('UPPER(TRIM(lry_fleet_no)) = ?', [costCode.toUpperCase()]);
    applyTenant(fleet, 'tenant_id', tenantId);
    if (!(await fleet.first())) throw new Error('Cost code must be a fleet number');
  } else {
    const employee = trx('sss.ssm_user')
      .where({ record_status: 0 })
      .whereRaw('UPPER(TRIM(user_id::text)) = ?', [costCode.toUpperCase()]);
    applyTenant(employee, 'tenant_id', tenantId);
    if (!(await employee.first())) throw new Error('Cost code must be an employee');
  }
  return { paidToId, costCenter, costType, costCode: costType === 'Branch' ? costCode.toUpperCase() : costCode };
}

async function accountMap(trx, codes, tenantId) {
  const wanted = [...new Set(codes.map((code) => text(code, 20)).filter(Boolean))];
  if (!wanted.length) return new Map();
  const query = trx('sss.ssm_account_master')
    .select('account_code', 'account_name', 'parent_code', 'is_group', 'classification')
    .where({ record_status: 0 })
    .whereIn('account_code', wanted);
  query.where(function scope() {
    this.whereNull('tenant_id');
    if (tenantId) this.orWhere('tenant_id', tenantId);
  });
  const rows = await query;
  return new Map(rows.map((row) => [String(row.account_code), row]));
}

function lineBreakup(line) {
  const sentTax = ['taxable', 'cgst', 'sgst', 'igst', 'tds_pct']
    .some((key) => line[key] !== undefined && line[key] !== null && String(line[key]).trim() !== '');
  const taxable = sentTax ? round2(line.taxable) : round2(line.amount);
  const cgst = round2(line.cgst);
  const sgst = round2(line.sgst);
  const igst = round2(line.igst);
  const tdsPct = round2(line.tds_pct);
  if (taxable < 0 || cgst < 0 || sgst < 0 || igst < 0 || tdsPct < 0) {
    throw new Error('Amounts cannot be negative');
  }
  if (tdsPct > 100) throw new Error('TDS percent cannot be more than 100');
  const gross = round2(taxable + cgst + sgst + igst);
  const tdsAmt = round2((taxable * tdsPct) / 100);
  const net = round2(gross - tdsAmt);
  return { taxable, cgst, sgst, igst, tdsPct, tdsAmt, gross, net };
}

function cleanLines(lines) {
  return (Array.isArray(lines) ? lines : [])
    .map((line) => {
      const money = lineBreakup(line);
      return {
        account_group: text(line.account_group, 20),
        account_code: text(line.account_code, 20),
        particulars: text(line.particulars, 200),
        ...money,
        amount: money.net,
      };
    })
    .filter((line) => line.account_group || line.account_code || line.taxable > 0 || line.gross > 0 || line.particulars);
}

async function nextVchNo(trx, loc, dateStr, vchType) {
  const loc4 = loc.replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(4, 'X');
  const prefix = `${vchType === 'Credit Voucher' ? 'CV' : 'EV'}${fySuffix(dateStr)}${loc4}`;
  const row = await trx('sss.sst_exp_vch_hdr')
    .whereRaw('UPPER(TRIM(loc_code::text)) = ?', [loc])
    .andWhereRaw('vch_no LIKE ?', [`${prefix}%`])
    .max({ vch_no: 'vch_no' })
    .first();
  const last = String(row?.vch_no || '');
  const seq = parseInt(last.slice(prefix.length), 10);
  const next = Number.isFinite(seq) ? seq + 1 : 1;
  if (next > 9999) throw new Error('Voucher series for this year is full');
  const vchNo = `${prefix}${String(next).padStart(4, '0')}`;
  if (vchNo.length > 12) throw new Error('Voucher number cannot exceed 12 characters');
  return vchNo;
}

async function listVouchers({ loc_code, tenant_id }) {
  const query = db('sss.sst_exp_vch_hdr as h')
    .leftJoin('sss.ssm_account_master as a', 'a.account_code', 'h.pay_account')
    .leftJoin('sss.ssm_business_partner as bp', 'bp.record_id', 'h.paid_to_id')
    .select(
      'h.vch_no',
      'h.loc_code',
      db.raw(`to_char(h.vch_date, 'YYYY-MM-DD') as vch_date`),
      db.raw(`COALESCE(NULLIF(TRIM(h.vch_type), ''), 'Debit Voucher') as vch_type`),
      'h.pay_account',
      'a.account_name as pay_account_name',
      'bp.bp_name as paid_to_name',
      'h.cost_center',
      'h.cost_type',
      'h.cost_code',
      'h.invoice_no',
      'h.narration',
      'h.total_amt'
    )
    .whereRaw(`COALESCE(h.cancel_flag, '') = ''`)
    .orderBy('h.vch_date', 'desc')
    .orderBy('h.vch_no', 'desc')
    .limit(30);
  applyTenant(query, 'h.tenant_id', tenant_id);
  if (loc_code) query.andWhereRaw('UPPER(TRIM(h.loc_code::text)) = ?', [locOf(loc_code)]);
  return query;
}

async function getOne(vchNo, locCode, tenantId) {
  const query = db('sss.sst_exp_vch_hdr')
    .whereRaw('UPPER(TRIM(vch_no::text)) = ?', [text(vchNo, 12).toUpperCase()]);
  if (locCode) query.andWhereRaw('UPPER(TRIM(loc_code::text)) = ?', [locOf(locCode)]);
  applyTenant(query, 'tenant_id', tenantId);
  const header = await query.orderBy('vch_date', 'desc').first();
  if (!header) return null;
  const lines = await db('sss.sst_exp_vch_dtl as d')
    .leftJoin('sss.ssm_account_master as a', 'a.account_code', 'd.account_code')
    .select(
      'd.sr_no',
      db.raw(`COALESCE(NULLIF(TRIM(d.account_group), ''), a.parent_code) as account_group`),
      'd.account_code',
      'a.account_name',
      'd.particulars',
      'd.taxable_amt',
      'd.cgst_amt',
      'd.sgst_amt',
      'd.igst_amt',
      'd.tds_pct',
      'd.tds_amt',
      'd.amount'
    )
    .whereRaw('UPPER(TRIM(d.loc_code::text)) = ?', [locOf(header.loc_code)])
    .andWhere('d.vch_no', header.vch_no)
    .orderBy('d.sr_no');
  return {
    header: {
      ...header,
      vch_date: isoDate(header.vch_date),
      vch_type: voucherTypeOf(header.vch_type),
      total_amt: round2(header.total_amt),
    },
    lines,
  };
}

async function writeLines(trx, loc, vchNo, vchDate, lines) {
  await trx('sss.sst_exp_vch_dtl').where({ loc_code: loc, vch_no: vchNo }).del();
  if (!lines.length) return;
  await trx('sss.sst_exp_vch_dtl').insert(lines.map((line, index) => ({
    loc_code: loc,
    vch_no: vchNo,
    vch_date: vchDate,
    sr_no: index + 1,
    account_group: line.account_group || null,
    account_code: line.account_code,
    particulars: line.particulars || null,
    taxable_amt: line.taxable,
    cgst_amt: line.cgst,
    sgst_amt: line.sgst,
    igst_amt: line.igst,
    tds_pct: line.tdsPct,
    tds_amt: line.tdsAmt,
    amount: line.amount,
  })));
}

async function checkedEntry(header, lines, tenantId, trx) {
  const loc = locOf(header.loc_code);
  const vchDate = text(header.vch_date, 10);
  const payAccount = text(header.pay_account, 20);
  const narration = text(header.narration, 500);
  const invoiceNo = text(header.invoice_no, 40);
  const invoiceFile = invoiceFileOf(header.invoice_file);
  const vchType = voucherTypeOf(header.vch_type);
  const credit = vchType === 'Credit Voucher';
  const side = credit ? 'income' : 'expense';
  if (!loc) throw new Error('Voucher branch is required');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(vchDate)) throw new Error('Voucher date is required');
  if (vchDate > todayIso()) throw new Error('Voucher date cannot be in the future');
  const cleaned = cleanLines(lines);
  if (!cleaned.length) throw new Error('Enter at least one line');
  const map = await accountMap(trx, [
    payAccount,
    ...cleaned.flatMap((line) => [line.account_code, line.account_group]),
  ], tenantId);
  const paid = map.get(payAccount);
  if (credit) {
    if (!isPayAccount(paid)) throw new Error('Received in must be Cash in Hand or a Bank account');
  } else if (!isCreditAccount(paid)) {
    throw new Error('Paid from must be Cash in Hand, a Bank account, or Create Liability');
  }
  cleaned.forEach((line) => {
    if (!line.account_group) throw new Error(`Select the ${side} group`);
    const group = map.get(line.account_group);
    const groupClass = credit ? 'INCOME' : 'EXPENSE';
    if (!group || !group.is_group || String(group.classification || '').toUpperCase() !== groupClass) {
      throw new Error(`${line.account_group} is not an ${side} group`);
    }
    if (!line.account_code) throw new Error(`Select the ${side} account`);
    if (!(line.taxable > 0)) throw new Error(`Enter the taxable amount for ${line.account_code}`);
    if (!(line.net > 0)) throw new Error(`Net amount for ${line.account_code} must be more than zero`);
    const account = map.get(line.account_code);
    const posting = credit ? isIncomeAccount(account) : isExpenseAccount(account);
    if (!posting) throw new Error(`${line.account_code} is not an ${side} account`);
    if (String(account.parent_code || '').trim() !== line.account_group) {
      throw new Error(`${line.account_code} does not belong to ${line.account_group}`);
    }
  });
  const total = round2(cleaned.reduce((sum, line) => sum + line.net, 0));
  if (!(total > 0)) throw new Error('Net payable must be more than zero');
  let bankAcctId = null;
  if (String(paid.parent_code || '') === '1220') {
    bankAcctId = parseInt(header.bank_acct_id, 10);
    const acctQuery = trx('sss.ssm_bank_acct')
      .where({ record_id: bankAcctId, record_status: 0, gl_code: payAccount });
    applyTenant(acctQuery, 'tenant_id', tenantId);
    const acct = await acctQuery.first();
    if (!acct) throw new Error('Select the account of this bank');
  }
  const cost = await costFields(trx, header, tenantId);
  return {
    loc, vchDate, vchType, payAccount, narration, invoiceNo, invoiceFile,
    cleaned, total, payName: paid.account_name, bankAcctId, ...cost,
  };
}

async function saveVoucher(payload = {}, tenantId, userId) {
  const header = payload.header || {};
  const who = text(userId, 30) || 'USER';
  return db.transaction(async (trx) => {
    await trx.raw('SELECT pg_advisory_xact_lock(?)', [870210]);
    const entry = await checkedEntry(header, payload.lines, tenantId, trx);
    const vchNo = await nextVchNo(trx, entry.loc, entry.vchDate, entry.vchType);
    await trx('sss.sst_exp_vch_hdr').insert({
      tenant_id: tenantId || null,
      loc_code: entry.loc,
      vch_no: vchNo,
      vch_date: entry.vchDate,
      vch_type: entry.vchType,
      pay_account: entry.payAccount,
      bank_acct_id: entry.bankAcctId,
      paid_to_id: entry.paidToId,
      cost_center: entry.costCenter,
      cost_type: entry.costType,
      cost_code: entry.costCode,
      invoice_no: entry.invoiceNo || null,
      invoice_file: entry.invoiceFile,
      narration: entry.narration || null,
      total_amt: entry.total,
      created_by: who,
    });
    await writeLines(trx, entry.loc, vchNo, entry.vchDate, entry.cleaned);
    return { vch_no: vchNo, loc_code: entry.loc, vch_date: entry.vchDate, total_amt: entry.total };
  });
}

async function updateVoucher(vchNo, payload = {}, tenantId, userId) {
  const no = text(vchNo, 12).toUpperCase();
  const who = text(userId, 30) || 'USER';
  return db.transaction(async (trx) => {
    const query = trx('sss.sst_exp_vch_hdr').whereRaw('UPPER(TRIM(vch_no::text)) = ?', [no]);
    applyTenant(query, 'tenant_id', tenantId);
    const current = await query.first();
    if (!current) throw new Error(`Voucher ${no} was not found`);
    if (String(current.cancel_flag || '').trim()) throw new Error(`Voucher ${no} is cancelled`);
    const header = { ...(payload.header || {}), loc_code: current.loc_code };
    const entry = await checkedEntry(header, payload.lines, tenantId, trx);
    if (entry.loc !== locOf(current.loc_code)) throw new Error('Voucher branch cannot be changed');
    await trx('sss.sst_exp_vch_hdr').where({ record_id: current.record_id }).update({
      vch_date: entry.vchDate,
      vch_type: entry.vchType,
      pay_account: entry.payAccount,
      bank_acct_id: entry.bankAcctId,
      paid_to_id: entry.paidToId,
      cost_center: entry.costCenter,
      cost_type: entry.costType,
      cost_code: entry.costCode,
      invoice_no: entry.invoiceNo || null,
      invoice_file: entry.invoiceFile,
      narration: entry.narration || null,
      total_amt: entry.total,
      modified_by: who,
      modified_on: trx.fn.now(),
    });
    await writeLines(trx, entry.loc, current.vch_no, entry.vchDate, entry.cleaned);
    return { vch_no: current.vch_no, loc_code: entry.loc, vch_date: entry.vchDate, total_amt: entry.total };
  });
}

module.exports = {
  accountsFor,
  lookups,
  listVouchers,
  getOne,
  saveVoucher,
  updateVoucher,
};
