import Api from '../services/Api';

const TOKEN_KEY = 'authToken';
const hasAuthToken = () => !!localStorage.getItem(TOKEN_KEY);

export const fetchAllDockets = (cnor_cnee, extra = {}) =>
  Api.get("/docket", {
    timeout: 120000,
    params: {
      cnor_cnee,
      ...(extra && typeof extra === "object" ? extra : {}),
    },
  }).then((r) => r.data.data || r.data || []);
export const fetchDocketsForBilling = ({ locCode, customerIds = [], customerName = "", billedMode = "unbilled", payType = "", requireDeliveryNote = true, fromDate = "", toDate = "" } = {}) =>
  Api.get("/docket/for-billing", {
    timeout: 120000,
    params: {
      loc_code: locCode || "",
      customer_ids: (Array.isArray(customerIds) ? customerIds : [customerIds]).filter(Boolean).join(","),
      customer_name: customerName || "",
      billed_mode: billedMode || "unbilled",
      pay_type: payType || "",
      require_delivery_note: requireDeliveryNote ? "1" : "0",
      from_date: fromDate || "",
      to_date: toDate || "",
    },
  }).then((r) => r.data.data || r.data || []);
export const fetchEwayBill = (ewbLists) => Api.get(`/docket/ewbDetails/${encodeURIComponent(ewbLists)}`).then(r => r.data?.length ? r.data.data : r.data || []);
export const fetchEwbStatus = (ewbNo) =>
  Api.get("/docket/ewaybill-status", { params: { ewbNo }, timeout: 60000 }).then((r) => r.data);
export const fetchDocketById = (recId) => Api.get(`/user/${recId}`).then(r => r.data.data);
export const fetchDocketByDocketNo = (docketNo) => Api.get(`/docket/${encodeURIComponent(docketNo)}`).then(r => r.data.data || r.data);
export const createDocket = (docketData) => Api.post('/docket', docketData).then(r => r.data.data || r.data);
export const updateDocket = (docketNo, data) => Api.put(`/docket/${encodeURIComponent(docketNo)}`, data).then(r => r.data.data || r.data);
export const updateDocketByRecId = (recId, data, docketNo) => Api.put(`/docket/rec/${encodeURIComponent(recId)}?docketNo=${encodeURIComponent(docketNo)}`, data).then(r => r.data.data || r.data);
export const getDocketByRecId = (recId, docketNo) => {
  if (!hasAuthToken() && docketNo) {
    return Api.get(`/public/docket/${encodeURIComponent(docketNo)}`).then(r => r.data.data || r.data);
  }
  return Api.get(`/docket/rec/${encodeURIComponent(recId)}?docketNo=${docketNo ? encodeURIComponent(docketNo) :''}`).then(r => r.data.data || r.data);
};

export const fetchCustRate = (payload) =>
  Api.post('/docket/cust-rate', payload).then((r) => r.data);

export const fetchChargeMaster = () => Api.get('/docket/charge-master').then(r => r.data.data || r.data || []);
export const fetchCharges = (docketId) => Api.get(`/docket/${docketId}/charges`).then(r => r.data.data || r.data || []);
export const fetchDocketRatesBulk = async (docketNos = []) => {
  const nos = (Array.isArray(docketNos) ? docketNos : []).map((n) => String(n || "").trim()).filter(Boolean);
  if (nos.length === 0) return [];
  const chunkSize = 40;
  const chunks = [];
  for (let i = 0; i < nos.length; i += chunkSize) chunks.push(nos.slice(i, i + chunkSize));
  const parts = await Promise.all(
    chunks.map((chunk) =>
      Api.get("/docket/rates-bulk", { params: { docket_nos: chunk.join(",") } })
        .then((r) => r.data.data || r.data || [])
        .catch(() => [])
    )
  );
  return parts.flat();
};
export const fetchChargesBulk = async (docketNos = []) => {
  const nos = (Array.isArray(docketNos) ? docketNos : []).map((n) => String(n || "").trim()).filter(Boolean);
  if (nos.length === 0) return [];
  const chunkSize = 40;
  const chunks = [];
  for (let i = 0; i < nos.length; i += chunkSize) chunks.push(nos.slice(i, i + chunkSize));
  const parts = await Promise.all(
    chunks.map((chunk) =>
      Api.get("/docket/charges-bulk", { params: { docket_nos: chunk.join(",") } })
        .then((r) => r.data.data || r.data || [])
        .catch(() => [])
    )
  );
  return parts.flat();
};
export const createCharge = (docketId, data) => Api.post(`/docket/${docketId}/charges`, data).then(r => r.data.data || r.data);
export const updateCharge = (chargeId, data) => Api.put(`/docket/charges/${chargeId}`, data).then(r => r.data.data || r.data);
export const deleteCharge = (chargeId) => Api.delete(`/docket/charges/${chargeId}`).then(r => r.data);
export const deleteDocketFully = (docketNo) =>
  Api.delete(`/docket/purge/${encodeURIComponent(docketNo)}`).then(r => r.data);

