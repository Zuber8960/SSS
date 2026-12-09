const express = require('express');
const router = express.Router();
const AccountMaster = require('./accountMaster.controller');

function sendError(res, error, fallback) {
  const status = error.status || (error.code === '23505' ? 409 : 500);
  if (status >= 500) console.error('Account Master error:', error);
  const message = status >= 500
    ? fallback
    : (error.code === '23505' ? 'Account code is already in use' : error.message);
  res.status(status).json({ success: false, message });
}

router.get('/next-code', async (req, res) => {
  try {
    const account_code = await AccountMaster.suggestCode(req.query, req.tenant_id);
    res.status(200).json({ success: true, data: { account_code } });
  } catch (error) {
    sendError(res, error, 'Could not suggest an account code');
  }
});

router.get('/', async (req, res) => {
  try {
    const data = await AccountMaster.list(req.tenant_id);
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendError(res, error, 'Could not load accounts');
  }
});

router.post('/', async (req, res) => {
  try {
    const data = await AccountMaster.create(req.body, req);
    res.status(201).json({ success: true, data });
  } catch (error) {
    sendError(res, error, 'Could not save the account');
  }
});

router.put('/:recId', async (req, res) => {
  try {
    const data = await AccountMaster.update(req.params.recId, req.body, req);
    if (!data) return res.status(404).json({ success: false, message: 'Account not found' });
    res.status(200).json({ success: true, data });
  } catch (error) {
    sendError(res, error, 'Could not update the account');
  }
});

router.delete('/:recId', async (req, res) => {
  try {
    const removed = await AccountMaster.remove(req.params.recId, req);
    if (!removed) return res.status(404).json({ success: false, message: 'Account not found' });
    res.status(200).json({ success: true, message: 'Account deleted' });
  } catch (error) {
    sendError(res, error, 'Could not delete the account');
  }
});

module.exports = router;
