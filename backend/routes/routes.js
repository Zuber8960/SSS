// const r=require('express').Router(); r.post('/login',(req,res)=>res.json({success:true})); module.exports=r;
const express = require('express');
const jwt = require('jsonwebtoken');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const { applyTenant } = require('../utils/tenantScope');
const publicRoutes = require('./public');
const userRoutes = require("../modules/userMaster/user.routes");
const locationMasterRoutes = require("../modules/locationMaster/locationMaster.routes");
const companyMasterRoutes = require("../modules/companyMaster/companyMaster.routes");
const divisionMasterRoutes = require("../modules/divisionMaster/divisionMaster.routes");
const accountMasterRoutes = require("../modules/accountMaster/accountMaster.routes");
const businessPartnerRoutes = require("../modules/businessPartner/businessPartner.routes");
const docketRoutes = require("../modules/docket/dcoket.routes");
const roleRoutes = require("../modules/roleMaster/role.routes");
const menuRoutes = require("../modules/menuMaster/menu.routes");
const userRoleRoutes = require("../modules/userRole/userRole.routes");
const roleMenuRoutes = require("../modules/roleMenu/roleMenu.routes");
const tenantRoutes = require("../modules/tenantMaster/tenant.routes");
const UserController = require('../modules/userMaster/user.controller');
const TenantController = require('../modules/tenantMaster/tenant.controller');
const manifestRoutes = require("../modules/manifest/manifest.routes");
const lorryMasterRoutes = require("../modules/lorryMaster/lorryMaster.routes");
const lorryOwnerVehicleRoutes = require("../modules/lorryOwnerVehicle/lorryOwnerVehicle.routes");
const hireVoucherRoutes = require("../modules/hireVoucher/hireVoucher.routes");
const materialGroupRoutes = require("../modules/materialGroup/materialGroup.routes");
const deliveryNoteRoutes = require("../modules/deliveryNote/deliveryNote.routes");
const customerBillRoutes = require("../modules/customerBill/customerBill.routes");
const moneyReceiptRoutes = require("../modules/moneyReceipt/moneyReceipt.routes");
const billAdjustmentRoutes = require("../modules/billAdjustment/billAdjustment.routes");
const creditNoteRoutes = require("../modules/creditNote/creditNote.routes");
const expenseVoucherRoutes = require("../modules/expenseVoucher/expenseVoucher.routes");
const bankAccountRoutes = require("../modules/bankAccount/bankAccount.routes");
const customerMisRoutes = require("../modules/customerMis/customerMis.routes");
const cnsRoutes = require("../modules/manifest/cns.routes");
const dashboardRoutes = require("../modules/dashboard/dashboard.routes");
const pincodeMasterRoutes = require("../modules/pincodeMaster/pincodeMaster.routes");
const zoneMasterRoutes = require("../modules/zoneMaster/zoneMaster.routes");
const zoneTownRoutes = require("../modules/zoneTown/zoneTown.routes");
const itemMasterRoutes = require("../modules/itemMaster/itemMaster.routes");
const itemGroupMasterRoutes = require("../modules/itemGroupMaster/itemGroupMaster.routes");
const itemSuppMasterRoutes = require("../modules/itemSuppMaster/itemSuppMaster.routes");
const billSubmissionRoutes = require("../modules/billSubmission/billSubmission.routes");
const jobCardRoutes = require("../modules/jobCard/jobCard.routes");
const jobApprovalRoutes = require("../modules/jobApproval/jobApproval.routes");
const vehicleTypeRoutes = require("../modules/vehicleType/vehicleType.routes");
const docketPreAllocRoutes = require("../modules/docketPreAlloc/docketPreAlloc.routes");
const aiRoutes = require("../modules/ai/ai.routes");
const LocationMasterController = require('../modules/locationMaster/locationMaster.controller');
const DocketController = require('../modules/docket/docket.controller');
const ManifestController = require('../modules/manifest/manifest.controller');
const { getStatesWithCities } = require("../common/commonCache");
const axios = require('axios');
const db = require('../config/db');
/* ================= PUBLIC ROUTES ================= */
router.use('/public', publicRoutes);

/* ================= LOGIN ================= */

