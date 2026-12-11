const express = require('express');
const router = express.Router();
const CNSController = require('./cns.controller');

/* ================= LOCAL PICKUP VALIDATION ================= */

router.get('/local-pickup-dockets', async (req, res) => {
  try {
    const { fromLoc, fromTown, manifestDate } = req.query;
    if (!fromLoc || !fromTown) {
      return res.status(400).json({
        success: false,
        message: 'fromLoc and fromTown are required',
      });
    }
    const data = await CNSController.listLocalPickupDockets({ fromLoc, fromTown, manifestDate, tenantId: req.tenant_id });
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/validate/local-pickup', async (req, res) => {
  try {
    const { docketNo, fromLoc, fromTown, excludeMnfNo, excludeMnfLoc, excludeMnfDate } = req.query;
    if (!docketNo || !fromLoc || !fromTown) {
      return res.status(400).json({
        success: false,
        message: 'docketNo, fromLoc, and fromTown are required',
      });
    }
    const result = await CNSController.validateLocalPickup({
      docketNo, fromLoc, fromTown, tenantId: req.tenant_id,
      exclude: excludeMnfNo ? { mnf_no: excludeMnfNo, mnf_loc: excludeMnfLoc, mnf_date: excludeMnfDate } : null,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/long-haul-stock', async (req, res) => {
  try {
    const { fromLoc, manifestDate } = req.query;
    if (!fromLoc) {
      return res.status(400).json({ success: false, message: 'fromLoc is required' });
    }
    const data = await CNSController.listLongHaulStockDockets({
      fromLoc,
      manifestDate,
      tenantId: req.tenant_id,
    });
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ================= LONG HAUL VALIDATION ================= */

router.get('/validate/long-haul', async (req, res) => {
  try {
    const { docketNo, fromLoc, fromTown, excludeMnfNo, excludeMnfLoc, excludeMnfDate } = req.query;
    if (!docketNo || !fromLoc || !fromTown) {
      return res.status(400).json({
        success: false,
        message: 'docketNo, fromLoc, and fromTown are required',
      });
    }
    const result = await CNSController.validateLongHaul({
      docketNo, fromLoc, fromTown, tenantId: req.tenant_id,
      exclude: excludeMnfNo ? { mnf_no: excludeMnfNo, mnf_loc: excludeMnfLoc, mnf_date: excludeMnfDate } : null,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ================= LOCAL DELIVERY VALIDATION ================= */

router.get('/local-delivery-dockets', async (req, res) => {
  try {
    const { fromLoc, fromTown, toLoc, toTown, manifestDate } = req.query;
    if (!fromLoc || !toLoc || !toTown) {
      return res.status(400).json({
        success: false,
        message: 'fromLoc, toLoc, and toTown are required',
      });
    }
    const data = await CNSController.listLocalDeliveryDockets({ fromLoc, fromTown, toLoc, toTown, manifestDate, tenantId: req.tenant_id });
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/validate/local-delivery', async (req, res) => {
  try {
    const { docketNo, fromLoc, fromTown, toLoc, toTown, excludeMnfNo, excludeMnfLoc, excludeMnfDate } = req.query;
    if (!docketNo || !fromLoc || !toLoc || !toTown) {
      return res.status(400).json({
        success: false,
        message: 'docketNo, fromLoc, toLoc, and toTown are required',
      });
    }
    const result = await CNSController.validateLocalDelivery({
      docketNo, fromLoc, fromTown, toLoc, toTown, tenantId: req.tenant_id,
      exclude: excludeMnfNo ? { mnf_no: excludeMnfNo, mnf_loc: excludeMnfLoc, mnf_date: excludeMnfDate } : null,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/manifested-dockets', async (req, res) => {
  try {
    const { fromLoc, fromTown } = req.query;
    if (!fromLoc || !fromTown) {
      return res.status(400).json({
        success: false,
        message: 'fromLoc and fromTown are required',
      });
    }
    const data = await CNSController.listManifestedDockets({ fromLoc, fromTown, tenantId: req.tenant_id });
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;