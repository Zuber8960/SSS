const express = require('express');
const router = express.Router();
const ExpenseVoucher = require('./expenseVoucher.controller');

const who = (req) => req.user?.user_code || req.user?.username || req.user?.user_id || null;

router.get('/accounts', async (req, res) => {
  try {
    const data = await ExpenseVoucher.accountsFor(req.tenant_id);
    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/', async (req, res) => {
  try {
    const data = await ExpenseVoucher.listVouchers({
      loc_code: req.query.loc_code || null,
      tenant_id: req.tenant_id,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/:vchNo', async (req, res) => {
  try {
    const data = await ExpenseVoucher.getOne(req.params.vchNo, req.query.loc_code || null, req.tenant_id);
    if (!data) return res.status(404).json({ success: false, message: 'Voucher not found' });
    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const data = await ExpenseVoucher.saveVoucher(req.body, req.tenant_id, who(req));
    res.status(201).json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.put('/:vchNo', async (req, res) => {
  try {
    const data = await ExpenseVoucher.updateVoucher(req.params.vchNo, req.body, req.tenant_id, who(req));
    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

module.exports = router;