router.post('/login', async (req, res) => {
  try {
    const { userId, password, tenantToken, loc_id, division_code } = req.body;

    if (!userId || !password) {
      return res.status(400).json({
        success: false,
        message: 'User ID and password are required'
      });
    }

    let tenant_id = null, locId, divisionId, company_code = null;
    if (tenantToken) {
      const secret = process.env.JWT_SECRET || 'your_jwt_secret_key';
      const decoded = jwt.verify(tenantToken, secret);
      tenant_id = decoded.tenant_id ?? null;
      company_code = decoded.company_code ?? null;
    }

    const user = await UserController.authenticateUser(userId, password, tenant_id, loc_id);
    if (user && user.success === false) {
      return res.status(401).json({
        success: false,
        message: user.message
      });
    }


    if (user) {
      let query = db('sss.ssm_location')
        .where({ tenant_id: user.tenant_id })
        .orderBy('record_id', 'asc')
        .select('loc_id')
        .first();
      query.where({ loc_code: loc_id });
      const locRow = await query;
      locId = locRow?.loc_id || '000';
      divisionId = division_code > 0 ? division_code : (user.division_code || '0');
      if (!company_code && user.tenant_id) {
        const tenantRow = await db('sss.ssm_tenant_master')
          .select('company_code')
          .where({ rec_id: user.tenant_id })
          .first();
        company_code = tenantRow?.company_code ?? user.tenant_id;
      }

      const secret = process.env.JWT_SECRET || 'your_jwt_secret_key';
      const token = jwt.sign(
        {
          recId: user.rec_id,
          userId: user.user_id,
          userName: user.user_name,
          isAdmin: user.is_admin,
          tenant_id: user.tenant_id,
          company_code: company_code ?? user.tenant_id,
          division_code: division_code || user.division_code || divisionId,
          locId,
          divisionId,
          loc_code: loc_id,
        },
        secret,
        { expiresIn: '24h' }
      );

      const authGet = await axios.get(
        'https://api.whitebooks.in/ewaybillapi/v1.03/authenticate',
        {
          params: {
            email: process.env.email,
            username: 'cargoyaan1_API_HAR',
            password: 'CYsss@221274',
          },
          headers: {
            accept: '*/*',
            ip_address: process.env.IP_ADDRESS,
            client_id: process.env.client_id,
            client_secret: process.env.client_secret,
            gstin: process.env.GSTIN,
          },
        }
      );

      console.log(authGet);

      return res.status(200).json({
        success: true,
        message: 'Login successful',
        token: token,
        user: {
          rec_id: user.rec_id,
          user_id: user.user_id,
          user_name: user.user_name,
          email_id: user.email_id,
          mobile_no: user.mobile_no,
          is_admin: user.is_admin,
          tenant_id: user.tenant_id,
          company_code: company_code ?? user.tenant_id,
          division_code: division_code || user.division_code || divisionId,
          loc_code: loc_id,
        }
      });
    } else {
      return res.status(401).json({
        success: false,
        message: 'Invalid User ID or Password'
      });
    }
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error during login'
    });
  }
});

const branchCodeOf = (value) => String(value || '').trim().toUpperCase();

const allowedBranchCodes = (user) => {
  const codes = [user?.loc_code, user?.loc_code_1, user?.loc_code_2, user?.loc_code_3, user?.loc_code_4, user?.loc_code_5];
  return [...new Set(codes.map(branchCodeOf).filter(Boolean))];
};

const loadSessionBranches = async (user) => {
  const isAdmin = String(user?.is_admin || '').toUpperCase() === 'Y';
  const allowed = allowedBranchCodes(user);
  const base = () => {
    const query = db('sss.ssm_location').select('loc_code', 'loc_name', 'loc_id');
    if (user?.tenant_id) applyTenant(query, 'tenant_id', user.tenant_id);
    return query;
  };
  let query = base();
  if (!isAdmin && allowed.length) {
    query = query.whereRaw(
      `UPPER(TRIM(loc_code)) IN (${allowed.map(() => '?').join(',')})`,
      allowed
    );
  }
  let rows = (!isAdmin && !allowed.length) ? [] : await query.orderBy('loc_code');
  if (!rows.length && allowed.length) {
    rows = await base()
      .whereRaw(`UPPER(TRIM(loc_code)) IN (${allowed.map(() => '?').join(',')})`, allowed)
      .orderBy('loc_code');
  }
  const seen = new Set();
  return rows.filter((row) => {
    const code = branchCodeOf(row.loc_code);
    if (!code || seen.has(code)) return false;
    seen.add(code);
    return true;
  });
};

