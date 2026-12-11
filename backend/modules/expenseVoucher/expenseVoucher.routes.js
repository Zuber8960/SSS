const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const router = express.Router();
const ExpenseVoucher = require('./expenseVoucher.controller');

const INVOICE_DIR = path.join(__dirname, '..', '..', 'uploads', 'vouchers');
fs.mkdirSync(INVOICE_DIR, { recursive: true });

const invoiceUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, INVOICE_DIR),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const safe = ['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '';
      cb(null, `inv_${Date.now()}_${Math.round(Math.random() * 1e6)}${safe}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/jpg'].includes(file.mimetype);
    cb(ok ? null : new Error('Upload a PDF or an image of the invoice'), ok);
  },
});

router.post('/invoice', (req, res) => {
  invoiceUpload.single('file')(req, res, (err) => {
    if (err) {
      const tooBig = err.code === 'LIMIT_FILE_SIZE';
      return res.status(tooBig ? 413 : 400).json({
        success: false,
        message: tooBig ? 'Invoice file is larger than 10 MB' : err.message,
      });
    }
    if (!req.file) return res.status(400).json({ success: false, message: 'Choose the invoice file' });
    res.status(201).json({ success: true, data: { url: `/uploads/vouchers/${req.file.filename}` } });
  });
});

const who = (req) => req.user?.user_code || req.user?.username || req.user?.user_id || null;

router.get('/lookups', async (req, res) => {
  try {
    const data = await ExpenseVoucher.lookups(req.tenant_id);
    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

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