// sst_docket_inv - one row per invoice, keyed by
// (docket_no, docket_loc, docket_date, inv_no, inv_date)
export const fetchDocketInvoices = (docketNo) =>
  Api.get(`/docket/${encodeURIComponent(docketNo)}/invoices`).then(r => r.data.data || r.data || []);
export const fetchDocketInvoiceNos = (docketNos) => {
  const nos = (Array.isArray(docketNos) ? docketNos : [])
    .map((n) => String(n || "").trim())
    .filter(Boolean);
  if (!nos.length) return Promise.resolve([]);
  return Api.get("/docket/invoice-nos", { params: { docket_nos: nos.join(",") } })
    .then((r) => r.data.data || []);
};
export const fetchDocketVehicles = (docketNos) => {
  const nos = (Array.isArray(docketNos) ? docketNos : [])
    .map((n) => String(n || "").trim())
    .filter(Boolean);
  if (!nos.length) return Promise.resolve([]);
  return Api.get("/docket/ftl-vehicles", { params: { docket_nos: nos.join(",") } })
    .then((r) => r.data.data || []);
};
export const saveDocketInvoices = (docketNo, header, rows) =>
  Api.post(`/docket/${encodeURIComponent(docketNo)}/invoices`, { header, rows })
    .then(r => r.data.data || r.data || []);

export const fetchUpdateEwbDocket = (docketNo) =>
  Api.get(`/docket/${encodeURIComponent(docketNo)}/ewb-update`)
    .then(r => r.data.data || r.data || []);
export const saveUpdateEwbDocket = (docketNo, header, rows) =>
  Api.post(`/docket/${encodeURIComponent(docketNo)}/ewb-update`, { header, rows })
    .then(r => r.data.data || r.data || []);

export const fetchDocketPackages = (docketNo) =>
  Api.get(`/docket/${encodeURIComponent(docketNo)}/packages`)
    .then(r => { const d = r.data?.data ?? r.data; return Array.isArray(d) ? d : []; });
export const saveDocketPackages = (docketNo, header, rows) =>
  Api.post(`/docket/${encodeURIComponent(docketNo)}/packages`, { header, rows })
    .then(r => r.data.data || r.data || []);

export const fetchEwayBillFromDB = (ewbNumbers) => Api.get(`/docket/ewayfile/db/${encodeURIComponent(ewbNumbers?.join(','))}`);
export const saveEwayBillToDB = (ewbData) => Api.post('/docket/ewayfile/db', ewbData).then(r => r.data.data || r.data || []);
export const updateEwayBillByRecId = (recId, data) => Api.put(`/docket/ewayfile/db/${encodeURIComponent(recId)}`, data).then(r => r.data.data || r.data);
export const fetchAllEwayBillsFromDB = () => Api.get('/docket/ewayfile/db').then(r => r.data.data || r.data || []);
export const findOrCreateBp = (payload) => Api.post('/docket/bp/find-or-create', payload).then(r => r.data);

/* ================= E-WAY BILL EXTEND VALIDITY ================= */
// POST /docket/ewaybill/extendvalidity  →  Whitebooks /ewaybillapi/v1.03/ewayapi/extendvalidity
export const extendEwayBillValidity = (payload) =>
  Api.post('/docket/ewaybill/extendvalidity', payload).then((r) => r.data);

export const fetchPublicDocketByDocketNo = (docketNo) => {
  if (!hasAuthToken()) {
    return Api.get(`/public/docket/${encodeURIComponent(docketNo)}`).then(r => r.data.data || r.data);
  }
  return Api.get(`/docket/${encodeURIComponent(docketNo)}`).then(r => r.data.data || r.data);
};
