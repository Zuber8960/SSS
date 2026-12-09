const express = require('express');
const router = express.Router();
const CustomerBillController = require('./customerBill.controller');

/* ================= GET ALL INVOICES ================= */

router.get('/', async (req, res) => {
  try {
    const filters = {
      company_code: req.tenant_id || null,
      division_code: req.query.division_code || null,
      loc_code: req.query.loc_code || null,
      invoice_no: req.query.invoice_no || null,
      bp_code: req.query.bp_code || null,
      from_date: req.query.from_date || null,
      to_date: req.query.to_date || null,
    };
    const data = await CustomerBillController.getAllInvoices(filters);
    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/* ================= DOCKETS ALREADY ON AN INVOICE (sst_invoice_dtl) ================= */

router.get('/billed-dockets', async (req, res) => {
  try {
    const company_code = req.tenant_id || null;
    const data = await CustomerBillController.getBilledDocketNos(company_code);
    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/* ================= GET BY BILL NUMBER (no date/loc required) ================= */

router.get('/by-number/:invoiceNo', async (req, res) => {
  try {
    const { invoiceNo } = req.params;
    const loc_code = req.query.loc_code || req.loc_code || null;
    const company_code = req.tenant_id || null;
    const data = await CustomerBillController.getInvoiceByNumber(
      invoiceNo,
      loc_code,
      company_code
    );
    if (!data) {
      return res.status(404).json({ success: false, message: `Bill number ${invoiceNo} not found` });
    }
    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/* ================= GET SINGLE INVOICE (header + details) ================= */

router.get('/:invoiceNo/:invoiceDate/:invoiceLoc', async (req, res) => {
  try {
    const { invoiceNo, invoiceDate, invoiceLoc } = req.params;
    const company_code = req.tenant_id || null;
    const data = await CustomerBillController.getFullInvoice(
      String(invoiceNo ?? '').trim(),
      invoiceDate,
      invoiceLoc,
      company_code
    );
    if (!data) {
      return res.status(404).json({ success: false, message: 'Invoice not found' });
    }
    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/* ================= GET INVOICE DETAILS ONLY ================= */

router.get('/:invoiceNo/:invoiceDate/:invoiceLoc/details', async (req, res) => {
  try {
    const { invoiceNo, invoiceDate, invoiceLoc } = req.params;
    const company_code = req.tenant_id || null;
    const data = await CustomerBillController.getInvoiceDetail(
      String(invoiceNo ?? '').trim(),
      invoiceDate,
      invoiceLoc,
      company_code
    );
    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/* ================= SAVE INVOICE (header + details) ================= */

router.post('/', async (req, res) => {
  try {
    const { tenant_id } = req;
    const data = await CustomerBillController.saveInvoice(req.body, tenant_id);
    res.status(201).json({ success: true, message: 'Invoice saved successfully', data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/* ================= UPDATE INVOICE ================= */

router.put('/:invoiceNo/:invoiceDate/:invoiceLoc', async (req, res) => {
  try {
    const { invoiceNo, invoiceDate, invoiceLoc } = req.params;
    const { tenant_id } = req;
    const data = await CustomerBillController.updateInvoice(
      String(invoiceNo ?? '').trim(),
      invoiceDate,
      invoiceLoc,
      req.body,
      tenant_id
    );
    if (!data) {
      return res.status(404).json({ success: false, message: 'Invoice not found' });
    }
    res.status(200).json({ success: true, message: 'Invoice updated successfully', data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/* ================= CANCEL INVOICE (flag header, delete details) ================= */

router.post('/:invoiceNo/:invoiceDate/:invoiceLoc/cancel', async (req, res) => {
  try {
    const { invoiceNo, invoiceDate, invoiceLoc } = req.params;
    const { tenant_id } = req;
    const userId = req.user?.user_id || req.body?.modified_by || null;
    const data = await CustomerBillController.cancelInvoice(
      String(invoiceNo ?? '').trim(),
      invoiceDate,
      invoiceLoc,
      tenant_id,
      userId
    );
    if (!data) {
      return res.status(404).json({ success: false, message: 'Invoice not found' });
    }
    res.status(200).json({ success: true, message: 'Invoice cancelled successfully', data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/* ================= DELETE INVOICE ================= */

router.delete('/:invoiceNo/:invoiceDate/:invoiceLoc', async (req, res) => {
  try {
    const { invoiceNo, invoiceDate, invoiceLoc } = req.params;
    const deletedCount = await CustomerBillController.deleteInvoice(
      String(invoiceNo ?? '').trim(),
      invoiceDate,
      invoiceLoc,
      req.tenant_id || null
    );
    if (!deletedCount) {
      return res.status(404).json({ success: false, message: 'Invoice not found' });
    }
    res.status(200).json({ success: true, message: 'Invoice deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;