router.get('/session/branches', authMiddleware, async (req, res) => {
  try {
    const user = await db('sss.ssm_user').where({ rec_id: req.user.recId, record_status: 0 }).first();
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    const data = await loadSessionBranches(user);
    return res.json({ success: true, current: req.loc_code, data });
  } catch (error) {
    console.error('Session branches error:', error);
    return res.status(500).json({ success: false, message: 'Could not load branches' });
  }
});

router.post('/session/branch', authMiddleware, async (req, res) => {
  try {
    const locCode = String(req.body?.loc_code || '').trim();
    if (!locCode) {
      return res.status(400).json({ success: false, message: 'Branch is required' });
    }
    const user = await db('sss.ssm_user').where({ rec_id: req.user.recId, record_status: 0 }).first();
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    const isAdmin = String(user.is_admin || '').toUpperCase() === 'Y';
    const allowed = allowedBranchCodes(user);
    if (!isAdmin && allowed.length && !allowed.includes(branchCodeOf(locCode))) {
      return res.status(403).json({ success: false, message: 'You are not allowed to use this branch' });
    }
    const branches = await loadSessionBranches(user);
    const match = branches.find((row) => branchCodeOf(row.loc_code) === branchCodeOf(locCode));
    if (!match && !isAdmin) {
      return res.status(403).json({ success: false, message: 'You are not allowed to use this branch' });
    }
    const locQuery = db('sss.ssm_location')
      .whereRaw('UPPER(TRIM(loc_code)) = ?', [branchCodeOf(locCode)]);
    if (user?.tenant_id) applyTenant(locQuery, 'tenant_id', user.tenant_id);
    const locRow = match || await locQuery.first();
    if (!locRow) {
      return res.status(404).json({ success: false, message: 'Branch not found' });
    }
    const secret = process.env.JWT_SECRET || 'your_jwt_secret_key';
    const token = jwt.sign(
      {
        recId: req.user.recId,
        userId: req.user.userId,
        userName: req.user.userName,
        isAdmin: req.user.isAdmin,
        tenant_id: req.user.tenant_id,
        company_code: req.user.company_code,
        division_code: req.user.division_code,
        locId: locRow.loc_id || req.user.locId || '000',
        divisionId: req.user.divisionId,
        loc_code: locRow.loc_code,
      },
      secret,
      { expiresIn: '24h' }
    );
    return res.json({
      success: true,
      token,
      loc_code: locRow.loc_code,
      loc_name: locRow.loc_name || '',
    });
  } catch (error) {
    console.error('Session branch error:', error);
    return res.status(500).json({ success: false, message: 'Could not change the branch' });
  }
});

/* ================= RESET PASSWORD ================= */

router.post('/reset-password', async (req, res) => {
  try {
    const { user_id, email_id, mobile_no, new_password } = req.body;
    console.log('Reset password request:', { user_id, email_id, mobile_no });

    if (!user_id || !email_id || !mobile_no || !new_password) {
      return res.status(400).json({
        success: false,
        message: 'User ID, Email, Mobile No, and New Password are required'
      });
    }

    const { err, user } = await UserController.getUserByCredentials(user_id, email_id, mobile_no);
    if (err.msg) {
      return res.status(400).json({
        success: false,
        message: err.msg
      });
    }

    await UserController.updateUserPassword(user.rec_id, new_password);

    res.status(200).json({
      success: true,
      message: 'Password reset successfully'
    });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({
      success: false,
      message: 'Error resetting password'
    });
  }
});

/* ================= CHANGE PASSWORD ================= */

