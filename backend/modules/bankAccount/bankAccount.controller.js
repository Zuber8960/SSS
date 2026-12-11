const db = require('../../config/db');
const { applyTenant } = require('../../utils/tenantScope');

const text = (v, max) => String(v ?? '').trim().slice(0, max);
const ACCOUNT_TYPES = ['Current', 'Saving'];

const GL_CANDIDATES = [
  ...Array.from({ length: 9 }, (_, i) => String(1221 + i)),
  ...Array.from({ length: 9 }, (_, i) => String(1410 + i * 10)),
  ...Array.from({ length: 9 }, (_, i) => String(1510 + i * 10)),
];

async function listBanks() {
  return db('sss.ssm_bank_master')
    .select('rec_id', 'bank_name')
    .where({ is_active: true })
    .orderBy('bank_name');
}

async function listAccounts(tenantId) {
  const query = db('sss.ssm_bank_acct')
    .select('record_id', 'bank_name', 'account_no', 'account_type', 'account_name', 'branch_name', 'ifsc', 'gl_code')
    .where({ record_status: 0 })
    .orderBy(['gl_code', 'bank_name', 'account_no']);
  applyTenant(query, 'tenant_id', tenantId);
  return query;
}

async function nextGlCode(trx) {
  const rows = await trx('sss.ssm_account_master')
    .select('account_code')
    .where({ record_status: 0 });
  const used = new Set(rows.map((row) => String(row.account_code)));
  const code = GL_CANDIDATES.find((item) => !used.has(item));
  if (!code) throw new Error('No account code is left for a new bank');
  return code;
}

async function glForBank(trx, bankName, tenantId, user) {
  const existing = await trx('sss.ssm_bank_acct')
    .where({ record_status: 0 })
    .andWhereRaw('UPPER(TRIM(bank_name)) = ?', [bankName.toUpperCase()])
    .modify((query) => applyTenant(query, 'tenant_id', tenantId))
    .first();
  if (existing?.gl_code) return existing.gl_code;

  const code = await nextGlCode(trx);
  await trx('sss.ssm_account_master').insert({
    tenant_id: tenantId || null,
    account_code: code,
    account_name: bankName,
    account_group: 'Current Assets',
    parent_code: '1220',
    is_group: false,
    statement_type: 'BS',
    classification: 'ASSET',
    expense_type: null,
    record_status: 0,
    aud_user: user,
    created_by: user,
  });
  return code;
}

async function saveAccount(payload = {}, tenantId, userId) {
  const bankName = text(payload.bank_name, 120);
  const accountNo = text(payload.account_no, 40);
  const accountType = ACCOUNT_TYPES.find((item) => item.toLowerCase() === text(payload.account_type, 20).toLowerCase());
  const branchName = text(payload.branch_name, 120);
  const ifsc = text(payload.ifsc, 20).toUpperCase();
  const who = text(userId, 30) || 'USER';
  if (!bankName) throw new Error('Select the bank');
  if (!accountType) throw new Error('Select the account type');
  if (!accountNo) throw new Error('Account number is required');
  if (!branchName) throw new Error('Branch name is required');

  const bank = await db('sss.ssm_bank_master')
    .where({ is_active: true })
    .andWhereRaw('UPPER(TRIM(bank_name)) = ?', [bankName.toUpperCase()])
    .first();
  if (!bank) throw new Error('Select a bank from the bank list');

  return db.transaction(async (trx) => {
    await trx.raw('SELECT pg_advisory_xact_lock(?)', [870211]);
    const duplicate = await trx('sss.ssm_bank_acct')
      .where({ record_status: 0 })
      .andWhereRaw('UPPER(TRIM(bank_name)) = ?', [bank.bank_name.toUpperCase()])
      .andWhereRaw('UPPER(TRIM(account_no)) = ?', [accountNo.toUpperCase()])
      .modify((query) => applyTenant(query, 'tenant_id', tenantId))
      .first();
    if (duplicate) throw new Error('This bank account is already saved');
    const glCode = await glForBank(trx, bank.bank_name, tenantId, who);
    const [row] = await trx('sss.ssm_bank_acct').insert({
      tenant_id: tenantId || null,
      bank_name: bank.bank_name,
      account_no: accountNo,
      account_type: accountType,
      account_name: accountType,
      branch_name: branchName,
      ifsc: ifsc || null,
      gl_code: glCode,
      record_status: 0,
      created_by: who,
    }).returning(['record_id', 'bank_name', 'account_no', 'account_type', 'account_name', 'branch_name', 'ifsc', 'gl_code']);
    return row;
  });
}

module.exports = {
  listBanks,
  listAccounts,
  saveAccount,
};
