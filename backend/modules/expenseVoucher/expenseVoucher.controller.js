const db = require('../../config/db');
const { applyTenant } = require('../../utils/tenantScope');

const text = (v, max) => String(v ?? '').trim().slice(0, max);
const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (n) => Math.round((num(n) + Number.EPSILON) * 100) / 100;
const locOf = (v) => text(v, 10).toUpperCase();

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
  return Boolean(account)
    && !account.is_group
    && String(account.classification || '').toUpperCase() === 'EXPENSE';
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
    expense: rows.filter(isExpenseAccount).map((row) => ({
      account_code: row.account_code,
      account_name: row.account_name,
      expense_type: row.expense_type,
    })),
  };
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

function cleanLines(lines) {
  return (Array.isArray(lines) ? lines : [])
    .map((line) => ({
      account_code: text(line.account_code, 20),
      particulars: text(line.particulars, 200),
      amount: round2(line.amount),
    }))
    .filter((line) => line.account_code || line.amount > 0 || line.particulars);
}

async function nextVchNo(trx, loc, dateStr) {
  const loc4 = loc.replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(4, 'X');
  const prefix = `EV${fySuffix(dateStr)}${loc4}`;
  const row = await trx('sss.sst_exp_vch_hdr')
    .whereRaw('UPPER(TRIM(loc_code::text)) = ?', [loc])
    .andWhereRaw('vch_no LIKE ?', [`${prefix}%`])
    .max({ vch_no: 'vch_no' })
    .first();
  const last = String(row?.vch_no || '');
  const seq = parseInt(last.slice(prefix.length), 10);
  const next = Number.isFinite(seq) ? seq + 1 : 1;
  if (next > 9999) throw new Error('Expense voucher series for this year is full');
  const vchNo = `${prefix}${String(next).padStart(4, '0')}`;
  if (vchNo.length > 12) throw new Error('Voucher number cannot exceed 12 characters');
  return vchNo;
}

async function listVouchers({ loc_code, tenant_id }) {
  const query = db('sss.sst_exp_vch_hdr as h')
    .leftJoin('sss.ssm_account_master as a', 'a.account_code', 'h.pay_account')
    .select(
      'h.vch_no',
      'h.loc_code',
      db.raw(`to_char(h.vch_date, 'YYYY-MM-DD') as vch_date`),
      'h.pay_account',
      'a.account_name as pay_account_name',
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
    .select('d.sr_no', 'd.account_code', 'a.account_name', 'd.particulars', 'd.amount')
    .whereRaw('UPPER(TRIM(d.loc_code::text)) = ?', [locOf(header.loc_code)])
    .andWhere('d.vch_no', header.vch_no)
    .orderBy('d.sr_no');
  return {
    header: {
      ...header,
      vch_date: isoDate(header.vch_date),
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
    account_code: line.account_code,
    particulars: line.particulars || null,
    amount: line.amount,
  })));
}

async function checkedEntry(header, lines, tenantId, trx) {
  const loc = locOf(header.loc_code);
  const vchDate = text(header.vch_date, 10);
  const payAccount = text(header.pay_account, 20);
  const narration = text(header.narration, 500);
  if (!loc) throw new Error('Branch is required');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(vchDate)) throw new Error('Voucher date is required');
  if (vchDate > todayIso()) throw new Error('Voucher date cannot be in the future');
  const cleaned = cleanLines(lines);
  if (!cleaned.length) throw new Error('Enter at least one expense line');
  const map = await accountMap(trx, [payAccount, ...cleaned.map((line) => line.account_code)], tenantId);
  const paid = map.get(payAccount);
  if (!isCreditAccount(paid)) throw new Error('Paid from must be Cash in Hand, a Bank account, or Create Liability');
  cleaned.forEach((line) => {
    if (!line.account_code) throw new Error('Select an expense account on every line');
    if (!(line.amount > 0)) throw new Error(`Enter the amount for ${line.account_code}`);
    const account = map.get(line.account_code);
    if (!isExpenseAccount(account)) throw new Error(`${line.account_code} is not an expense account`);
  });
  const total = round2(cleaned.reduce((sum, line) => sum + line.amount, 0));
  if (!(total > 0)) throw new Error('Voucher total must be more than zero');
  let bankAcctId = null;
  if (String(paid.parent_code || '') === '1220') {
    bankAcctId = parseInt(header.bank_acct_id, 10);
    const acctQuery = trx('sss.ssm_bank_acct')
      .where({ record_id: bankAcctId, record_status: 0, gl_code: payAccount });
    applyTenant(acctQuery, 'tenant_id', tenantId);
    const acct = await acctQuery.first();
    if (!acct) throw new Error('Select the account of this bank');
  }
  return { loc, vchDate, payAccount, narration, cleaned, total, payName: paid.account_name, bankAcctId };
}

async function saveVoucher(payload = {}, tenantId, userId) {
  const header = payload.header || {};
  const who = text(userId, 30) || 'USER';
  return db.transaction(async (trx) => {
    await trx.raw('SELECT pg_advisory_xact_lock(?)', [870210]);
    const entry = await checkedEntry(header, payload.lines, tenantId, trx);
    const vchNo = await nextVchNo(trx, entry.loc, entry.vchDate);
    await trx('sss.sst_exp_vch_hdr').insert({
      tenant_id: tenantId || null,
      loc_code: entry.loc,
      vch_no: vchNo,
      vch_date: entry.vchDate,
      pay_account: entry.payAccount,
      bank_acct_id: entry.bankAcctId,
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
    if (entry.loc !== locOf(current.loc_code)) throw new Error('Branch cannot be changed');
    await trx('sss.sst_exp_vch_hdr').where({ record_id: current.record_id }).update({
      vch_date: entry.vchDate,
      pay_account: entry.payAccount,
      bank_acct_id: entry.bankAcctId,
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
  listVouchers,
  getOne,
  saveVoucher,
  updateVoucher,
};
