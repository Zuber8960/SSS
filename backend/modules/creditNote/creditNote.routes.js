const express = require('express');
const router = express.Router();
const CreditNote = require('./creditNote.controller');

router.get('/source', async (req, res) => {
  try {
    const data = await CreditNote.getSource({
      invoice_no: req.query.invoice_no,
      loc_code: req.query.loc_code || null,
      invoice_date: req.query.invoice_date || null,
      exclude_cn: req.query.exclude_cn || null,
      tenant_id: req.tenant_id,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.get('/', async (req, res) => {
  try {
    const data = await CreditNote.listNotes({
      loc_code: req.query.loc_code || null,
      tenant_id: req.tenant_id,
      report: req.query.report === '1',
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/:cnNo', async (req, res) => {
  try {
    const data = await CreditNote.getOne(req.params.cnNo, req.query.loc_code || null, req.tenant_id);
    if (!data) return res.status(404).json({ success: false, message: 'Credit note not found' });
    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const userId = req.user?.user_id || req.body?.header?.created_by || null;
    const data = await CreditNote.saveNote(req.body, req.tenant_id, userId);
    res.status(201).json({ success: true, message: 'Credit note saved', data });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.put('/:cnNo', async (req, res) => {
  try {
    const userId = req.user?.user_id || req.body?.header?.modified_by || null;
    const data = await CreditNote.updateNote(req.params.cnNo, req.body, req.tenant_id, userId);
    if (!data) return res.status(404).json({ success: false, message: 'Credit note not found' });
    res.status(200).json({ success: true, message: 'Credit note updated', data });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.post('/:cnNo/cancel', async (req, res) => {
  try {
    const userId = req.user?.user_id || req.body?.modified_by || null;
    const data = await CreditNote.cancelNote(req.params.cnNo, req.query.loc_code || req.body?.loc_code || null, req.tenant_id, userId);
    if (!data) return res.status(404).json({ success: false, message: 'Credit note not found' });
    res.status(200).json({ success: true, message: 'Credit note cancelled', data });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

module.exports = router;
