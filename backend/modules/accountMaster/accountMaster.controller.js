const db = require('../../config/db');

const CLASS_BY_STATEMENT = {
  BS: ['ASSET', 'LIABILITY'],
  PL: ['INCOME', 'EXPENSE'],
};

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function cleanText(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

function asInt(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isInteger(number) ? number : null;
}

function visible(query, tenantId) {
  query.where('record_status', 0).where(function scope() {
    this.whereNull('tenant_id');
    if (tenantId) this.orWhere('tenant_id', tenantId);
  });
  return query;
}

function bandOf(classification, expenseType) {
  if (classification === 'ASSET') return [1000, 1999];
  if (classification === 'LIABILITY') return [2000, 2999];
  if (classification === 'INCOME') return [3000, 3999];
  if (classification === 'EXPENSE' && expenseType === 'INDIRECT') return [5000, 5999];
  return [4000, 4999];
}

function nextAccountCode({ parentCode, classification, expenseType, rows }) {
  const used = new Set(
    rows
      .map((row) => String(row.account_code || '').trim())
      .filter((code) => /^\d+$/.test(code))
      .map(Number)
  );
  const take = (start, step) => {
    let code = start;
    while (used.has(code)) code += step;
    return String(code);
  };

  if (parentCode && /^\d+$/.test(String(parentCode))) {
    const parent = Number(parentCode);
    const siblings = rows
      .filter((row) => String(row.parent_code || '') === String(parentCode))
      .map((row) => Number(row.account_code))
      .filter((code) => Number.isFinite(code));
    const maxSibling = siblings.length ? Math.max(...siblings) : parent;
    const start = Math.ceil((maxSibling + 1) / 10) * 10;
    return take(start <= parent ? parent + 10 : start, 10);
  }

  const [low, high] = bandOf(classification, expenseType);
  const inBand = [...used].filter((code) => code >= low && code <= high);
  const maxCode = inBand.length ? Math.max(...inBand) : low - 100;
  const start = Math.ceil((maxCode + 1) / 100) * 100;
  if (start > high) return take(high + 1, 1);
  return take(start, 100);
}

function normalize(body) {
  const statementType = String(body.statement_type || '').trim().toUpperCase();
  const classification = String(body.classification || '').trim().toUpperCase();
  const isGroup = body.is_group === true || body.is_group === 'true' || body.is_group === 'Y' || body.is_group === 1;
  let expenseType = String(body.expense_type || '').trim().toUpperCase();

  if (!['BS', 'PL'].includes(statementType)) fail('Choose Balance Sheet or Profit and Loss');
  if (!CLASS_BY_STATEMENT[statementType].includes(classification)) {
    fail('That nature does not belong on the selected statement');
  }
  if (classification === 'EXPENSE') {
    if (!['DIRECT', 'INDIRECT'].includes(expenseType)) fail('Mark the expense as Direct or Indirect');
  } else {
    expenseType = null;
  }

  const accountCode = cleanText(body.account_code, 20).toUpperCase();
  const accountName = cleanText(body.account_name, 200);
  const accountGroup = cleanText(body.account_group, 80);
  const parentCode = cleanText(body.parent_code, 20) || null;
  if (!accountName) fail('Account name is required');
  if (!accountCode) fail('Account code is required');
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(accountCode)) {
    fail('Account code can use letters, numbers, and . _ / -');
  }

  return {
    statement_type: statementType,
    classification,
    is_group: isGroup,
    expense_type: expenseType,
    account_code: accountCode,
    account_name: accountName,
    account_group: accountGroup,
    parent_code: parentCode,
  };
}

async function loadVisible(executor, tenantId) {
  return visible(executor('sss.ssm_account_master'), tenantId);
}

async function findByCode(executor, code, tenantId) {
  if (!code) return null;
  return visible(executor('sss.ssm_account_master').where({ account_code: code }), tenantId)
    .orderByRaw('tenant_id NULLS FIRST')
    .first();
}

function sameBooks(parent, account) {
  if (!parent) return false;
  if (parent.statement_type !== account.statement_type) return false;
  if (parent.classification !== account.classification) return false;
  if (account.classification === 'EXPENSE' && parent.expense_type !== account.expense_type) return false;
  return true;
}

async function assertParent(executor, account, tenantId, selfCode) {
  if (!account.is_group && !account.parent_code) fail('Choose the group this account belongs to');
  if (!account.parent_code) {
    if (!account.account_group) account.account_group = account.account_name;
    return account;
  }
  if (selfCode && account.parent_code === selfCode) fail('An account cannot sit under itself');

  const parent = await findByCode(executor, account.parent_code, tenantId);
  if (!parent || !parent.is_group) fail('Parent must be an account group');
  if (!sameBooks(parent, account)) {
    fail('Parent group must be on the same statement, nature, and expense type');
  }

  let cursor = parent.parent_code;
  const seen = new Set([parent.account_code]);
  while (cursor) {
    if (selfCode && cursor === selfCode) fail('A group cannot sit under one of its own accounts');
    if (seen.has(cursor)) break;
    seen.add(cursor);
    const next = await findByCode(executor, cursor, tenantId);
    cursor = next?.parent_code || null;
  }

  if (!account.is_group) account.account_group = parent.account_group;
  else if (!account.account_group) account.account_group = account.account_name;
  return account;
}

