// const r=require('express').Router(); r.post('/login',(req,res)=>res.json({success:true})); module.exports=r;
const express = require('express');
const router = express.Router();
const DocketController = require('./docket.controller');
const db = require('../../config/db');
const ewb = require('../../config/ewb');
const moment = require('moment');

/* ================= EWAYBILL EXTERNAL API ================= */

router.get('/ewaybill-status', async (req, res) => {
  try {
    const ewbNo = String(req.query.ewbNo || '').trim();
    if (!ewbNo) {
      return res.status(400).json({ success: false, message: 'Enter an e-way bill number' });
    }
    const data = await DocketController.checkEwayBillStatus(ewbNo, req.tenant_id);
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Unable to check e-way bill' });
  }
});

router.get('/ewayBill', async (req, res) => {
  try {
    const { ewbNo } = req.query;
    const data = await DocketController.getEwaybillDetails(ewbNo);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/ewaybill/extendvalidity', async (req, res) => {
  try {
    const data = await DocketController.extendEwayBillValidity(req.body);
    res.json({ success: true, data });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

router.get('/ewbDetails/:ewbLists', async (req, res) => {
  try {
    const ewbLists = req.params.ewbLists?.split(',').map(Number);
    let data = await DocketController.getListEwayDetails(ewbLists);
    if (data.find(d => d.data)) {
      return res.status(200).json({ success: true, data });
    }
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ================= EWAYBILL DB ROUTES ================= */

router.get('/ewayfile/db', async (req, res) => {
  try {
    const { tenant_id } = req;
    const query = db('sss.sst_docket_ewb').select('*').orderBy('aud_date', 'desc');
    if (tenant_id) query.where({ tenant_id });
    const data = await query;
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/ewayfile/db/:ewbNumbers', async (req, res) => {
  try {
    const ewbNumbers = req.params.ewbNumbers?.split(',').map(s => s.trim()).filter(Boolean).map(Number).filter(n => n>0);
    if (!ewbNumbers?.length) {
      return res.json({ success: true, data: [] });
    }
    const { tenant_id, divisionId } = req;
    const { results, apiCalls, docketData } = await DocketController.getEwayBillFromDB(ewbNumbers, tenant_id, divisionId);
    res.json({ success: true, data: results, apiCalls, docketData });
  } catch (err) {
    const status = err.statusCode || 500;
    const payload = { success: false, message: err.message };
    if (err.docket_no) payload.docket_no = err.docket_no;
    res.status(status).json(payload);
  }
});

router.put('/ewayfile/db/:recId', async (req, res) => {
  try {
    const { tenant_id } = req;
    const recId = Number(req.params.recId);
    if (isNaN(recId)) return res.status(400).json({ success: false, message: 'Invalid rec_id' });
    await DocketController.updateEwayBillByRecId(recId, { ...req.body, tenant_id });
    res.json({ success: true, message: 'EWB updated successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/ewayfile/db', async (req, res) => {
  try {
    const { tenant_id, divisionId } = req;
    const ewbData = req.body;
    if (!Array.isArray(ewbData) || !ewbData.length) {
      return res.status(400).json({ success: false, message: 'Ewaybill data array is required' });
    }
    const data = await DocketController.saveEwayBillToDB(ewbData, tenant_id, divisionId);
    res.status(201).json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ================= CHARGES ROUTES ================= */

router.post('/cust-rate', async (req, res) => {
  try {
    const data = await DocketController.getCustRate(req.body || {});
    const message =
      data.code === 'RNA' ? 'Rate not applicable for this customer'
      : data.code === 'RNF' ? 'Rate not found for this lane / weight / date'
      : 'Customer rate loaded';
    res.json({ success: data.code === 'OK', data, message });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

router.get('/charge-master', async (req, res) => {
  try {
    // const { tenant_id } = req;
    const data = await DocketController.getChargeMaster();
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/rates-bulk', async (req, res) => {
  try {
    const { tenant_id } = req;
    const raw = req.query.docket_nos || req.query.docketNos || "";
    const docketNos = String(raw).split(",").map((s) => s.trim()).filter(Boolean);
    const data = await DocketController.getDocketRatesByNos(docketNos, tenant_id);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/charges-bulk', async (req, res) => {
  try {
    const { tenant_id } = req;
    const raw = req.query.docket_nos || req.query.docketNos || "";
    const docketNos = String(raw).split(",").map((s) => s.trim()).filter(Boolean);
    const data = await DocketController.getChargesByDocketNos(docketNos, tenant_id);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/charges/:chargeId', async (req, res) => {
  try {
    const { chargeId } = req.params;
    const { tenant_id } = req;
    const data = await DocketController.getChargesByDocketId(chargeId, tenant_id);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.put('/charges/:chargeId', async (req, res) => {
  try {
    const { chargeId } = req.params;
    const { tenant_id } = req;
    const chargeData = req.body;
    const data = await DocketController.updateCharge(chargeId, chargeData, db, tenant_id);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.delete('/charges/:chargeId', async (req, res) => {
  try {
    const { chargeId } = req.params;
    const { tenant_id } = req;
    const data = await DocketController.deleteCharge(chargeId, db, tenant_id);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/:docketId/charges', async (req, res) => {
  try {
    const { docketId } = req.params;
    const { tenant_id } = req;
    const data = await DocketController.getChargesByDocketId(docketId, tenant_id);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/:docketId/charges', async (req, res) => {
  try {
    const { docketId } = req.params;
    const { tenant_id } = req;
    const chargeData = { ...req.body, tenant_id };
    const data = await DocketController.createCharge(docketId, chargeData);
    res.status(201).json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ================= DOCKET INVOICES ROUTES (sst_docket_inv) ================= */

router.get('/:docketNo/invoices', async (req, res) => {
  try {
    const { docketNo } = req.params;
    const { tenant_id } = req;
    const data = await DocketController.getDocketInvoices(docketNo, tenant_id);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Saves the whole PO & Invoice grid: upserts on the composite key and removes
// any invoice no longer present for the docket.
router.post('/:docketNo/invoices', async (req, res) => {
  const trx = await db.transaction();
  try {
    const { docketNo } = req.params;
    const { tenant_id } = req;
    const { header, rows } = req.body || {};
    const data = await DocketController.saveDocketInvoices(
      docketNo, header, rows, tenant_id, trx
    );
    await trx.commit();
    res.status(201).json({ success: true, data });
  } catch (err) {
    await trx.rollback();
    res.status(500).json({ success: false, message: err.message });
  }
});

// Update EWB Docket: existing invoices and linked e-way bills, then save.
router.get('/:docketNo/ewb-update', async (req, res) => {
  try {
    const { docketNo } = req.params;
    const { tenant_id } = req;
    const data = await DocketController.getDocketEwbUpdateRows(docketNo, tenant_id);
    res.json({ success: true, data });
  } catch (err) {
    const reset = err?.code === 'ECONNRESET' || /ECONNRESET/i.test(String(err?.message || ''));
    res.status(500).json({
      success: false,
      message: reset ? 'Database connection was interrupted. Query the docket again.' : err.message
    });
  }
});

router.post('/:docketNo/ewb-update', async (req, res) => {
  const trx = await db.transaction();
  try {
    const { docketNo } = req.params;
    const { tenant_id, divisionId } = req;
    const { header, rows } = req.body || {};
    await DocketController.saveUpdateEwbDocket(
      docketNo, header, rows, tenant_id, divisionId, trx
    );
    await trx.commit();
    const data = await DocketController.getDocketEwbUpdateRows(docketNo, tenant_id);
    res.status(201).json({ success: true, data });
  } catch (err) {
    await trx.rollback();
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

/* ================= DOCKET PACKAGES ROUTES (sst_docket_pkg) ================= */

router.get('/:docketNo/packages', async (req, res) => {
  try {
    const { docketNo } = req.params;
    const { tenant_id } = req;
    const data = await DocketController.getDocketPackages(docketNo, tenant_id);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/:docketNo/packages', async (req, res) => {
  try {
    const { docketNo } = req.params;
    const { header, rows } = req.body || {};
    const data = await DocketController.saveDocketPackages(docketNo, header, rows);
    res.status(201).json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ================= BP FIND-OR-CREATE ================= */

router.post('/bp/find-or-create', async (req, res) => {
  try {
    const { tenant_id } = req;
    const { cnor, cnee } = req.body;
    const [cnorBp, cneeBp] = await Promise.all([
      cnor ? DocketController.findOrCreateBp({ ...cnor, tenant_id }) : null,
      cnee ? DocketController.findOrCreateBp({ ...cnee, tenant_id }) : null,
    ]);
    res.json({ success: true, cnor: cnorBp, cnee: cneeBp });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ================= LIST ================= */

router.get('/for-billing', async (req, res) => {
  try {
    const { tenant_id } = req;
    const data = await DocketController.getDocketsForBilling({
      tenant_id,
      loc_code: req.query.loc_code || req.loc_code || null,
      customer_ids: req.query.customer_ids || "",
      customer_name: req.query.customer_name || "",
      billed_mode: req.query.billed_mode || "unbilled",
      pay_type: req.query.pay_type || "",
      require_delivery_note: req.query.require_delivery_note,
      from_date: req.query.from_date || null,
      to_date: req.query.to_date || null,
    });
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/', async (req, res) => {
  try {
    const { tenant_id } = req;
    const cnor_cnee = req.query.cnor_cnee === 'true' ? true : false; // Optional query parameter for docket number
    const loc_code = req.query.loc_code || null;
    const data = await DocketController.getAllDockets(tenant_id, cnor_cnee, loc_code);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ================= GET / UPDATE BY REC_ID ================= */

router.get('/rec/:recId', async (req, res) => {
  try {
    const { recId } = req.params;
    const { tenant_id } = req;
    const docketNo = req.query.docketNo; // Optional query parameter for docket number
    const data = await DocketController.getDocketByRecId(Number(recId), tenant_id, docketNo);
    if (data) res.json({ success: true, data });
    else res.status(404).json({ success: false, message: 'Docket not found' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.put('/rec/:recId', async (req, res) => {
  const trx = await db.transaction();
  try {
    const { recId } = req.params;
    const { tenant_id } = req;
    const payload = req.body;
    await DocketController.updateDocketByRecId(Number(recId), payload, trx);
    await trx.commit();
    res.json({ success: true, message: 'Docket updated successfully' });
  } catch (err) {
    await trx.rollback();
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/invoice-nos', async (req, res) => {
  try {
    const raw = req.query.docket_nos || '';
    const nos = Array.isArray(raw) ? raw : String(raw).split(',');
    const data = await DocketController.listDocketInvoiceNos(nos);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/ftl-vehicles', async (req, res) => {
  try {
    const raw = req.query.docket_nos || '';
    const nos = Array.isArray(raw) ? raw : String(raw).split(',');
    const data = await DocketController.listDocketVehicles(nos);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ================= GET BY SINGLE DOCKET NUMBER ================= */

router.delete('/purge/:no', async (req, res) => {
  const trx = await db.transaction();
  try {
    const header = await DocketController.purgeDocket(req.params.no, {
      tenant_id: req.tenant_id,
      loc_code: req.loc_code,
    }, trx);
    await trx.commit();
    res.json({ success: true, message: `Docket ${header.docket_no} deleted`, data: { docket_no: header.docket_no } });
  } catch (err) {
    await trx.rollback();
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
});

router.get('/:no', async (req, res) => {
  try {
    const { no } = req.params;
    const { tenant_id } = req;
    const data = await DocketController.getDocketByNo(no, tenant_id);
    if (data) res.json({ success: true, data });
    else res.status(404).json({ success: false, message: 'Docket not found' });
  } catch (err) {
    const reset = err?.code === 'ECONNRESET' || /ECONNRESET/i.test(String(err?.message || ''));
    res.status(500).json({
      success: false,
      message: reset ? 'Database connection was interrupted. Query the docket again.' : err.message
    });
  }
});

router.get('/:no/:loc/:date', async (req, res) => {
  try {
    const { no, loc, date } = req.params;
    const { tenant_id } = req;
    const header = await DocketController.getDocketById({ docket_no: no, docket_loc: loc, docket_date: date }, tenant_id);
    const details = await DocketController.getDocketDetails({ docket_no: no, docket_loc: loc, docket_date: date }, tenant_id);
    res.json({ success: true, header, details });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ================= CREATE ================= */

router.post('/', async (req, res) => {
  const trx = await db.transaction();
  try {
    const { tenant_id, divisionId, locId, loc_code } = req;
    const firstDigit = String(Math.floor(Math.random() * 10));
    let docket_no = req.body.docket_no?.length > 0 ? req.body.docket_no : null;
    if (!docket_no) {
      const [updatedRow] = await trx('sss.ssm_doc_control').where({ doc_type: 'DKT', loc_code: req.body.docket_loc, company_code: tenant_id })
        .update({ last_upd_no: trx.raw('last_upd_no + 1') }).returning('last_upd_no');  

      // const nextId = updatedRow.last_upd_no;
      // docket_no = String(moment().format('YY')) + firstDigit + locId + divisionId + nextId
      docket_no = req.body.docket_loc + 'CN' + String(updatedRow.last_upd_no).padStart(6, '0')
    }
    // const rest = require('crypto').randomBytes(7).toString('hex').toUpperCase().slice(0, 13);
    // const docket_no = firstDigit + rest;
    const body = {
      ...req.body,
      docket_no,
      tenant_id,
      division_code: divisionId,
      aud_loc: req.body.docket_loc,
      docket_insurance: req.body.docket_insurance || req.body.docket_risk || 'N',
      docket_tot_amt: req.body.docket_tot_amt ?? null,
    };

    let docket = await DocketController.createDocket(body, trx);

    if (docket?.length) {
      const rows = docket.map(d => ({
        ...d,
        docket_no: d.docket_no,
        docket_loc: d.docket_loc,
        docket_date: d.docket_date,
        tenant_id,
        aud_date: new Date()
      }));
      let promise = [];
      for (const row of rows) {
        promise.push(DocketController.createDocketDetails(row, trx));
      }
      await Promise.all(promise);
    }
    await trx.commit();
    res.status(201).json({ success: true, message: 'Docket saved successfully', docket_no });
  } catch (err) {
    await trx.rollback();
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ================= UPDATE ================= */

router.put('/:no', async (req, res) => {
  const trx = await db.transaction();
  try {
    const { no } = req.params;
    const { tenant_id } = req;
    const { header, details } = req.body;
    const payload = header || req.body;

    const existing = await DocketController.getAllDockets(tenant_id).then(dockets =>
      dockets.find(d => String(d.docket_no) === String(no))
    );

    if (!existing) {
      await trx.rollback();
      return res.status(404).json({ success: false, message: 'Docket not found' });
    }

    const keys = { docket_no: existing.docket_no, docket_loc: existing.docket_loc };
    await DocketController.updateDocket(keys, payload, trx);
    await DocketController.deleteDocketDetails(keys, trx);

    if (details?.length) {
      const rows = details.map(d => ({ ...d, ...keys, tenant_id, aud_date: new Date() }));
      await DocketController.createDocketDetails(rows, trx);
    }

    await trx.commit();
    res.json({ success: true, message: 'Docket updated successfully' });
  } catch (err) {
    await trx.rollback();
    res.status(500).json({ success: false, message: err.message });
  }
});

router.put('/:no/:loc/:date', async (req, res) => {
  const trx = await db.transaction();
  try {
    const { no, loc, date } = req.params;
    const { tenant_id } = req;
    const { header, details } = req.body;
    const keys = { docket_no: no, docket_loc: loc, docket_date: date };
    await DocketController.updateDocket(keys, header, trx);
    await DocketController.deleteDocketDetails(keys, trx);
    if (details?.length) {
      const rows = details.map(d => ({ ...d, ...keys, tenant_id, aud_date: new Date() }));
      await DocketController.createDocketDetails(rows, trx);
    }
    await trx.commit();
    res.json({ success: true, message: 'Docket updated successfully' });
  } catch (err) {
    await trx.rollback();
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ================= DELETE ================= */

router.delete('/:no/:loc/:date', async (req, res) => {
  const trx = await db.transaction();
  try {
    const { no, loc, date } = req.params;
    const { tenant_id } = req;
    await DocketController.deleteDocket({ docket_no: no, docket_loc: loc, docket_date: date, tenant_id }, trx);
    await trx.commit();
    res.json({ success: true, message: 'Docket deleted successfully' });
  } catch (err) {
    await trx.rollback();
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
