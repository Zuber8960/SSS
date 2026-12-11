const express = require('express');
const router = express.Router();
const BankAccount = require('./bankAccount.controller');

const who = (req) => req.user?.user_code || req.user?.username || req.user?.user_id || null;

router.get('/banks', async (req, res) => {
  try {
    const data = await BankAccount.listBanks();
    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/', async (req, res) => {
  try {
    const data = await BankAccount.listAccounts(req.tenant_id);
    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const data = await BankAccount.saveAccount(req.body, req.tenant_id, who(req));
    res.status(201).json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

module.exports = router;