router.post('/change-password', async (req, res) => {
  try {
    const { user_id, current_password, new_password, tenantToken } = req.body;

    if (!user_id || !current_password || !new_password) {
      return res.status(400).json({
        success: false,
        message: 'User ID, current password and new password are required'
      });
    }

    // Scope the lookup to the verified tenant when a tenant token is present
    let tenant_id = null;
    if (tenantToken) {
      try {
        const secret = process.env.JWT_SECRET || 'your_jwt_secret_key';
        tenant_id = jwt.verify(tenantToken, secret).tenant_id ?? null;
      } catch {
        tenant_id = null;
      }
    }

    const user = await UserController.verifyUserPassword(user_id, current_password, tenant_id);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid User ID or current password'
      });
    }

    if (current_password === new_password) {
      return res.status(400).json({
        success: false,
        message: 'New password must be different from the current password'
      });
    }

    await UserController.updateUserPassword(user.rec_id, new_password);

    res.status(200).json({
      success: true,
      message: 'Password changed successfully'
    });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({
      success: false,
      message: 'Error changing password'
    });
  }
});

/* ================= PINCODE MASTER (read-only) ================= */

router.use('/pincodeMaster', pincodeMasterRoutes);


router.use('/tenant', tenantRoutes);
router.use('/user', authMiddleware, userRoutes);
router.use('/locationMaster', authMiddleware, locationMasterRoutes);
router.use('/companyMaster', authMiddleware, companyMasterRoutes);
router.use('/divisionMaster', authMiddleware, divisionMasterRoutes);
router.use('/accountMaster', authMiddleware, accountMasterRoutes);
router.use('/businessPartner', authMiddleware, businessPartnerRoutes);
router.use('/docket', authMiddleware, docketRoutes);
router.use('/roleMaster', authMiddleware, roleRoutes);
router.use('/menuMaster', authMiddleware, menuRoutes);
router.use('/userRole', authMiddleware, userRoleRoutes);
router.use('/roleMenu', authMiddleware, roleMenuRoutes);
router.use('/manifest', authMiddleware, manifestRoutes);
router.use('/lorryMaster', authMiddleware, lorryMasterRoutes);
router.use('/lorryOwnerVehicle', authMiddleware, lorryOwnerVehicleRoutes);
router.use('/hireVoucher', authMiddleware, hireVoucherRoutes);
router.use('/materialGroup', authMiddleware, materialGroupRoutes);
router.use('/deliveryNote', authMiddleware, deliveryNoteRoutes);
router.use('/customerBill', authMiddleware, customerBillRoutes);
router.use('/moneyReceipt', authMiddleware, moneyReceiptRoutes);
router.use('/billAdjustment', authMiddleware, billAdjustmentRoutes);
router.use('/creditNote', authMiddleware, creditNoteRoutes);
router.use('/expenseVoucher', authMiddleware, expenseVoucherRoutes);
router.use('/bankAccount', authMiddleware, bankAccountRoutes);
router.use('/customerMis', authMiddleware, customerMisRoutes);
router.use('/cns', authMiddleware, cnsRoutes);
router.use('/dashboard', authMiddleware, dashboardRoutes);
router.use('/ai', authMiddleware, aiRoutes);
router.use('/zone', authMiddleware, zoneMasterRoutes);
router.use('/zone-town', authMiddleware, zoneTownRoutes);
router.use('/itemMaster', authMiddleware, itemMasterRoutes);
router.use('/itemGroupMaster', authMiddleware, itemGroupMasterRoutes);
router.use('/itemSuppMaster', authMiddleware, itemSuppMasterRoutes);
router.use('/billSubmission', authMiddleware, billSubmissionRoutes);
router.use('/jobCard', authMiddleware, jobCardRoutes);
router.use('/jobApproval', authMiddleware, jobApprovalRoutes);
router.use('/vehicleType', authMiddleware, vehicleTypeRoutes);
router.use('/docketPreAlloc', authMiddleware, docketPreAllocRoutes);
// pincodeMaster is mounted publicly above (no req.user dependency)

router.get('/stateCity', authMiddleware, async (req, res) => {
    try {
        const data = await getStatesWithCities();
        res.status(200).json({ success: true, data });
    } catch (error) {
        console.error('StateCityMaster error:', error);
        res.status(500).json({ success: false, message: 'Error retrieving state/city data' });
    }
});

module.exports = router;
