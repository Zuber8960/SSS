const express = require('express');
const router = express.Router();
const ManifestController = require('./manifest.controller');
const db = require('../../config/db');

/* ================= LIST ================= */

router.get('/', async (req, res) => {
  try {
    const { tenant_id } = req;
    const data = await ManifestController.getAllManifests(tenant_id);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ================= GET BY KEY ================= */

/* ================= CHECK DOCKET ALREADY UNLOADED (must be before /:no/:loc/:date) ================= */

router.get('/unloading/by-docket/:docketNo', async (req, res) => {
  try {
    const { docketNo } = req.params;
    const exists = await UnloadingController.isDocketUnloaded(docketNo, req.tenant_id);
    res.json({ success: true, exists });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/:no/:loc/:date', async (req, res) => {
  try {
    const { no, loc, date } = req.params;
    const data = await ManifestController.getManifestByKey({
      mnf_no: no,
      mnf_loc: loc,
      mnf_date: date
    }, req.tenant_id);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ================= GET BY NO ONLY (for edit/view) ================= */

router.get('/by-no/:no', async (req, res) => {
  try {
    const { no } = req.params;
    const header = await ManifestController.getManifestByNo(no, req.tenant_id);
    if (!header) {
      return res.status(404).json({ success: false, message: 'Manifest not found' });
    }
    const details = await ManifestController.getManifestDetails({
      mnf_no: header.mnf_no,
      mnf_loc: header.mnf_loc,
      mnf_date: header.mnf_date
    });
    const unloaded = await db('sss.sst_unloading_dtl')
      .where({ mnf_no: header.mnf_no })
      .select('docket_no');
    const unloadedSet = new Set(unloaded.map((u) => u.docket_no));
    details.forEach((d) => {
      if (unloadedSet.has(d.dwb_no)) d.unloading_status = d.unloading_status || 'SAVED';
    });
    res.json({ success: true, data: { header, details } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ================= GET MANIFESTS BY DOCKET NO ================= */

router.get('/by-docket/:docketNo', async (req, res) => {
  try {
    const { docketNo } = req.params;
    const data = await ManifestController.getManifestsByDocketNo(docketNo, req.tenant_id);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ================= GET NEXT MANIFEST NO ================= */

router.get('/by-location/:location', async (req, res) => {
  try {
    const { location } = req.params;
    const loc = await ManifestController.getManifestByLocation(location, req.tenant_id);
    res.json({ success: true, data:  loc });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ================= CREATE (header + details in transaction) ================= */

router.post('/', async (req, res) => {
  try {
    const { tenant_id } = req;
    const { header, details } = req.body;
    if (!header) {
      return res.status(400).json({ success: false, message: 'Header data is required' });
    }
    if (!details || !details.length) {
      return res.status(400).json({ success: false, message: 'At least one docket detail is required' });
    }
    const result = await ManifestController.createManifest({ ...header, tenant_id }, details);
    res.status(201).json({
      success: true,
      message: 'Manifest saved successfully',
      data: { mnf_no: result.mnf_no }
    });
  } catch (err) {
    res.status(err.status || 500).json({
      success: false,
      message: err.message
    });
  }
});

/* ================= UPDATE (header + details) ================= */

router.put('/:no/:loc/:date', async (req, res) => {
  try {
    const { no, loc, date } = req.params;
    const saved = await ManifestController.findManifestHeader(no, loc, date, db, req.tenant_id);
    if (!saved) {
      return res.status(404).json({ success: false, message: 'Manifest not found' });
    }
    const keys = { mnf_no: saved.mnf_no, mnf_loc: saved.mnf_loc, mnf_date: saved.mnf_date };
    const { header, details } = req.body;

    // Update header
    if (header && Object.keys(header).length > 0) {
      await ManifestController.updateManifest(keys, header);
    }

    // Update details (delete all + re-insert). Packages already on this
    // manifest are released before the ticked dockets are written again.
    if (details && details.length > 0) {
      await ManifestController.updateManifestDetails(keys, details, req.tenant_id, {
        fromLoc: header?.mnf_loc || saved.mnf_loc,
        fromTown: header?.mnf_from_town ?? saved.mnf_from_town,
        manifestType: header?.mnf_type || saved.mnf_type,
      });
    }

    res.json({ success: true, message: 'Manifest updated successfully' });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
});

/* ================= UNLOADING (save to unloading_dtl table) ================= */

const UnloadingController = require('./unloading.controller');

router.post('/unloading', async (req, res) => {
  try {
    const body = req.body;
    if (!body.dockets || !body.dockets.length) {
      return res.status(400).json({ success: false, message: 'No docket data provided for unloading' });
    }
    const result = await UnloadingController.saveUnloading(body, req.tenant_id);
    res.status(201).json({ success: true, message: 'Unloading saved successfully', data: result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ================= GET VEHICLE TRACKING DATA ================= */

router.get('/tracking/:vehicleNo', async (req, res) => {
  try {
    const { vehicleNo } = req.params;
    const data = await ManifestController.getVehicleTrackingData(vehicleNo, req.tenant_id);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ================= DELETE ================= */

router.delete('/:no/:loc/:date', async (req, res) => {
  const trx = await db.transaction();
  try {
    const { no, loc, date } = req.params;
    const saved = await ManifestController.findManifestHeader(no, loc, date, trx, req.tenant_id);
    if (!saved || Number(saved.record_status) === 1) {
      await trx.rollback();
      return res.status(404).json({ success: false, message: 'Manifest not found' });
    }
    await ManifestController.deleteManifest(saved, trx, req.tenant_id);
    await trx.commit();
    res.json({ success: true, message: 'Manifest and its unloading entries were deleted' });
  } catch (err) {
    await trx.rollback();
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
});

module.exports = router;