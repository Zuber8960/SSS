const db = require('../../config/db');

const DEFAULT_BRAND = {
  gradient: 'linear-gradient(180deg, #8e2de2, #c850c0, #a4508b)',
  button_color: '#0052cc',
  primary_color: '#8e2de2',
};

const DEFAULT_CARDS = [
  { title: 'Secure & Reliable', body: 'Enterprise-grade security for your operations' },
  { title: 'Real-Time Analytics', body: 'Track and optimize your business performance' },
  { title: 'Unified Platform', body: 'Streamline operations across all departments' },
];

const parseConfig = (value) => {
  if (!value) return {};
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch { return {}; }
  }
  return value;
};

const slugify = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const buildConfig = (input, previousRaw = {}) => {
  const previous = parseConfig(previousRaw);
  const tenantName = String(input.tenant_name || previous.tenant_name || '').trim();
  const slug = slugify(input.tenant_slug || tenantName);
  return {
    ...previous,
    tenant_name: tenantName,
    tenant_slug: slug,
    tagline: input.tagline != null ? input.tagline : (previous.tagline || ''),
    logo_url: input.logo_url != null ? input.logo_url : (previous.logo_url || ''),
    footer_image_url: input.footer_image_url != null ? input.footer_image_url : (previous.footer_image_url || ''),
    login_url: slug ? `/${slug}/login` : (previous.login_url || ''),
    dashboard_url: previous.dashboard_url || '/dashboard',
    dateFormate: previous.dateFormate || 'DD-MON-RR',
    brand: previous.brand || DEFAULT_BRAND,
    promo_cards: previous.promo_cards || DEFAULT_CARDS,
  };
};

const mapTenant = (row) => {
  const cfg = parseConfig(row.config_value);
  return {
    rec_id: row.rec_id,
    user_id: row.user_id,
    tenant_code: row.tenant_code,
    company_code: row.company_code || '',
    tenant_name: cfg.tenant_name || '',
    tenant_slug: cfg.tenant_slug || '',
    tagline: cfg.tagline || '',
    logo_url: cfg.logo_url || '',
    footer_image_url: cfg.footer_image_url || '',
  };
};

const getAllTenants = async () => {
  return db('sss.ssm_tenant_master as t')
    .join('sss.ssm_config as c', 't.tenant_code', 'c.config_key')
    .where({ 't.record_status': 0 })
    .select('t.user_id', 't.tenant_code', 'c.config_value', 't.company_code');
};

const listTenants = async () => {
  const rows = await db('sss.ssm_tenant_master as t')
    .leftJoin('sss.ssm_config as c', 't.tenant_code', 'c.config_key')
    .where({ 't.record_status': 0 })
    .select('t.rec_id', 't.user_id', 't.tenant_code', 't.company_code', 'c.config_value')
    .orderBy('t.tenant_code', 'asc');
  return rows.map(mapTenant);
};

const createTenant = async (input, actorId) => {
  const tenantCode = String(input.tenant_code || '').trim().toUpperCase();
  const userId = Number(String(input.user_id || '').trim());
  const password = String(input.tenant_password || '');
  const tenantName = String(input.tenant_name || '').trim();
  if (!tenantCode || !Number.isInteger(userId) || userId <= 0 || !password || !tenantName) {
    const err = new Error('Tenant code, login user id, password, and tenant name are required');
    err.status = 400;
    throw err;
  }
  const config = buildConfig({ ...input, tenant_name: tenantName });
  if (!config.tenant_slug) {
    const err = new Error('Tenant name must contain letters or numbers so a login address can be created');
    err.status = 400;
    throw err;
  }

  return db.transaction(async (trx) => {
    const [tenant] = await trx('sss.ssm_tenant_master')
      .insert({
        user_id: userId,
        tenant_code: tenantCode,
        tenant_password: password,
        company_code: input.company_code || null,
        record_status: 0,
        created_by: actorId || null,
        updated_by: actorId || null,
        created_on: new Date(),
        updated_on: new Date(),
      })
      .returning(['rec_id', 'user_id', 'tenant_code', 'company_code']);

    await trx('sss.ssm_config').insert({
      config_key: tenantCode,
      config_group: 'TENANT',
      config_value: JSON.stringify(config),
      description: `${tenantName} tenant branding and settings`,
      record_status: 0,
      created_by: actorId || null,
      updated_by: actorId || null,
      created_on: new Date(),
      updated_on: new Date(),
    });

    return mapTenant({ ...tenant, config_value: config });
  });
};

const updateTenant = async (recId, input, actorId) => {
  const existing = await db('sss.ssm_tenant_master').where({ rec_id: recId, record_status: 0 }).first();
  if (!existing) {
    const err = new Error('Tenant not found');
    err.status = 404;
    throw err;
  }
  const configRow = await db('sss.ssm_config').where({ config_key: existing.tenant_code }).first();
  const previous = configRow?.config_value || {};
  const config = buildConfig(input, previous);
  const password = String(input.tenant_password || '').trim();

  return db.transaction(async (trx) => {
    const patch = {
      company_code: input.company_code || null,
      updated_by: actorId || null,
      updated_on: new Date(),
    };
    if (password) patch.tenant_password = password;
    const [tenant] = await trx('sss.ssm_tenant_master')
      .where({ rec_id: recId })
      .update(patch)
      .returning(['rec_id', 'user_id', 'tenant_code', 'company_code']);

    if (configRow) {
      await trx('sss.ssm_config').where({ rec_id: configRow.rec_id }).update({
        config_value: JSON.stringify(config),
        description: `${config.tenant_name} tenant branding and settings`,
        updated_by: actorId || null,
        updated_on: new Date(),
      });
    } else {
      await trx('sss.ssm_config').insert({
        config_key: existing.tenant_code,
        config_group: 'TENANT',
        config_value: JSON.stringify(config),
        description: `${config.tenant_name} tenant branding and settings`,
        record_status: 0,
        created_by: actorId || null,
        updated_by: actorId || null,
        created_on: new Date(),
        updated_on: new Date(),
      });
    }
    return mapTenant({ ...tenant, config_value: config });
  });
};

const deleteTenant = async (recId, actorId) => {
  const existing = await db('sss.ssm_tenant_master').where({ rec_id: recId, record_status: 0 }).first();
  if (!existing) {
    const err = new Error('Tenant not found');
    err.status = 404;
    throw err;
  }
  await db.transaction(async (trx) => {
    await trx('sss.ssm_tenant_master').where({ rec_id: recId }).update({
      record_status: 1,
      updated_by: actorId || null,
      updated_on: new Date(),
    });
    await trx('sss.ssm_config').where({ config_key: existing.tenant_code }).update({
      record_status: 1,
      updated_by: actorId || null,
      updated_on: new Date(),
    });
  });
};

const authenticateTenant = async (userId, password) => {
  try {
    const tenant = await db('sss.ssm_tenant_master')
      .where({
        user_id: userId,
        tenant_password: password,
        record_status: 0
      })
      .first();

    if (!tenant) {  
      return null;
    }

    const config = await db('sss.ssm_config')
      .where({ config_key: tenant.tenant_code })
      .select('config_value')
      .first();

    return {
      tenant,
      config_value: config ? config.config_value : null
    };
  } catch (error) {
    console.error('Tenant authentication error:', error);
    throw error;
  }
};

module.exports = {
  getAllTenants,
  authenticateTenant,
  listTenants,
  createTenant,
  updateTenant,
  deleteTenant,
};