async function codeTaken(executor, code, tenantId, exceptRecId) {
  const query = visible(executor('sss.ssm_account_master').where({ account_code: code }), tenantId);
  if (exceptRecId) query.whereNot('rec_id', exceptRecId);
  const row = await query.first();
  return Boolean(row);
}

function actor(req) {
  return {
    user: cleanText(req.user?.userId || req.user?.userName || 'SYSTEM', 50) || 'SYSTEM',
    branch: cleanText(req.loc_code, 20) || null,
    tenantId: asInt(req.tenant_id),
    companyCode: asInt(req.company_code),
  };
}

module.exports = {
  async list(tenantId) {
    const rows = await loadVisible(db, asInt(tenantId));
    rows.sort((left, right) => {
      const leftCode = Number(left.account_code);
      const rightCode = Number(right.account_code);
      if (Number.isFinite(leftCode) && Number.isFinite(rightCode) && leftCode !== rightCode) return leftCode - rightCode;
      return String(left.account_code).localeCompare(String(right.account_code));
    });
    return rows;
  },

  async suggestCode(query, tenantId) {
    const rows = await loadVisible(db, asInt(tenantId));
    const classification = String(query.classification || 'EXPENSE').trim().toUpperCase();
    const expenseType = classification === 'EXPENSE'
      ? String(query.expense_type || 'DIRECT').trim().toUpperCase()
      : null;
    return nextAccountCode({
      parentCode: cleanText(query.parent_code, 20) || null,
      classification,
      expenseType,
      rows,
    });
  },

  async create(body, req) {
    const who = actor(req);
    return db.transaction(async (trx) => {
      const account = await assertParent(trx, normalize(body), who.tenantId, null);
      if (await codeTaken(trx, account.account_code, who.tenantId)) {
        fail(`Account code ${account.account_code} is already in use`);
      }
      const now = new Date();
      const inserted = await trx('sss.ssm_account_master')
        .insert({
          ...account,
          tenant_id: who.tenantId,
          company_code: who.companyCode,
          record_status: 0,
          aud_user: who.user,
          aud_branch: who.branch,
          aud_date: now,
          created_by: who.user,
          created_on: now,
        })
        .returning('*');
      return inserted[0];
    });
  },

  async update(recId, body, req) {
    const who = actor(req);
    return db.transaction(async (trx) => {
      const current = await visible(trx('sss.ssm_account_master').where({ rec_id: recId }), who.tenantId).first();
      if (!current) return null;

      const account = await assertParent(trx, normalize(body), who.tenantId, current.account_code);
      if (await codeTaken(trx, account.account_code, who.tenantId, current.rec_id)) {
        fail(`Account code ${account.account_code} is already in use`);
      }

      const children = await visible(
        trx('sss.ssm_account_master').where({ parent_code: current.account_code }),
        who.tenantId
      );
      if (children.length && !account.is_group) {
        fail('This group has accounts under it, so it has to stay a group');
      }
      if (children.length && (
        account.statement_type !== current.statement_type
        || account.classification !== current.classification
        || account.expense_type !== current.expense_type
      )) {
        fail('This group has accounts under it. Their statement and nature stay with the group');
      }

      const now = new Date();
      const updated = await trx('sss.ssm_account_master')
        .where({ rec_id: current.rec_id })
        .update({
          ...account,
          aud_user: who.user,
          aud_branch: who.branch,
          aud_date: now,
          modified_by: who.user,
          modified_on: now,
        })
        .returning('*');

      if (children.length && (account.account_code !== current.account_code || account.account_group !== current.account_group)) {
        await visible(
          trx('sss.ssm_account_master').where({ parent_code: current.account_code }),
          who.tenantId
        ).update({
          parent_code: account.account_code,
          account_group: trx.raw(
            'CASE WHEN account_group = ? THEN ? ELSE account_group END',
            [current.account_group, account.account_group]
          ),
          aud_user: who.user,
          aud_branch: who.branch,
          aud_date: now,
          modified_by: who.user,
          modified_on: now,
        });
      }

      return updated[0];
    });
  },

  async remove(recId, req) {
    const who = actor(req);
    return db.transaction(async (trx) => {
      const current = await visible(trx('sss.ssm_account_master').where({ rec_id: recId }), who.tenantId).first();
      if (!current) return null;
      const child = await visible(
        trx('sss.ssm_account_master').where({ parent_code: current.account_code }),
        who.tenantId
      ).first();
      if (child) fail('Move or delete the accounts under this group first');
      const now = new Date();
      await trx('sss.ssm_account_master').where({ rec_id: current.rec_id }).update({
        record_status: 1,
        aud_user: who.user,
        aud_branch: who.branch,
        aud_date: now,
        modified_by: who.user,
        modified_on: now,
      });
      return true;
    });
  },
};
