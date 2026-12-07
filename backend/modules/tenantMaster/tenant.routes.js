const express = require('express');
const jwt = require('jsonwebtoken');
const router = express.Router();
const TenantController = require('./tenant.controller');
const authMiddleware = require('../../middleware/authMiddleware');
const adminMiddleware = require('../../middleware/adminMiddleware');

const sendTenantError = (res, error, fallback) => {
  if (error.status) {
    return res.status(error.status).json({ success: false, message: error.message });
  }
  if (error.code === '23505') {
    return res.status(409).json({
      success: false,
      message: 'A tenant with this login user id or tenant code already exists',
    });
  }
  console.error(fallback, error);
  return res.status(500).json({ success: false, message: fallback });
};

/**
 * GET /
 * Returns all active tenants with their config values.
 * No auth required — used to populate tenant selection on the login screen.
 */
router.get('/', async (req, res) => {
  try {
    const tenants = await TenantController.getAllTenants();
    res.status(200).json({
      success: true,
      data: tenants
    });
  } catch (error) {
    console.error('Get tenants error:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching tenants'
    });
  }
});

/**
 * POST /login
 * Body: { userId, password }
 * Authenticates a tenant and returns tenant identity + full config JSONB.
 * No auth required — this is the pre-login endpoint.
 */
router.post('/login', async (req, res) => {
  try {
    const { userId, password } = req.body;

    if (!userId || !password) {
      return res.status(400).json({
        success: false,
        message: 'userId and password are required'
      });
    }

    const result = await TenantController.authenticateTenant(userId, password);

    if (!result) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      });
    }

    const { tenant, config_value } = result;

    const secret = process.env.JWT_SECRET || 'your_jwt_secret_key';
    const tenantToken = jwt.sign(
      {
        tenantCode: tenant.tenant_code,
        tenant_id: tenant.rec_id,
        company_code: tenant.company_code ?? tenant.rec_id,
      },
      secret,
      { expiresIn: '1h' }
    );

    return res.status(200).json({
      success: true,
      tenantCode: tenant.tenant_code,
      tenantSlug: config_value ? config_value.tenant_slug : null,
      config: config_value,
      tenantToken
    });
  } catch (error) {
    console.error('Tenant login error:', error);
    res.status(500).json({
      success: false,
      message: 'Error during tenant authentication'
    });
  }
});

router.get('/manage', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const tenants = await TenantController.listTenants();
    res.status(200).json({ success: true, data: tenants });
  } catch (error) {
    sendTenantError(res, error, 'Error fetching tenants');
  }
});

router.post('/manage', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const tenant = await TenantController.createTenant(req.body, req.user.userId);
    res.status(201).json({ success: true, message: 'Tenant created successfully', data: tenant });
  } catch (error) {
    sendTenantError(res, error, 'Error creating tenant');
  }
});

router.put('/manage/:recId', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const tenant = await TenantController.updateTenant(req.params.recId, req.body, req.user.userId);
    res.status(200).json({ success: true, message: 'Tenant updated successfully', data: tenant });
  } catch (error) {
    sendTenantError(res, error, 'Error updating tenant');
  }
});

router.delete('/manage/:recId', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    await TenantController.deleteTenant(req.params.recId, req.user.userId);
    res.status(200).json({ success: true, message: 'Tenant deleted successfully' });
  } catch (error) {
    sendTenantError(res, error, 'Error deleting tenant');
  }
});

module.exports = router;
