const moment = require('moment');
const db = require('../../config/db');
const { applyTenant, rowOwned } = require('../../utils/tenantScope');
const axios = require('axios');
const ewb = require('../../config/ewb');

const envText = (value) => String(value ?? '').trim().replace(/^['"]|['"]$/g, '');

// Windows defines USERNAME for the PC login, and dotenv will not replace it.
// The server .env still uses `username`, so use that only when it is not the OS login.
const ewbUsername = () => {
  const dedicated = envText(process.env.EWB_USERNAME);
  if (dedicated) return dedicated;
  if (process.platform === 'win32') return '';
  return envText(process.env.username);
};

let ewbTokenCache = { token: null, expiresAt: 0 };

const ewbLoginHeaders = () => ({
  accept: '*/*',
  ip_address: envText(process.env.IP_ADDRESS) || null,
  client_id: envText(process.env.client_id) || null,
  client_secret: envText(process.env.client_secret) || null,
  gstin: envText(process.env.GSTIN) || null,
});

const getEwbToken = async () => {
  if (ewbTokenCache.token && Date.now() < ewbTokenCache.expiresAt) return ewbTokenCache.token;
  const username = ewbUsername();
  if (!username) {
    const err = new Error('EWB_USERNAME is not set');
    err.apiBody = null;
    throw err;
  }
  const response = await axios.get('https://api.whitebooks.in/ewaybillapi/v1.03/authenticate', {
    params: {
      email: envText(process.env.email),
      username,
      password: envText(process.env.password),
    },
    headers: ewbLoginHeaders(),
    timeout: 45000,
    validateStatus: () => true,
  });
  const body = response.data || {};
  const token = response.headers?.uid || body?.data?.AuthToken || body?.data?.authToken || null;
  if (String(body.status_cd) === '0' || !token) {
    const err = new Error(body.status_desc || body.message || 'E-way bill login failed');
    err.apiBody = body;
    throw err;
  }
  ewbTokenCache = { token, expiresAt: Date.now() + 5 * 60 * 60 * 1000 };
  return token;
};

// Whitebooks names this header username in the docs and user_name in the error text.
const ewbAuthHeaders = ({ revealSecret = true, token = null } = {}) => {
  const username = ewbUsername();
  return {
    accept: '*/*',
    ip_address: envText(process.env.IP_ADDRESS) || null,
    client_id: envText(process.env.client_id) || null,
    client_secret: revealSecret ? (envText(process.env.client_secret) || null) : (process.env.client_secret ? '***' : null),
    username: username || null,
    user_name: username || null,
    gstin: envText(process.env.GSTIN) || null,
    ...(token ? { authtoken: revealSecret ? token : '***' } : {}),
  };
};

/* ================= GET ================= */

const getEwaybillDetails = async (ewbNo = process.env.ewbNo) => {
  try {
    // email=connectwithlogipod%40gmail.com&username=cargoyaan1_API_HAR&password=CYsss%40221274
    const authGet = await axios.get(
      'https://api.whitebooks.in/ewaybillapi/v1.03/ewayapi/getewaybill',
      {
        params: {
          email: envText(process.env.email),
          username: ewbUsername(),
          password: envText(process.env.password),
        },
        headers: ewbLoginHeaders(),
      }
    );

    console.log(authGet?.data?.status_desc || authGet?.status);

    const token = await getEwbToken();
    const response = await axios.get(
      'https://api.whitebooks.in/ewaybillapi/v1.03/ewayapi/getewaybill',
      {
        params: {
          email: envText(process.env.email),
          ewbNo: ewbNo,
        },
        headers: ewbAuthHeaders({ token }),
      }
    );

    //    const response = await axios.get(
    //   `https://api.whitebooks.in/ewayapi/GetEwayBill`,
    //   {
    //     params: { ewbNo },
    //     headers: {
    //       'client-id': 'EWBP42c05bd4-f7a7-456d-b5b2-b043c79d7b74' || process.env.CLIENT_ID,
    //       'client-secret': 'EWBPba531f90-bae9-420e-9a5b-7f4a87e73f03' || process.env.CLIENT_SECRET,
    //       'gstin': '06AADCT6685Q1ZG' || process.env.GSTIN,
    //       'authtoken': process.env.AUTH_TOKEN
    //     }
    //   }
    // );

    console.log(response);

    return response.data;
  } catch (error) {
    console.error(
      'E-Way Bill Fetch Error:',
      error.response?.data || error.message
    );
    throw error;
  }
};



const hideSecretText = (value, extraSecrets = []) => {
  const secrets = [process.env.password, process.env.client_secret, ...extraSecrets].filter((s) => s && String(s).length > 2);
  const mask = (text) => secrets.reduce((out, secret) => out.split(secret).join('***'), text);
  if (typeof value === 'string') return mask(value);
  try {
    return JSON.parse(mask(JSON.stringify(value)));
  } catch {
    return value;
  }
};

const ewbBillFromBody = (body) => {
  if (!body || typeof body !== 'object') return null;
  if (body.data && typeof body.data === 'object' && (body.data.ewbNo || body.data.ewb_no)) return body.data;
  if (body.ewbNo || body.ewb_no) return body;
  return null;
};

// Read-only check of the same Whitebooks call the Docket refresh button uses.
// Nothing is written to the database.
const checkEwayBillStatus = async (ewbNo, tenant_id) => {
  const ewbNoStr = String(ewbNo || '').trim();
  const url = 'https://api.whitebooks.in/ewaybillapi/v1.03/ewayapi/getewaybill';
  let token = null;
  let loginError = null;
  try {
    token = await getEwbToken();
  } catch (err) {
    loginError = err;
  }
  const input = {
    method: 'GET',
    url,
    params: {
      email: envText(process.env.email) || null,
      ewbNo: ewbNoStr,
    },
    headers: ewbAuthHeaders({ revealSecret: false, token }),
  };

  let localDb = null;
  let dbError = null;
  try {
    const query = db('sss.sst_ewb_hdr')
      .whereRaw('"EWB_NO"::text = ?', [ewbNoStr])
      .select('EWB_NO', 'EWB_DATE', 'EWB_VALID_UPTO', 'INV_NO', 'TOTAL_INV_VALUE', 'tenant_id')
      .first();
    if (tenant_id) query.andWhere({ tenant_id });
    localDb = (await query) || null;
  } catch (err) {
    dbError = err.message;
  }

  let httpStatus = null;
  let output = null;
  let apiError = null;
  if (loginError) {
    httpStatus = 200;
    output = hideSecretText(loginError.apiBody || { message: loginError.message });
    apiError = loginError.message;
  } else try {
    const response = await axios.get(url, {
      params: input.params,
      headers: ewbAuthHeaders({ token }),
      timeout: 45000,
      validateStatus: () => true,
    });
    httpStatus = response.status;
    output = hideSecretText(response.data, [token]);
    if (output && typeof output === 'object' && /token/i.test(String(output.status_desc || ''))) {
      ewbTokenCache = { token: null, expiresAt: 0 };
    }
  } catch (err) {
    httpStatus = err.response?.status || null;
    output = hideSecretText(err.response?.data || null);
    apiError = err.response ? null : err.message;
  }

  const bill = ewbBillFromBody(output);
  const found = Boolean(bill) || Boolean(localDb);
  let source = null;
  if (bill) source = 'API';
  else if (localDb) source = 'Local database';

  let reason = 'The e-way bill API did not return this number, and it is not stored locally.';
  if (bill) reason = 'The e-way bill API returned this number.';
  else if (localDb) reason = 'The live API did not return this number. A copy is already stored in the local e-way bill table.';
  else if (apiError) reason = apiError;
  else if (output && typeof output === 'object') {
    reason = output.status_desc || output.message || output.error?.message || reason;
  }

  return {
    ewbNo: ewbNoStr,
    result: found ? 'Data found' : 'Data not found',
    found,
    source,
    reason: String(reason),
    httpStatus,
    input,
    output,
    localDb,
    dbError,
  };
};

const getListEwayDetails = async (ewbLists) => {
  try {
    // const authGet = await axios.get(
    //   'https://api.whitebooks.in/ewaybillapi/v1.03/ewayapi/getewaybill',
    //   {
    //     params: {
    //       email: process.env.email,
    //       username: process.env.username,
    //       password: process.env.password,
    //     },
    //     headers: {
    //       accept: '*/*',
    //       ip_address: process.env.IP_ADDRESS,
    //       client_id: process.env.client_id,
    //       client_secret: process.env.client_secret,
    //       gstin: process.env.GSTIN,
    //     },
    //   }
    // );

    // console.log(authGet);
    console.log(ewbLists);
    const token = await getEwbToken();
    const responses = await Promise.all(
      ewbLists.map((ewbNo) =>
        axios.get(
          'https://api.whitebooks.in/ewaybillapi/v1.03/ewayapi/getewaybill',
          {
            params: {
              email: envText(process.env.email),
              ewbNo,
            },
            headers: ewbAuthHeaders({ token }),
          }
        )
      )
    );

    const result = responses.map(obj => obj.data);

    return result;


    //    const response = await axios.get(
    //   `https://api.whitebooks.in/ewayapi/GetEwayBill`,
    //   {
    //     params: { ewbNo },
    //     headers: {
    //       'client-id': 'EWBP42c05bd4-f7a7-456d-b5b2-b043c79d7b74' || process.env.CLIENT_ID,
    //       'client-secret': 'EWBPba531f90-bae9-420e-9a5b-7f4a87e73f03' || process.env.CLIENT_SECRET,
    //       'gstin': '06AADCT6685Q1ZG' || process.env.GSTIN,
    //       'authtoken': process.env.AUTH_TOKEN
    //     }
    //   }
    // );

  } catch (error) {
    console.error(
      'E-Way Bill Fetch Error:',
      error.response?.data || error.message
    );
    throw error;
  }
};

/* ================= EXTEND E-WAY BILL VALIDITY ================= */

// POST /ewaybillapi/v1.03/ewayapi/extendvalidity?email=<email>
// Extends the validity of an existing e-way bill using Whitebooks ewayapi.
// Follows the same header/auth pattern as the other eway APIs in this file.
const extendEwayBillValidity = async (body) => {
  try {
    const {
      fromPlace,
      fromPincode,
      fromState,
      remainingDistance,
      ewbNo,
      extnRsnCode,
      extnRemarks,
      vehicleNo,
      transDocNo,
      transDocDate,
      transMode,
      consignmentStatus,
      transitType,
      addressLine1,
      addressLine2,
      addressLine3,
    } = body || {};

    if (!ewbNo) {
      const err = new Error('ewbNo is required');
      err.statusCode = 400;
      throw err;
    }

    const email = envText(process.env.email);

    const response = await axios.post(
      `https://api.whitebooks.in/ewaybillapi/v1.03/ewayapi/extendvalidity?email=${encodeURIComponent(email)}`,
      {
        fromPlace,
        fromPincode,
        fromState,
        remainingDistance,
        ewbNo,
        extnRsnCode,
        extnRemarks,
        vehicleNo,
        transDocNo,
        transDocDate,
        transMode,
        consignmentStatus,
        transitType,
        addressLine1,
        addressLine2,
        addressLine3,
      },
      {
        headers: {
          ...ewbLoginHeaders(),
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        timeout: 45000,
        validateStatus: () => true,
      }
    );

    return response.data;
  } catch (error) {
    console.error(
      'E-Way Bill Extend Validity Error:',
      error.response?.data || error.message
    );
    throw error;
  }
};

const getDocketsForBilling = async ({
  tenant_id,
  loc_code,
  customer_ids = [],
  customer_name = "",
  billed_mode = "unbilled",
  pay_type = "",
  require_delivery_note = true,
  from_date = null,
  to_date = null,
}) => {
  const loc = String(loc_code || "").trim().toUpperCase();
  const name = String(customer_name || "").trim().toLowerCase();
  const rawIds = (Array.isArray(customer_ids) ? customer_ids : String(customer_ids || "").split(","))
    .map((v) => String(v ?? "").trim())
    .filter((v) => v && v !== "0");
  const numIds = rawIds.map((v) => Number(v)).filter((n) => Number.isFinite(n));

  // TBB bills the consignee in two cases. Same from and to: consignee CMF is Y
  // and consignor CMF is not. A different destination whose pay location is that
  // destination is billed to the consignee.
  const billConsignee = `
    UPPER(TRIM(COALESCE(d.docket_pay_type, ''))) IN ('', 'TBB')
    AND (
      (
        UPPER(TRIM(SPLIT_PART(COALESCE(d.docket_loc::text, ''), ' - ', 1))) <> ''
        AND UPPER(TRIM(SPLIT_PART(COALESCE(d.docket_loc::text, ''), ' - ', 1)))
            = UPPER(TRIM(SPLIT_PART(COALESCE(d.docket_to_loc::text, ''), ' - ', 1)))
        AND UPPER(TRIM(COALESCE(cnee.cmf_flag, ''))) IN ('Y', 'YES', '1')
        AND UPPER(TRIM(COALESCE(cnor.cmf_flag, ''))) NOT IN ('Y', 'YES', '1')
      )
      OR (
        UPPER(TRIM(SPLIT_PART(COALESCE(d.docket_to_loc::text, ''), ' - ', 1))) <> ''
        AND UPPER(TRIM(SPLIT_PART(COALESCE(d.docket_loc::text, ''), ' - ', 1)))
            <> UPPER(TRIM(SPLIT_PART(COALESCE(d.docket_to_loc::text, ''), ' - ', 1)))
        AND UPPER(TRIM(SPLIT_PART(COALESCE(d.docket_pay_loc::text, ''), ' - ', 1)))
            = UPPER(TRIM(SPLIT_PART(COALESCE(d.docket_to_loc::text, ''), ' - ', 1)))
      )
    )
  `;

  const query = db("sss.sst_docket as d")
    .leftJoin("sss.ssm_business_partner as cnor", "d.cnor_id", "cnor.record_id")
    .leftJoin("sss.ssm_business_partner as cnee", "d.cnee_id", "cnee.record_id")
    .select(
      "d.*",
      "cnor.bp_name as cnor_name",
      "cnor.bp_grp_code as cnor_grp_code",
      "cnor.cmf_flag as cnor_cmf_flag",
      "cnee.bp_name as cnee_name",
      "cnee.bp_grp_code as cnee_grp_code",
      "cnee.cmf_flag as cnee_cmf_flag",
      db.raw(`CASE WHEN ${billConsignee} THEN cnee.record_id ELSE cnor.record_id END as bill_customer_id`),
      db.raw(`CASE WHEN ${billConsignee} THEN cnee.bp_name ELSE cnor.bp_name END as bill_customer_name`),
      db.raw(`CASE WHEN ${billConsignee} THEN cnee.bp_grp_code ELSE cnor.bp_grp_code END as bill_customer_code`)
    )
    .where({ "d.record_status": 0 });

  query.joinRaw(`LEFT JOIN LATERAL (
      SELECT dn.delivery_status
        FROM sss.sst_dly_note dn
       WHERE dn.docket_no = d.docket_no
       ORDER BY dn.record_id DESC
       LIMIT 1
    ) bill_dly ON TRUE`)
    .select("bill_dly.delivery_status as delivery_status");

  if (tenant_id) {
    applyTenant(query, "d.tenant_id", tenant_id);
  }

  if (rawIds.length || name) {
    query.andWhere((q) => {
      if (numIds.length) {
        q.whereIn("d.cnor_id", numIds).orWhereIn("d.cnee_id", numIds);
      }
      if (name) {
        q.orWhereRaw("LOWER(TRIM(COALESCE(cnor.bp_name, ''))) = ?", [name])
          .orWhereRaw("LOWER(TRIM(COALESCE(cnee.bp_name, ''))) = ?", [name]);
      }
    });
  }

  if (loc) {
    query.andWhere((q) => {
      q.whereRaw("UPPER(TRIM(COALESCE(d.docket_loc::text, ''))) = ?", [loc])
        .orWhereRaw("UPPER(SPLIT_PART(TRIM(COALESCE(d.docket_pay_loc, '')::text), ' - ', 1)) = ?", [loc])
        .orWhereRaw("d.docket_no ILIKE ?", [`${loc}CN%`]);
    });
  }

  const payType = String(pay_type || "").trim().toUpperCase();
  if (payType) {
    query.andWhereRaw("UPPER(TRIM(COALESCE(d.docket_pay_type, ''))) = ?", [payType]);
  }

  if (from_date) {
    query.andWhereRaw("d.docket_date::date >= ?::date", [from_date]);
  }
  if (to_date) {
    query.andWhereRaw("d.docket_date::date <= ?::date", [to_date]);
  }

  const requireNote = require_delivery_note !== false
    && String(require_delivery_note).toLowerCase() !== "false"
    && String(require_delivery_note) !== "0";
  if (requireNote) {
    query.whereExists(function () {
      this.select(db.raw("1"))
        .from("sss.sst_dly_note as n")
        .whereRaw("n.docket_no = d.docket_no");
    });
  }

  if (billed_mode === "unbilled") {
    query.whereNotExists(function () {
      this.select(db.raw("1"))
        .from("sss.sst_invoice_dtl as i")
        .whereRaw("i.docket_no = d.docket_no");
    });
  } else if (billed_mode === "billed") {
    query.whereExists(function () {
      this.select(db.raw("1"))
        .from("sss.sst_invoice_dtl as i")
        .whereRaw("i.docket_no = d.docket_no");
    });
  }

  return query.orderByRaw(`
    COALESCE(NULLIF(RIGHT(REGEXP_REPLACE(COALESCE(d.docket_no, '')::text, '[^0-9]', '', 'g'), 6), '')::bigint, 0) ASC,
    d.docket_no ASC
  `);
};

const getAllDockets = async (tenant_id, cnor_cnee, loc_code) => {
  const query = db('sss.sst_docket as d')
    .select('d.*')
    .where({ 'd.record_status': 0 })
    .orderBy('d.aud_date', 'desc');
  if (tenant_id) {
    applyTenant(query, 'd.tenant_id', tenant_id);
  }
  const loc = String(loc_code || '').split(' - ')[0].trim();
  if (loc) {
    query.andWhereRaw('UPPER(TRIM(d.docket_loc::text)) = UPPER(TRIM(?))', [loc]);
  }
  if (cnor_cnee) {
    query.leftJoin('sss.ssm_business_partner as cnor', 'd.cnor_id', 'cnor.record_id')
      .leftJoin('sss.ssm_business_partner as cnee', 'd.cnee_id', 'cnee.record_id')
      .select(
        'cnor.bp_name as cnor_name',
        'cnee.bp_name as cnee_name',
      );
  }
  // Latest delivery note carries POD Front (pod_url) and POD Back (pod_back_url).
  query.joinRaw(`LEFT JOIN (
      SELECT dn.docket_no, dn.pod_url, dn.pod_back_url
        FROM sss.sst_dly_note dn
       WHERE dn.record_id = (
             SELECT MAX(d2.record_id)
               FROM sss.sst_dly_note d2
              WHERE d2.docket_no = dn.docket_no
       )
    ) pod ON pod.docket_no = d.docket_no`)
    .select('pod.pod_url as pod_url', 'pod.pod_back_url as pod_back_url');
  // First e-way bill on the docket. Later bills stay off this report.
  query.joinRaw(`LEFT JOIN LATERAL (
      SELECT e.ewb_no::text AS ewb_no,
             e.ewb_valid_upto AS ewb_valid
        FROM sss.sst_docket_ewb e
       WHERE e.docket_no = d.docket_no
         AND (e.tenant_id = d.tenant_id OR (d.tenant_id = 1 AND e.tenant_id IS NULL))
         AND NULLIF(TRIM(e.ewb_no::text), '') IS NOT NULL
       ORDER BY e.aud_date ASC NULLS LAST, e.rec_id ASC
       LIMIT 1
    ) ewb ON true`)
    .select(
      db.raw(`SPLIT_PART(TRIM(ewb.ewb_no), ',', 1) as ewb_no`),
      'ewb.ewb_valid as ewb_valid',
      db.raw(`EXISTS (
        SELECT 1 FROM sss.sst_invoice_dtl dtl
         WHERE UPPER(TRIM(COALESCE(dtl.docket_no::text, ''))) = UPPER(TRIM(COALESCE(d.docket_no::text, '')))
           AND NULLIF(TRIM(COALESCE(dtl.docket_no::text, '')), '') IS NOT NULL
      ) AS has_bill`),
      db.raw(`EXISTS (
        SELECT 1 FROM sss.sst_mr_dtl r
         WHERE UPPER(TRIM(COALESCE(r.docket_no::text, ''))) = UPPER(TRIM(COALESCE(d.docket_no::text, '')))
           AND NULLIF(TRIM(COALESCE(r.docket_no::text, '')), '') IS NOT NULL
      ) AS has_mr`)
    );
  return query;
};

const getDocketById = async ({ docket_no, docket_loc, docket_date }, tenant_id) => {
  const query = db('sss.sst_docket').where({ docket_no, docket_loc, docket_date, record_status: 0 });
  if (tenant_id) query.andWhere({ tenant_id });
  return query.first();
};

const getDocketByRecId = async (rec_id, tenant_id, docketNo) => {
  const query = db('sss.sst_docket as d')
    .leftJoin('sss.ssm_business_partner as cnor', 'd.cnor_id', 'cnor.record_id')
    .leftJoin('sss.ssm_business_partner as cnee', 'd.cnee_id', 'cnee.record_id')
    .leftJoin('sss.ssm_user as u', db.raw('CAST(d.aud_user AS INTEGER)'), 'u.rec_id')
    .select(
      'd.*',
      db.raw(`(SELECT STRING_AGG(ewb_no::text, ', ' ORDER BY ewb_no) FROM sss.sst_docket_ewb WHERE docket_no = d.docket_no) as ewb_no`),
      'cnor.record_id as cnor_id',
      'cnor.bp_name as cnor_name',
      'cnor.bp_addres as cnor_address',
      'cnor.bp_city as cnor_city',
      'cnor.bp_state as cnor_state',
      'cnor.bp_pincode as cnor_pincode',
      'cnor.bp_gstin as cnor_gstin',
      db.raw('COALESCE(d.cnor_mob, cnor.bp_mobile1) as cnor_mob'),
      'cnee.record_id as cnee_id',
      'cnee.bp_name as cnee_name',
      'cnee.bp_addres as cnee_address',
      'cnee.bp_city as cnee_city',
      'cnee.bp_state as cnee_state',
      'cnee.bp_pincode as cnee_pincode',
      'cnee.bp_gstin as cnee_gstin',
      db.raw('COALESCE(d.cnee_mob, cnee.bp_mobile1) as cnee_mob'),
      'u.user_name as prepare_by',
      'd.aud_date as prepare_date'
    );
  if (rec_id) query.andWhere({ 'd.rec_id': rec_id, 'd.record_status': 0 })
  if (docketNo) query.andWhere({ 'd.docket_no': docketNo });
  if (tenant_id) query.andWhere({ 'd.tenant_id': tenant_id });
  return query.first();
};

const isConnReset = (err) =>
  err?.code === 'ECONNRESET' || /ECONNRESET/i.test(String(err?.message || ''));

// A dropped database socket surfaces as ECONNRESET. Run the read once more
// so the pool opens a fresh connection instead of failing the screen.
const readWithRetry = async (fn) => {
  try {
    return await fn();
  } catch (err) {
    if (!isConnReset(err)) throw err;
    return fn();
  }
};

const getDocketByNo = async (docket_no, tenant_id) => readWithRetry(async () => {
  const query = db('sss.sst_docket as d')
    .leftJoin('sss.ssm_business_partner as cnor', 'd.cnor_id', 'cnor.record_id')
    .leftJoin('sss.ssm_business_partner as cnee', 'd.cnee_id', 'cnee.record_id')
    .leftJoin('sss.ssm_user as u', db.raw('CAST(d.aud_user AS INTEGER)'), 'u.rec_id')
    .where({ 'd.docket_no': docket_no, 'd.record_status': 0 })
    .select(
      'd.*',
      db.raw(`(SELECT STRING_AGG(ewb_no::text, ', ' ORDER BY ewb_no) FROM sss.sst_docket_ewb WHERE docket_no = d.docket_no) as ewb_no`),
      'cnor.record_id as cnor_id',
      'cnor.bp_name as cnor_name',
      'cnor.bp_addres as cnor_address',
      'cnor.bp_city as cnor_city',
      'cnor.bp_state as cnor_state',
      'cnor.bp_pincode as cnor_pincode',
      'cnor.bp_gstin as cnor_gstin',
      db.raw('COALESCE(d.cnor_mob, cnor.bp_mobile1) as cnor_mob'),
      'cnee.record_id as cnee_id',
      'cnee.bp_name as cnee_name',
      'cnee.bp_addres as cnee_address',
      'cnee.bp_city as cnee_city',
      'cnee.bp_state as cnee_state',
      'cnee.bp_pincode as cnee_pincode',
      'cnee.bp_gstin as cnee_gstin',
      db.raw('COALESCE(d.cnee_mob, cnee.bp_mobile1) as cnee_mob'),
      'u.user_name as prepare_by',
      'd.aud_date as prepare_date'
    );
  if (tenant_id) query.andWhere({ 'd.tenant_id': tenant_id });
  return query.first();
});

const getDocketDetails = async ({ docket_no, docket_loc, docket_date }, tenant_id) => {
  const query = db('sss.sst_docket_dtl').where({ docket_no, docket_loc, docket_date, record_status: 0 });
  if (tenant_id) query.andWhere({ tenant_id });
  return query;
};

/* ================= HELPERS ================= */

const NUMERIC_DOCKET_FIELDS = [
  'docket_act_wt', 'docket_chrg_wt',
  'docket_rate', 'docket_tot_amt', 'docket_inv_value',
  'docket_insurance_amt', 'docket_po_amt', 'docket_transit_days',
  'docket_crtns', 'docket_bndls', 'docket_bags',
  'docket_loose', 'docket_other', 'docket_tot_pkgs',
  'dim_length', 'dim_breadth', 'dim_height',
  'cnor_mob', 'cnee_mob',
];

const sanitizeDocketData = (data) => {
  const sanitized = { ...data };
  for (const field of NUMERIC_DOCKET_FIELDS) {
    if (field in sanitized) {
      const val = sanitized[field];
      if (val === '' || val === undefined || val === null) {
        sanitized[field] = null;
      } else {
        const num = Number(val);
        sanitized[field] = isNaN(num) ? null : num;
      }
    }
  }
  if ('docket_act_wt' in sanitized && sanitized.docket_act_wt === null) sanitized.docket_act_wt = 1;
  if ('docket_chrg_wt' in sanitized && sanitized.docket_chrg_wt === null) sanitized.docket_chrg_wt = 1;
  if ('docket_po_date' in sanitized && !sanitized.docket_po_date) sanitized.docket_po_date = null;
  // Coerce FK id fields to integer or null
  for (const field of ['cnor_id', 'cnee_id']) {
    if (field in sanitized) {
      const val = sanitized[field];
      if (val === '' || val === undefined || val === null) {
        sanitized[field] = null;
      } else {
        const num = parseInt(val, 10);
        sanitized[field] = isNaN(num) ? null : num;
      }
    }
  }
  return sanitized;
};

/* ================= CREATE ================= */

const createDocket = async (body, trx = db) => {
  let query = trx('sss.sst_docket').insert({
    ...sanitizeDocketData({ ...body }),
    aud_date: new Date()
  }).returning(['docket_no', 'docket_loc', 'docket_date', 'division_code']);
  return query;
};

const createDocketDetails = async (details, trx = db) => {
  return trx('sss.sst_docket_dtl').insert(details);
};

/* ================= UPDATE ================= */

const updateDocket = async (keys, data, trx = db) => {
  return trx('sss.sst_docket')
    .where(keys)
    .update({
      ...sanitizeDocketData(data),
      aud_date: new Date()
    });
};

const updateDocketByRecId = async (rec_id, data, trx = db) => {
  // Fetch current keys before updating
  const current = await trx('sss.sst_docket')
    .where({ rec_id })
    .select('docket_no', 'docket_loc', 'docket_date')
    .first();

  if (!current) return null;

  await trx('sss.sst_docket')
    .where({ rec_id })
    .update({
      ...sanitizeDocketData(data),
      aud_date: new Date(),
      aud_user: data.aud_user
    });

  // Update shared fields in dtl rows (no delete)
  const dtlUpdate = {};
  if (data.docket_loc !== undefined) dtlUpdate.docket_loc = data.docket_loc;
  if (data.docket_date !== undefined) dtlUpdate.docket_date = data.docket_date;
  // if (data.company_code !== undefined)  dtlUpdate.company_code  = data.company_code;
  if (data.division_code !== undefined) dtlUpdate.division_code = data.division_code;
  if (data.docket_no !== undefined) dtlUpdate.docket_no = data.docket_no;

  if (Object.keys(dtlUpdate).length > 0) {
    await trx('sss.sst_docket_dtl')
      .where({
        docket_no: current.docket_no,
        docket_loc: current.docket_loc,
        docket_date: current.docket_date
      })
      .update({ ...dtlUpdate, aud_date: new Date(), aud_user: data.aud_user });
  }
};

const deleteDocketDetails = async (keys, trx = db) => {
  return trx('sss.sst_docket_dtl')
    .where(keys)
    .del();
};

/* ================= DELETE ================= */

const deleteDocket = async (keys, trx = db) => {
  // delete child first
  await trx('sss.sst_docket_dtl').where(keys).del();

  return trx('sss.sst_docket')
    .where(keys)
    .update({ record_status: 1 })
};

const PAID_OR_TO_PAY = ['PAID', 'PAID BASIS', 'TO PAY', 'TOPAY', 'TO-PAY'];

const sameBranch = (a, b) => String(a || '').trim().toUpperCase() === String(b || '').trim().toUpperCase();

/* Remove one docket from every live table that stores it.
   A prepared bill always blocks this. A money receipt blocks Paid and To Pay. */
const purgeDocket = async (docketNo, { tenant_id, loc_code } = {}, trx = db) => {
  const no = String(docketNo || '').trim();
  if (!no) {
    const err = new Error('Docket number is required');
    err.status = 400;
    throw err;
  }

  const rows = await trx('sss.sst_docket')
    .whereRaw("UPPER(TRIM(COALESCE(docket_no::text, ''))) = UPPER(TRIM(?))", [no])
    .andWhere({ record_status: 0 });
  const mine = rows.filter((row) => {
    if (loc_code && !sameBranch(row.docket_loc, loc_code)) return false;
    if (tenant_id && !rowOwned(row.tenant_id, tenant_id)) return false;
    return true;
  });
  if (!mine.length) {
    const err = new Error(rows.length ? 'You can only delete dockets of your login branch' : 'Docket not found');
    err.status = rows.length ? 403 : 404;
    throw err;
  }
  const header = mine[0];

  const billed = await trx('sss.sst_invoice_dtl')
    .whereRaw("UPPER(TRIM(COALESCE(docket_no::text, ''))) = UPPER(TRIM(?))", [no])
    .first();
  if (billed) {
    const err = new Error('A bill has been prepared for this docket');
    err.status = 409;
    throw err;
  }

  const pay = String(header.docket_pay_type || '').trim().toUpperCase();
  if (PAID_OR_TO_PAY.includes(pay)) {
    const receipt = await trx('sss.sst_mr_dtl')
      .whereRaw("UPPER(TRIM(COALESCE(docket_no::text, ''))) = UPPER(TRIM(?))", [no])
      .first();
    if (receipt) {
      const err = new Error('A money receipt has been created for this docket');
      err.status = 409;
      throw err;
    }
  }

  const manifests = await trx('sss.sst_mnf_dtl')
    .whereRaw("UPPER(TRIM(COALESCE(dwb_no::text, ''))) = UPPER(TRIM(?))", [no])
    .select('mnf_no', 'mnf_loc', 'mnf_date');

  const dropBy = async (table, column) => {
    await trx(table)
      .whereRaw(`UPPER(TRIM(COALESCE(${column}::text, ''))) = UPPER(TRIM(?))`, [no])
      .del();
  };

  await dropBy('sss.sst_dly_note', 'docket_no');
  await dropBy('sss.sst_docket_charges', 'docket_no');
  await dropBy('sss.sst_docket_dtl', 'docket_no');
  await dropBy('sss.sst_docket_ewb', 'docket_no');
  await dropBy('sss.sst_docket_inv', 'docket_no');
  await dropBy('sss.sst_docket_pkg', 'docket_no');
  const prealloc = trx('sss.sst_docket_preallc')
    .whereRaw("UPPER(TRIM(COALESCE(docket_no::text, ''))) = UPPER(TRIM(?))", [no]);
  applyTenant(prealloc, 'tenant_id', tenant_id);
  await prealloc.del();
  await dropBy('sss.sst_unloading_dtl', 'docket_no');
  await dropBy('sss.ewb_items', 'docket_no');
  await dropBy('sss.ewb_vehicles', 'docket_no');
  await dropBy('sss.sst_mnf_dtl', 'dwb_no');

  const seen = new Set();
  for (const manifest of manifests) {
    const stamp = manifest.mnf_date instanceof Date ? manifest.mnf_date.toISOString() : String(manifest.mnf_date || '');
    const key = `${manifest.mnf_no}|${manifest.mnf_loc}|${stamp}`;
    if (seen.has(key)) continue;
    seen.add(key);
    await trx.raw(`
      UPDATE sss.sst_mnf_hdr h
         SET mnf_no_of_dwb = COALESCE(s.nos, 0),
             mnf_no_of_pkgs = COALESCE(s.pkgs, 0),
             mnf_actual_wt = COALESCE(s.wt, 0)
        FROM (
          SELECT COUNT(*)::numeric AS nos,
                 COALESCE(SUM(mnf_pkgs), 0) AS pkgs,
                 COALESCE(SUM(dwb_actual_wt), 0) AS wt
            FROM sss.sst_mnf_dtl
           WHERE mnf_no = ?
             AND mnf_loc = ?
             AND mnf_date = ?
        ) s
       WHERE h.mnf_no = ?
         AND h.mnf_loc = ?
         AND h.mnf_date = ?
    `, [
      manifest.mnf_no, manifest.mnf_loc, manifest.mnf_date,
      manifest.mnf_no, manifest.mnf_loc, manifest.mnf_date,
    ]);
  }

  await trx('sss.sst_docket').where({ rec_id: header.rec_id }).del();
  return header;
};

/* ================= CHARGES ================= */

const getChargeMaster = async (tenant_id) => {
  const query = db('sss.ssm_charge_master')
    .where({ status: '1' })
    .select('charge_code', 'charge_desc', 'default_rate');
  if (tenant_id) query.andWhere({ tenant_id });
  return query.orderBy('charge_code');
};

const getChargesByDocketId = async (docketNo, tenant_id) => {
  const query = db('sss.sst_docket_charges as dc')
    .leftJoin('sss.ssm_charge_master as cm', 'dc.charge_code', 'cm.charge_code')
    .where({ 'dc.docket_no': docketNo, 'dc.record_status': 0 })
    .select('dc.*', 'cm.charge_desc as charge_name')
    .orderBy('dc.charge_code');
  if (tenant_id) query.andWhere({ 'dc.tenant_id': tenant_id });
  return query;
};

const getChargesByDocketNos = async (docketNos = [], tenant_id) => {
  const nos = (Array.isArray(docketNos) ? docketNos : [])
    .map((n) => String(n || "").trim())
    .filter(Boolean);
  if (nos.length === 0) return [];
  const query = db('sss.sst_docket_charges as dc')
    .leftJoin('sss.ssm_charge_master as cm', 'dc.charge_code', 'cm.charge_code')
    .whereIn('dc.docket_no', nos)
    .andWhere({ 'dc.record_status': 0 })
    .select('dc.*', 'cm.charge_desc as charge_name')
    .orderBy('dc.docket_no')
    .orderBy('dc.charge_code');
  if (tenant_id) query.andWhere({ 'dc.tenant_id': tenant_id });
  return query;
};

const getDocketRatesByNos = async (docketNos = [], tenant_id) => {
  const nos = (Array.isArray(docketNos) ? docketNos : [])
    .map((n) => String(n || "").trim())
    .filter(Boolean);
  if (nos.length === 0) return [];
  const query = db('sss.sst_docket')
    .distinctOn(db.raw('UPPER(TRIM(docket_no::text))'))
    .whereIn('docket_no', nos)
    .andWhere({ record_status: 0 })
    .select('docket_no', 'docket_rate', 'docket_rate_uom')
    .orderByRaw('UPPER(TRIM(docket_no::text)), rec_id DESC');
  applyTenant(query, 'tenant_id', tenant_id);
  return query;
};

const createCharge = async (docketNo, chargeData, trx = db) => {
  return trx('sss.sst_docket_charges')
    .insert({
      docket_no: docketNo,
      charge_code: chargeData.charge_code,
      user_code: chargeData.user_code,
      charge_amt: chargeData.charge_amt,
      tenant_id: chargeData.tenant_id || null,
      aud_date: new Date()
    })
    .returning('*');
};

const updateCharge = async (chargeId, chargeData, trx = db, tenant_id) => {
  const query = trx('sss.sst_docket_charges').where({ rec_id: chargeId });
  if (tenant_id) query.andWhere({ tenant_id });
  return query.update({
    charge_code: chargeData.charge_code,
    user_code: chargeData.user_code,
    charge_amt: chargeData.charge_amt,
    aud_date: new Date()
  }).returning('*');
};

const deleteCharge = async (chargeId, trx = db, tenant_id) => {
  const query = trx('sss.sst_docket_charges').where({ rec_id: chargeId });
  if (tenant_id) query.andWhere({ tenant_id });
  return query.update({ record_status: 1 });
};

/* ================= DOCKET INVOICES (sst_docket_inv) ================= */

// Calendar date written to sst_docket_ewb. API dates are DD/MM/YYYY.
const EWB_SAVE_DATE_FORMATS = [
  'YYYY-MM-DD',
  'YYYY-MM-DDTHH:mm:ss.SSSZ',
  'DD/MM/YYYY hh:mm:ss A',
  'DD/MM/YYYY HH:mm:ss',
  'DD/MM/YYYY',
  'DD-MMM-YYYY',
  'DD-MMM-YY',
];

const toEwbIsoDate = (val) => {
  if (!val) return null;
  const m = moment(val, EWB_SAVE_DATE_FORMATS, true);
  return m.isValid() ? m.format('YYYY-MM-DD') : null;
};

// Normalise any accepted date input to YYYY-MM-DD, or null when unusable
const normalizeInvDate = (val) => {
  if (!val) return null;
  if (val instanceof Date && !isNaN(val.getTime())) return moment(val).format('YYYY-MM-DD');
  const m = moment(val, [
    'YYYY-MM-DD',
    'MM/DD/YYYY',
    'DD/MM/YYYY',
    'DD-MMM-YYYY',
    'DD-MMM-YY',
    'YYYY-MM-DDTHH:mm:ss.SSSZ',
  ], true);
  if (m.isValid()) return m.format('YYYY-MM-DD');
  const loose = moment(val);
  return loose.isValid() ? loose.format('YYYY-MM-DD') : null;
};

const getDocketInvoices = async (docketNo, tenant_id) => {
  const query = db('sss.sst_docket_inv as inv')
    .leftJoin('sss.sst_ewb_hdr as ewb', db.raw('ewb."EWB_NO"::text'), db.raw('inv.ewb_no::text'))
    .where({ 'inv.docket_no': docketNo })
    .select(
      'inv.*',
      db.raw(`COALESCE(
        (SELECT de.ewb_valid_upto
           FROM sss.sst_docket_ewb de
          WHERE de.docket_no = inv.docket_no
            AND de.ewb_no::text = inv.ewb_no::text
            AND (de.tenant_id = inv.tenant_id OR (inv.tenant_id = 1 AND de.tenant_id IS NULL))
          ORDER BY de.aud_date DESC NULLS LAST
          LIMIT 1),
        ewb."EWB_VALID_UPTO"
      ) as ewb_valid`),
      db.raw(`(
        SELECT de.ewb_date
          FROM sss.sst_docket_ewb de
         WHERE de.docket_no = inv.docket_no
           AND de.ewb_no::text = inv.ewb_no::text
           AND (de.tenant_id = inv.tenant_id OR (inv.tenant_id = 1 AND de.tenant_id IS NULL))
         ORDER BY de.aud_date DESC NULLS LAST
         LIMIT 1
      ) as ewb_date`)
    );
  if (tenant_id) applyTenant(query, 'inv.tenant_id', tenant_id);
  return query.orderBy('inv.sr_no', 'asc');
};

const listDocketInvoiceNos = async (docketNos = []) => {
  const nos = [...new Set(
    (Array.isArray(docketNos) ? docketNos : String(docketNos || '').split(','))
      .map((n) => String(n || '').trim())
      .filter(Boolean)
  )];
  if (!nos.length) return [];
  return db('sss.sst_docket_inv')
    .whereIn('docket_no', nos)
    .whereNotNull('inv_no')
    .select('docket_no', 'inv_no', 'sr_no')
    .orderBy('docket_no', 'asc')
    .orderBy('sr_no', 'asc');
};

const listDocketVehicles = async (docketNos = []) => {
  const nos = [...new Set(
    (Array.isArray(docketNos) ? docketNos : String(docketNos || '').split(','))
      .map((n) => String(n || '').trim())
      .filter(Boolean)
  )];
  if (!nos.length) return [];
  // FTL dockets store the truck on the docket. Other dockets take the
  // earliest non-delivery manifest vehicle, then a local delivery if that
  // is the only truck on the docket.
  const result = await db.raw(`
    SELECT d.docket_no,
           d.docket_load_type,
           COALESCE(NULLIF(TRIM(d.veh_no), ''), m.desp_veh_no, '') AS veh_no,
           COALESCE(
             NULLIF(TRIM(d.veh_type), ''),
             NULLIF(TRIM(vm.lry_vehicle_type), ''),
             NULLIF(TRIM(typed.veh_type), ''),
             ''
           ) AS veh_type
      FROM sss.sst_docket d
      LEFT JOIN LATERAL (
        SELECT h.desp_veh_no
          FROM sss.sst_mnf_dtl dt
          JOIN sss.sst_mnf_hdr h
            ON h.mnf_no = dt.mnf_no
           AND h.mnf_loc = dt.mnf_loc
           AND h.mnf_date = dt.mnf_date
         WHERE dt.dwb_no = d.docket_no
           AND COALESCE(h.record_status, 0) = 0
           AND NULLIF(TRIM(COALESCE(h.desp_veh_no, '')), '') IS NOT NULL
         ORDER BY CASE WHEN LOWER(TRIM(COALESCE(h.mnf_type, ''))) = 'ld' THEN 1 ELSE 0 END,
                  h.mnf_date ASC, h.mnf_no ASC
         LIMIT 1
      ) m ON TRUE
      LEFT JOIN LATERAL (
        SELECT v.lry_vehicle_type
          FROM sss.ssm_vehicle_master v
         WHERE REPLACE(UPPER(TRIM(COALESCE(v.lry_regis_no, ''))), ' ', '')
             = REPLACE(UPPER(TRIM(COALESCE(NULLIF(TRIM(d.veh_no), ''), m.desp_veh_no, ''))), ' ', '')
           AND NULLIF(TRIM(COALESCE(v.lry_vehicle_type, '')), '') IS NOT NULL
         ORDER BY v.rec_id DESC
         LIMIT 1
      ) vm ON TRUE
      LEFT JOIN LATERAL (
        SELECT dk.veh_type
          FROM sss.sst_docket dk
         WHERE dk.record_status = 0
           AND REPLACE(UPPER(TRIM(COALESCE(dk.veh_no, ''))), ' ', '')
             = REPLACE(UPPER(TRIM(COALESCE(NULLIF(TRIM(d.veh_no), ''), m.desp_veh_no, ''))), ' ', '')
           AND NULLIF(TRIM(COALESCE(dk.veh_type, '')), '') IS NOT NULL
         GROUP BY dk.veh_type
         ORDER BY COUNT(*) DESC, dk.veh_type
         LIMIT 1
      ) typed ON TRUE
     WHERE d.docket_no = ANY(?)
       AND d.record_status = 0
  `, [nos]);
  return result.rows || [];
};

// sst_docket_inv is keyed by docket number, location, docket date, invoice
// number and invoice date. An edit used to insert a second copy whenever the
// form date did not match the stored docket date, and the old copy stayed.
// Replace the whole set for this docket, stamped with the docket's own date.
const saveDocketInvoices = async (docketNo, header, rows, tenant_id, trx = db) => {
  if (!docketNo) throw new Error('Docket number is required to save invoices');

  const found = await trx.raw(
    `SELECT docket_loc, to_char(docket_date, 'YYYY-MM-DD') AS docket_date
       FROM sss.sst_docket
      WHERE UPPER(TRIM(docket_no::text)) = UPPER(TRIM(?))
        AND COALESCE(record_status, 0) = 0
      ORDER BY rec_id DESC
      LIMIT 1`,
    [docketNo]
  );
  const stored = found.rows?.[0] || {};
  const docketLoc = stored.docket_loc || header?.docket_loc;
  const docketDate = stored.docket_date || normalizeInvDate(header?.docket_date);
  if (!docketLoc) throw new Error('Docket location is required to save invoices');
  if (!docketDate) throw new Error('Docket date is required to save invoices');

  const userCode = header?.user_code || null;
  const list = Array.isArray(rows) ? rows : [];
  const byInvoice = new Map();

  for (const r of list) {
    const invNo = String(r.inv_no || r.invoice_no || '').trim();
    const invDate = normalizeInvDate(r.inv_date || r.invoice_date);
    if (!invNo || !invDate) continue;
    const mapKey = `${invNo.toUpperCase()}|${invDate}`;
    const ewbNo = String(r.ewb_no || '').trim();
    const invValue = r.inv_value === '' || r.inv_value == null ? null : parseFloat(r.inv_value) || 0;
    const existing = byInvoice.get(mapKey);
    if (existing) {
      const ewbs = new Set(
        [...String(existing.ewb_no || '').split(','), ...ewbNo.split(',')]
          .map((s) => s.trim())
          .filter(Boolean)
      );
      existing.ewb_no = [...ewbs].join(',') || null;
      if (invValue != null) existing.inv_value = invValue;
      continue;
    }
    byInvoice.set(mapKey, {
      docket_no: docketNo,
      docket_loc: docketLoc,
      docket_date: docketDate,
      inv_no: invNo,
      inv_date: invDate,
      inv_value: invValue,
      ewb_no: ewbNo || null,
      tenant_id: tenant_id || r.tenant_id || null,
      company_code: r.company_code ?? header?.company_code ?? null,
      division_code: r.division_code ?? header?.division_code ?? null,
      record_created_by: userCode,
      record_created_on: new Date(),
      record_updated_by: userCode,
      record_updated_on: new Date(),
    });
  }

  const remove = trx('sss.sst_docket_inv')
    .whereRaw("UPPER(TRIM(docket_no::text)) = UPPER(TRIM(?))", [docketNo]);
  if (tenant_id) applyTenant(remove, 'tenant_id', tenant_id);
  await remove.del();

  const insertRows = [...byInvoice.values()].map((row, index) => ({ ...row, sr_no: index + 1 }));
  if (insertRows.length) await trx('sss.sst_docket_inv').insert(insertRows);

  return getDocketInvoices(docketNo, tenant_id);
};

// Invoices already on the docket, plus any e-way bill linked to the docket
// that does not yet have an invoice row.
const getDocketEwbUpdateRows = async (docketNo, tenant_id) => readWithRetry(async () => {
  const invoices = await getDocketInvoices(docketNo, tenant_id);
  const ewbQ = db('sss.sst_docket_ewb').where({ docket_no: docketNo });
  if (tenant_id) ewbQ.andWhere({ tenant_id });
  const ewbs = await ewbQ.orderBy('aud_date', 'asc');
  const byNo = new Map(ewbs.map((e) => [String(e.ewb_no || '').trim(), e]));
  const covered = new Set();
  const invoiceRows = invoices.map((inv) => {
    const nos = String(inv.ewb_no || '').split(/[, ]+/).map((s) => s.trim()).filter(Boolean);
    nos.forEach((n) => covered.add(n));
    const linked = nos.map((n) => byNo.get(n)).find(Boolean);
    return {
      ...inv,
      ewb_date: inv.ewb_date || linked?.ewb_date || null,
      ewb_valid: inv.ewb_valid || linked?.ewb_valid_upto || null,
    };
  });
  const extras = ewbs
    .filter((e) => e.ewb_no && !covered.has(String(e.ewb_no).trim()))
    .map((e) => ({
      ewb_no: e.ewb_no,
      ewb_date: e.ewb_date,
      ewb_valid: e.ewb_valid_upto,
      inv_no: e.invoice_no || '',
      inv_date: e.invoice_date,
      inv_value: e.invoice_total,
      sr_no: 1000,
    }));
  return [...invoiceRows, ...extras];
});

const asEwbPin = (v) => {
  if (v == null || String(v).trim() === '') return null;
  const n = Number(String(v).trim());
  return Number.isFinite(n) ? n : null;
};

// Saves the Update EWB Docket grid. Invoice No + Invoice Date are required.
// EWB No is optional, so an invoice can be stored with no e-way bill.
const saveUpdateEwbDocket = async (docketNo, header, rows, tenant_id, division_code, trx = db) => {
  await saveDocketInvoices(docketNo, header, rows, tenant_id, trx);

  const docketDate = normalizeInvDate(header?.docket_date);
  const docketLoc = header?.docket_loc || null;
  const list = Array.isArray(rows) ? rows : [];
  const ewbMap = new Map();

  for (const r of list) {
    const ewbNos = String(r.ewb_no || '').split(/[, ]+/).map((s) => s.trim()).filter(Boolean);
    const invNo = String(r.inv_no || r.invoice_no || '').trim();
    const invDate = normalizeInvDate(r.inv_date || r.invoice_date);
    if (!ewbNos.length || !invNo || !invDate) continue;
    const valid = normalizeInvDate(r.ewb_valid || r.ewb_valid_upto);
    const ewbDate = normalizeInvDate(r.ewb_date);
    const invValue = r.inv_value === '' || r.inv_value == null ? 0 : parseFloat(r.inv_value) || 0;
    for (const ewbNo of ewbNos) {
      if (!ewbMap.has(ewbNo)) {
        ewbMap.set(ewbNo, {
          ewb_no: ewbNo,
          ewb_date: ewbDate,
          ewb_valid_upto: valid,
          invoice_no: invNo,
          invoice_date: invDate,
          invoice_total: invValue,
          docket_date: docketDate,
          docket_loc: docketLoc,
        });
      } else {
        const current = ewbMap.get(ewbNo);
        if (!current.ewb_valid_upto && valid) current.ewb_valid_upto = valid;
        if (!current.ewb_date && ewbDate) current.ewb_date = ewbDate;
      }
    }
  }

  for (const row of ewbMap.values()) {
    const existingQ = trx('sss.sst_docket_ewb').where({ ewb_no: row.ewb_no });
    if (tenant_id) existingQ.andWhere({ tenant_id });
    const existing = await existingQ.first();
    if (existing && String(existing.docket_no || '') !== String(docketNo)) {
      const err = new Error(`EWB No. ${row.ewb_no} is already associated with docket ${existing.docket_no}`);
      err.statusCode = 409;
      throw err;
    }
    const patch = {
      ewb_no: row.ewb_no,
      ewb_date: row.ewb_date,
      ewb_valid_upto: row.ewb_valid_upto,
      invoice_no: row.invoice_no,
      invoice_date: row.invoice_date,
      invoice_total: row.invoice_total,
      docket_no: docketNo,
      docket_date: row.docket_date,
      docket_loc: row.docket_loc,
      aud_date: new Date(),
    };
    if (existing) {
      const updateQ = trx('sss.sst_docket_ewb').where({ ewb_no: row.ewb_no });
      if (tenant_id) updateQ.andWhere({ tenant_id });
      await updateQ.update(patch);
    } else {
      await trx('sss.sst_docket_ewb').insert({
        ...patch,
        cnor_name: header?.cnor_name || '',
        cnor_address: header?.cnor_address || '',
        cnor_gstin: header?.cnor_gstin || '',
        cnor_pincode: asEwbPin(header?.cnor_pincode),
        cnee_name: header?.cnee_name || '',
        cnee_address: header?.cnee_address || '',
        cnee_gstin: header?.cnee_gstin || '',
        cnee_pincode: asEwbPin(header?.cnee_pincode),
        cgst: 0,
        sgst: 0,
        igst: 0,
        cess: 0,
        product_name: '',
        hsn_code: '',
        quantity: 0,
        tenant_id: tenant_id || null,
        division_code: division_code || header?.division_code || null,
      });
    }
  }

  const linkedQ = trx('sss.sst_docket_ewb').where({ docket_no: docketNo });
  if (tenant_id) linkedQ.andWhere({ tenant_id });
  const linked = await linkedQ.select('ewb_no');
  for (const row of linked) {
    const key = row.ewb_no == null ? "" : String(row.ewb_no).trim();
    if (!key || !ewbMap.has(key)) {
      const delQ = trx('sss.sst_docket_ewb').where({ docket_no: docketNo, ewb_no: row.ewb_no });
      if (tenant_id) delQ.andWhere({ tenant_id });
      await delQ.del();
    }
  }
};


/* ================= DOCKET PACKAGES (sst_docket_pkg) ================= */

const getDocketPackages = async (docketNo, tenant_id) => {
  const query = db('sss.sst_docket_pkg')
    .where({ docket_no: docketNo, record_status: 0 });
  if (tenant_id) query.andWhere({ tenant_id });
  return query.orderBy('rec_id', 'asc');
};

const saveDocketPackages = async (docketNo, header, rows) => {
  if (!docketNo) throw new Error('Docket number is required to save packages');
  const docketLoc = header?.docket_loc || null;
  const docketDate = header?.docket_date || null;
  const tenantId = header?.tenant_id || null;
  const companyCode = header?.company_code || null;
  const audUser = header?.aud_user || null;

  // Delete existing rows for this docket, then bulk-insert the new set
  await db('sss.sst_docket_pkg').where({ docket_no: docketNo }).del();

  const list = Array.isArray(rows) ? rows : [];
  if (list.length > 0) {
    const inserts = list.map((r) => ({
      docket_no:    docketNo,
      docket_loc:   docketLoc,
      docket_date:  docketDate,
      dim_unit:     r.dim_unit     || null,
      no_of_pkg:    r.no_of_pkg  != null && r.no_of_pkg  !== '' ? parseInt(r.no_of_pkg)       : null,
      dim_length:   r.dim_length   != null && r.dim_length   !== '' ? parseFloat(r.dim_length)   : null,
      dim_breadth:  r.dim_breadth  != null && r.dim_breadth  !== '' ? parseFloat(r.dim_breadth)  : null,
      dim_height:   r.dim_height   != null && r.dim_height   !== '' ? parseFloat(r.dim_height)   : null,
      tenant_id:    tenantId,
      company_code: companyCode,
      aud_date:     new Date(),
      aud_user:     audUser,
      record_status: 0,
    }));
    await db('sss.sst_docket_pkg').insert(inserts);
  }

  return getDocketPackages(docketNo, tenantId);
};

/* ================= EWAY BILL DB OPERATIONS ================= */

const updateEwayBillByRecId = async (rec_id, data, trx = db) => {
  const ewb_date = toEwbIsoDate(data.ewb_date);
  const ewb_valid_upto = toEwbIsoDate(data.ewb_valid);
  const invoice_date = toEwbIsoDate(data.inv_date);
  const { tenant_id, docket_no } = data;
  const parseDate2 = (val) => {
    if (!val) return undefined;
    const m = moment(val, ['YYYY-MM-DD', 'DD/MM/YYYY', 'DD/MM/YYYY hh:mm:ss A'], true);
    return m.isValid() ? m.format('YYYY-MM-DD') : undefined;
  };
  const update = {
    ...(data.ewb_no !== undefined && { ewb_no: String(data.ewb_no) }),
    ...(ewb_date && { ewb_date }),
    ...(ewb_valid_upto && { ewb_valid_upto }),
    ...(invoice_date && { invoice_date }),
    ...(data.inv_no !== undefined && { invoice_no: data.inv_no }),
    ...(data.docket_date !== undefined && { docket_date: parseDate2(data.docket_date) }),
    ...(data.docket_loc !== undefined && { docket_loc: data.docket_loc }),
    ...(data.cnor_name !== undefined && { cnor_name: data.cnor_name }),
    ...(data.cnor_address !== undefined && { cnor_address: data.cnor_address }),
    ...(data.cnor_gstin !== undefined && { cnor_gstin: data.cnor_gstin }),
    ...(data.cnor_pincode !== undefined && { cnor_pincode: data.cnor_pincode }),
    // ...(data.cnor_city !== undefined && { cnor_city: data.cnor_city }),
    ...(data.cnee_name !== undefined && { cnee_name: data.cnee_name }),
    ...(data.cnee_address !== undefined && { cnee_address: data.cnee_address }),
    ...(data.cnee_gstin !== undefined && { cnee_gstin: data.cnee_gstin }),
    ...(data.cnee_pincode !== undefined && { cnee_pincode: data.cnee_pincode }),
    // ...(data.cnee_city !== undefined && { cnee_city: data.cnee_city }),
    aud_date: new Date(),
    docket_no
  };
  delete update.rec_id;
  const operation = await trx('sss.sst_docket_ewb').where({ ewb_no: update.ewb_no, tenant_id }).first() ? 'put' : 'post';
  if (operation === 'post') {
    update.tenant_id = tenant_id;
    return trx('sss.sst_docket_ewb').insert(update);
  } else {
    return trx('sss.sst_docket_ewb').where({ ewb_no: update.ewb_no, tenant_id }).update(update);
  }
};

const getEwayBillFromDB = async (ewbNumbers, tenant_id, division_code) => {
  let xyz = await getListEwayDetails(ewbNumbers);

  // Check if any EWB is already linked to a docket
  const existingEwb = await db('sss.sst_docket_ewb')
    .whereIn('ewb_no', ewbNumbers.map(String))
    .select('ewb_no', 'docket_no')
    .first();
  if (existingEwb) {
    const err = new Error(`EWB No. ${existingEwb.ewb_no} is already associated with docket ${existingEwb.docket_no}`);
    err.statusCode = 409;
    err.docket_no = existingEwb.docket_no;
    throw err;
  }

  let apiCalls = false, docketData = null;
  const query = db('sss.sst_ewb_hdr as hdr')
    .whereIn('hdr.EWB_NO', ewbNumbers.map(String))
    .select(
      'hdr.*',
      db.raw('(SELECT JSON_AGG(d.*) FROM sss.sst_ewb_dtl d WHERE d."EWB_NO" = hdr."EWB_NO") AS dtl_rows')
    );
  if (tenant_id) query.andWhere({ 'hdr.tenant_id': tenant_id });
  let results = await query;
  if (results.length) {
    const firstWithDtl = results.find(r => Array.isArray(r.dtl_rows) && r.dtl_rows.length);
    if (firstWithDtl) {
      const ewbDtl = firstWithDtl.dtl_rows[0];

      const cnorGstin = ewbDtl?.CNOR_GSTIN || null;
      const cnorName = ewbDtl?.FROM_CUST_NAME || null;
      const cnorPincode = ewbDtl?.FROM_PINCODE ? String(ewbDtl.FROM_PINCODE) : null;
      let cnorBp = null;
      if (cnorGstin || cnorName) {
        if (cnorGstin) {
          const cnorQuery = db('sss.ssm_business_partner')
            .where({ bp_gstin: cnorGstin, tenant_id })
            .select('record_id');
          if (cnorPincode) cnorQuery.andWhere({ bp_pincode: cnorPincode });
          cnorBp = await cnorQuery.first();
        }
        if (!cnorBp && cnorName) {
          cnorBp = await db('sss.ssm_business_partner')
            .whereRaw('LOWER(bp_name) = LOWER(?)', [cnorName])
            .where({ tenant_id })
            .select('record_id')
            .first();
        }
        if (!cnorBp) {
          const [inserted] = await db('sss.ssm_business_partner').insert({
            bp_name: cnorName,
            bp_gstin: cnorGstin,
            bp_addres: ewbDtl?.FROM_ADDRESS || null,
            bp_city: ewbDtl?.FROM_PLACE || null,
            bp_pincode: ewbDtl?.FROM_PINCODE ? String(ewbDtl.FROM_PINCODE) : null,
            bp_state: ewbDtl?.FROM_STATE || null,
            // record_status: 0,
            tenant_id,
            // aud_date: new Date()
          }).returning(['record_id', 'bp_name', 'bp_gstin']);
          cnorBp = inserted;
        }
      }

      const cneeGstin = ewbDtl?.CNEE_GSTIN || null;
      const cneeName = ewbDtl?.TO_CUST_NAME || null;
      const cneePincode = ewbDtl?.TO_PINCODE ? String(ewbDtl.TO_PINCODE) : null;
      let cneeBp = null;
      if (cneeGstin || cneeName) {
        if (cneeGstin) {
          const cneeQuery = db('sss.ssm_business_partner')
            .where({ bp_gstin: cneeGstin, tenant_id })
            .select('record_id');
          if (cneePincode) cneeQuery.andWhere({ bp_pincode: cneePincode });
          cneeBp = await cneeQuery.first();
        }
        if (!cneeBp && cneeName) {
          cneeBp = await db('sss.ssm_business_partner')
            .whereRaw('LOWER(bp_name) = LOWER(?)', [cneeName])
            .where({ tenant_id })
            .select('record_id')
            .first();
        }
        if (!cneeBp) {
          const [inserted] = await db('sss.ssm_business_partner').insert({
            bp_name: cneeName,
            bp_gstin: cneeGstin,
            bp_addres: ewbDtl?.TO_ADDRESS || null,
            bp_city: ewbDtl?.TO_PLACE || null,
            bp_pincode: ewbDtl?.TO_PINCODE ? String(ewbDtl.TO_PINCODE) : null,
            bp_state: ewbDtl?.TO_STATE || null,
            record_status: 0,
            tenant_id,
            aud_date: new Date()
          }).returning(['record_id', 'bp_name', 'bp_gstin']);
          cneeBp = inserted;
        }
      }

      docketData = {
        ewb_no: String(firstWithDtl.EWB_NO),
        docket_no: null,
        docket_date: null,
        cnor_id: cnorBp?.record_id ?? null,
        cnor_name: ewbDtl?.FROM_CUST_NAME || null,
        cnor_address: ewbDtl?.FROM_ADDRESS || null,
        cnor_city: ewbDtl?.FROM_PLACE || null,
        cnor_state: ewbDtl?.FROM_STATE || null,
        cnor_pincode: ewbDtl?.FROM_PINCODE || null,
        cnor_gstin: ewbDtl?.CNOR_GSTIN || null,
        cnee_id: cneeBp?.record_id ?? null,
        cnee_name: ewbDtl?.TO_CUST_NAME || null,
        cnee_address: ewbDtl?.TO_ADDRESS || null,
        cnee_city: ewbDtl?.TO_PLACE || null,
        cnee_state: ewbDtl?.TO_STATE || null,
        cnee_pincode: ewbDtl?.TO_PINCODE || null,
        cnee_gstin: ewbDtl?.CNEE_GSTIN || null,
        invoice_no: ewbDtl?.INV_NO || null,
        invoice_date: ewbDtl?.INV_DATE || null,
        invoice_value: ewbDtl?.INV_VALUE ?? null,
      };
    }
  }
  if (!results.length) {
    // If not found in DB, fetch from API
    apiCalls = true;
    let apiResults = await getListEwayDetails(ewbNumbers);
    if (apiResults.find(d => d.data)) {
      results = apiResults.map(({ data }) => ({
        ...data,
        ewb_date: toEwbIsoDate(data.ewb_date || data.ewayBillDate),
        ewb_valid_upto: toEwbIsoDate(data.ewb_valid_upto || data.validUpto),
        invoice_date: toEwbIsoDate(data.inv_date || data.invoice_date || data.docDate),
      }));
    } else {
      apiResults = ewb.ewb_dummy_data;
      results = apiResults
        .map(({ data }) => data)
        .filter(d => d.ewbNo && ewbNumbers.includes(d.ewbNo))
        .map((ewbRes) => ({
          ...ewbRes,
          ewb_date: toEwbIsoDate(ewbRes.ewb_date || ewbRes.ewayBillDate),
          ewb_valid_upto: toEwbIsoDate(ewbRes.ewb_valid_upto || ewbRes.validUpto),
          invoice_date: toEwbIsoDate(ewbRes.inv_date || ewbRes.invoice_date || ewbRes.docDate),
        }));
    }
    docketData = null;
    if (results.length) {
      if (apiCalls) {
        const rawFirst = results[0];

        // Resolve consignor BP — find by GSTIN then name, create if missing
        let cnorBp = null;
        if (rawFirst.fromGstin) {
          const cnorQuery = db('sss.ssm_business_partner')
            .where({ bp_gstin: rawFirst.fromGstin, tenant_id })
            .select('record_id', 'bp_name');
          if (rawFirst.fromPincode) cnorQuery.andWhere({ bp_pincode: String(rawFirst.fromPincode) });
          cnorBp = await cnorQuery.first();
        }
        // if (!cnorBp && rawFirst.fromTrdName) {
        //   cnorBp = await db('sss.ssm_business_partner')
        //     .whereRaw('LOWER(bp_name) = LOWER(?)', [rawFirst.fromTrdName])
        //     .where({ tenant_id })
        //     .select('record_id', 'bp_name')
        //     .first();
        // }
        if (!cnorBp && rawFirst.fromGstin) {
          const [inserted] = await db('sss.ssm_business_partner').insert({
            bp_name: rawFirst.fromTrdName || null,
            bp_gstin: rawFirst.fromGstin,
            bp_addres: ((rawFirst.fromAddr1 || '') + ' ' + (rawFirst.fromAddr2 || '')).trim() || null,
            bp_city: rawFirst.fromPlace || null,
            bp_pincode: rawFirst.fromPincode ? String(rawFirst.fromPincode) : null,
            tenant_id
          }).returning(['record_id', 'bp_name', 'bp_gstin']);
          cnorBp = inserted;
        }

        // Resolve consignee BP — find by GSTIN then name, create if missing
        let cneeBp = null;
        if (rawFirst.toGstin) {
          const cneeQuery = db('sss.ssm_business_partner')
            .where({ bp_gstin: rawFirst.toGstin, tenant_id })
            .select('record_id', 'bp_name');
          if (rawFirst.toPincode) cneeQuery.andWhere({ bp_pincode: String(rawFirst.toPincode) });
          cneeBp = await cneeQuery.first();
        }
        // if (!cneeBp && rawFirst.toTrdName) {
        //   cneeBp = await db('sss.ssm_business_partner')
        //     .whereRaw('LOWER(bp_name) = LOWER(?)', [rawFirst.toTrdName])
        //     .where({ tenant_id })
        //     .select('record_id', 'bp_name')
        //     .first();
        // }
        if (!cneeBp && rawFirst.toGstin) {
          const [inserted] = await db('sss.ssm_business_partner').insert({
            bp_name: rawFirst.toTrdName || null,
            bp_gstin: rawFirst.toGstin,
            bp_addres: ((rawFirst.toAddr1 || '') + ' ' + (rawFirst.toAddr2 || '')).trim() || null,
            bp_city: rawFirst.toPlace || null,
            bp_pincode: rawFirst.toPincode ? String(rawFirst.toPincode) : null,
            tenant_id
          }).returning(['record_id', 'bp_name', 'bp_gstin']);
          cneeBp = inserted;
        }

        docketData = {
          ewb_no: rawFirst.ewbNo ? String(rawFirst.ewbNo) : null,
          cnor_id: cnorBp?.record_id || null,
          cnor_name: rawFirst.fromTrdName || null,
          cnor_address: ((rawFirst.fromAddr1 || '') + ' ' + (rawFirst.fromAddr2 || '')).trim() || null,
          cnor_gstin: rawFirst.fromGstin || null,
          cnor_pincode: rawFirst.fromPincode ? String(rawFirst.fromPincode) : null,
          cnor_city: rawFirst.fromPlace || null,
          cnee_id: cneeBp?.record_id || null,
          cnee_name: rawFirst.toTrdName || null,
          cnee_address: ((rawFirst.toAddr1 || '') + ' ' + (rawFirst.toAddr2 || '')).trim() || null,
          cnee_gstin: rawFirst.toGstin || null,
          cnee_pincode: rawFirst.toPincode ? String(rawFirst.toPincode) : null,
          cnee_city: rawFirst.toPlace || null,
          docket_no: null,
          // docket_no:     rawFirst.docNo          || null,
          docket_date: rawFirst.docDate || null,
          invoice_no: rawFirst.docNo || null,
          invoice_date: rawFirst.invoice_date  || null,
          invoice_value: rawFirst.totInvValue || null,
        };
        const ewbResult = await saveDataEwb(results, tenant_id);
        results = ewbResult.map(obj => {
          delete obj.rec_id;
          return obj;
        });
      } else {
        // const ewbDbResult = await saveEwayBillToDB(results, tenant_id);
        // console.log('EWB saved to DB:', ewbDbResult);
        // results = ewbDbResult;
      }
    } else {
      console.log('No EWB data found from API for:', ewbNumbers);
    }
  };
  const returnObj = { results, apiCalls, docketData };

  return returnObj;
}

const resolveBpGstin = async (gstin, name, tenant_id) => {
  if (!gstin && !name) return null;
  if (gstin) {
    const existing = await db('sss.ssm_business_partner')
      .where({ bp_gstin: gstin, tenant_id })
      .select('bp_gstin')
      .first();
    if (existing) return existing.bp_gstin;
  }
  return null;
};

const saveDataEwb = async (apiResResult, tenant_id) => {
  const ewbHdrRows = [];
  const ewbDtlRows = [];
  const ewbItemRows = [];
  const ewbVehicleRows = [];

  for (const item of apiResResult) {
    const data = item.data || item;

    const ewbDate = moment(data.ewayBillDate, ['DD/MM/YYYY hh:mm:ss A', 'DD/MM/YYYY', 'YYYY-MM-DD'], true);
    const validUpto = moment(data.validUpto, ['DD/MM/YYYY hh:mm:ss A', 'DD/MM/YYYY', 'YYYY-MM-DD'], true);
    const invDate = moment(data.docDate, ['DD/MM/YYYY', 'YYYY-MM-DD'], true);

    const ewbNoStr = String(data.ewbNo || '');
    const docketNo = data.docNo || '';
    const ewbDateStr = ewbDate.isValid() ? ewbDate.format('YYYY-MM-DD') : null;
    const invDateStr = invDate.isValid() ? invDate.format('YYYY-MM-DD') : null;

    const vehicle = data.VehiclListDetails?.[0] || {};
    const vehUpdDate = vehicle.enteredDate
      ? moment(vehicle.enteredDate, ['DD/MM/YYYY hh:mm:ss A', 'DD/MM/YYYY'], true)
      : null;

    const totalQty = data.itemList?.reduce((sum, i) => sum + (i.quantity || 0), 0) || 0;
    const productNames = data.itemList?.map(i => i.productDesc || i.productName).filter(Boolean).join(', ') || '';
    const hsnCode = data.itemList?.[0]?.hsnCode || null;

    // Resolve CNOR and CNEE GSTINs — look up existing BP only, no insert
    const [cnorGstin, cneeGstin] = await Promise.all([
      resolveBpGstin(data.fromGstin || null, data.fromTrdName || null, tenant_id),
      resolveBpGstin(data.toGstin || null, data.toTrdName || null, tenant_id),
    ]);

    ewbHdrRows.push({
      company_code: data.company_code || null,
      division_code: data.division_code || null,
      LOC_GSTIN: data.fromGstin || '',
      EWB_NO: ewbNoStr,
      EWB_DATE: ewbDateStr,
      EWB_VALID_UPTO: validUpto.isValid() ? validUpto.format('YYYY-MM-DD') : null,
      EWB_GENERATED_BY: data.fromGstin || null,
      INV_NO: docketNo,
      INV_DATE: invDateStr,
      REJ_STATUS: data.rejectStatus || null,
      AUD_DATE: new Date(),
      BASE_VALUE: data.totalValue || 0,
      SGST_VALUE: data.sgstValue || 0,
      CGST_VALUE: data.cgstValue || 0,
      IGST_VALUE: data.igstValue || 0,
      TOTAL_INV_VALUE: data.totInvValue || 0,
      aud_date: new Date(),
      tenant_id
    });

    ewbDtlRows.push({
      company_code: data.company_code || null,
      division_code: data.division_code || null,
      EWB_NO: ewbNoStr,
      EWB_DATE: ewbDateStr,
      CNOR_GSTIN: cnorGstin,
      FROM_PLACE: data.fromPlace || null,
      FROM_STATE: String(data.fromStateCode || ''),
      FROM_PINCODE: String(data.fromPincode || ''),
      CNEE_GSTIN: cneeGstin,
      TO_PLACE: data.toPlace || null,
      TO_STATE: String(data.toStateCode || ''),
      TO_PINCODE: String(data.toPincode || ''),
      INV_NO: docketNo,
      INV_DATE: invDateStr,
      INV_VALUE: data.totInvValue || 0,
      TRANS_GSTIN: data.transporterId || null,
      ACT_DIST: data.actualDist || null,
      ITEM_HSN_CODE: hsnCode,
      ITEM_QTY: totalQty,
      VEHICLE_NO: vehicle.vehicleNo || null,
      VEHICLE_UPD_DATE: vehUpdDate?.isValid() ? vehUpdDate.format('YYYY-MM-DD') : null,
      UPD_MODE: vehicle.updMode || null,
      TAX_VALUE: data.totalValue || 0,
      IGST: data.igstValue || 0,
      SGST: data.sgstValue || 0,
      CGST: data.cgstValue || 0,
      CESS: data.cessValue || 0,
      PRODUCT_NAME: productNames,
      FROM_ADDRESS: ((data.fromAddr1 || '') + ' ' + (data.fromAddr2 || '')).trim(),
      FROM_CUST_NAME: data.fromTrdName || null,
      TO_ADDRESS: ((data.toAddr1 || '') + ' ' + (data.toAddr2 || '')).trim(),
      TO_CUST_NAME: data.toTrdName || null,
      AUD_DATE: new Date(),
      tenant_id
    });

    for (const itemEntry of (data.itemList || [])) {
      ewbItemRows.push({
        iten_no: itemEntry.itemNo || null,
        product_id: itemEntry.productId || null,
        product_name: itemEntry.productName || null,
        product_desc: itemEntry.productDesc || null,
        hsn_code: itemEntry.hsnCode || null,
        quantity: itemEntry.quantity || null,
        qty_unit: itemEntry.qtyUnit || null,
        cgst_rate: itemEntry.cgstRate || null,
        sgst_rate: itemEntry.sgstRate || null,
        igst_rate: itemEntry.igstRate || null,
        cess_rate: itemEntry.cessRate || null,
        cess_non_advol: itemEntry.cessNonAdvol || null,
        taxableamount: itemEntry.taxableAmount || null,
        docket_no: docketNo,
        ewb_no: ewbNoStr,
        tenant_id
      });
    }

    for (const veh of (data.VehiclListDetails || [])) {
      ewbVehicleRows.push({
        vehicle_no: veh.vehicleNo || null,
        upd_mode: veh.updMode || null,
        from_place: veh.fromPlace || null,
        from_state: veh.fromState || null,
        tripsht_no: veh.tripshtNo || null,
        user_gstin_transin: veh.userGSTINTransin || null,
        entered_date: veh.enteredDate || null,
        trans_mode: veh.transMode || null,
        trans_doc_no: veh.transDocNo || null,
        trans_doc_date: veh.transDocDate || null,
        groupno: veh.groupNo || null,
        docket_no: docketNo,
        ewb_no: ewbNoStr,
        tenant_id
      });
    }
  }

  const [ewbResult] = await Promise.all([
    db('sss.sst_ewb_hdr')
      .insert(ewbHdrRows)
      .onConflict(['LOC_GSTIN', 'EWB_NO', 'EWB_DATE'])
      .merge()
      .returning('*'),
    db('sss.sst_ewb_dtl')
      .insert(ewbDtlRows),
    db('sss.ewb_items')
      .insert(ewbItemRows)
      .onConflict(['docket_no', 'ewb_no', 'iten_no'])
      .merge(),
    db('sss.ewb_vehicles')
      .insert(ewbVehicleRows)
      .onConflict(['docket_no', 'ewb_no', 'entered_date'])
      .merge(),
  ]);

  return ewbResult;
};

const saveEwayBillToDB = async (ewbDataArray, tenant_id, division_code) => {
  const parseDate = (val) => toEwbIsoDate(val);

  const rows = ewbDataArray.map(item => {
    const data = item.data || item;
    return {
      ewb_no: String(data.ewb_no || data.ewbNo || ''),
      ewb_date: parseDate(data.ewb_date || data.ewayBillDate),
      ewb_valid_upto: parseDate(data.ewb_valid || data.ewb_valid_upto || data.validUpto),
      invoice_no: data.inv_no || data.invoice_no || null,
      docket_no: data.docket_no || data.docNo || null,
      docket_date: parseDate(data.docket_date) || null,
      docket_loc: data.docket_loc || null,
      invoice_date: parseDate(data.inv_date || data.invoice_date),
      cnor_name: data.cnor_name || data.fromTrdName || '',
      cnor_address: data.cnor_address || ((data.fromAddr1 || '') + ' ' + (data.fromAddr2 || '')).trim() || '',
      cnor_gstin: data.cnor_gstin || data.fromGstin || '',
      cnor_pincode: data.cnor_pincode || data.fromPincode || null,
      // cnor_city: data.cnor_city || data.fromPlace || null,
      cnee_name: data.cnee_name || data.toTrdName || '',
      cnee_address: data.cnee_address || ((data.toAddr1 || '') + ' ' + (data.toAddr2 || '')).trim() || '',
      cnee_gstin: data.cnee_gstin || data.toGstin || '',
      cnee_pincode: data.cnee_pincode || data.toPincode || null,
      // cnee_city: data.cnee_city || data.toPlace || null,
      cgst: data.cgst || data.cgstValue || 0,
      sgst: data.sgst || data.sgstValue || 0,
      igst: data.igst || data.igstValue || 0,
      cess: data.cess || data.cessValue || 0,
      invoice_total: data.invoice_total || data.totInvValue || 0,
      product_name: data.product_name || data.itemList?.map(i => i.productName || i.productDesc).filter(Boolean).join(', ') || '',
      hsn_code: data.hsn_code || data.itemList?.map(i => i.hsnCode).filter(Boolean).join(', ') || '',
      quantity: data.quantity || data.itemList?.reduce((sum, i) => sum + (i.quantity || 0), 0) || 0,
      tenant_id: tenant_id || null,
      aud_date: new Date()
    };
  });

  const results = [];
  for (const row of rows) {
    if (!row.ewb_no) continue;
    const existing = await db('sss.sst_docket_ewb')
      .where({ ewb_no: row.ewb_no, tenant_id: row.tenant_id })
      .first();
    if (existing) {
      await db('sss.sst_docket_ewb')
        .where({ ewb_no: row.ewb_no, tenant_id: row.tenant_id })
        .update(row);
      results.push({ ...existing, ...row });
    } else {
      row.division_code = division_code;
      const [inserted] = await db('sss.sst_docket_ewb').insert(row).returning('*');
      results.push(inserted);
    }
  }
  return results;
};

const findOrCreateBp = async ({ bp_name, bp_gstin, bp_addres, bp_city, bp_pincode, tenant_id }) => {
  // 1. Try to find by GSTIN first (most unique)
  if (bp_gstin) {
    const existing = await db('sss.ssm_business_partner')
      .where({ bp_gstin, tenant_id })
      .select('record_id', 'bp_name', 'bp_addres', 'bp_city', 'bp_pincode', 'bp_gstin')
      .first();
    if (existing) return existing;
  }
  // 2. Fall back to exact name match
  if (bp_name) {
    const existing = await db('sss.ssm_business_partner')
      .whereRaw('LOWER(bp_name) = LOWER(?)', [bp_name])
      .where({ tenant_id })
      .select('record_id', 'bp_name', 'bp_addres', 'bp_city', 'bp_pincode', 'bp_gstin')
      .first();
    if (existing) return existing;
  }
  return null;
};

const parseCustRateString = (raw) => {
  const text = String(raw || '').trim();
  if (!text || text === 'RNA' || text === 'RNF') {
    return { code: text || 'RNF', items: [] };
  }
  const items = text
    .split('://')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((seg) => {
      const [rate_type, uom, rate, min_rate] = seg.split('//');
      return {
        rate_type: rate_type || '',
        uom: uom || '',
        rate: parseFloat(rate) || 0,
        min_rate: parseFloat(min_rate) || 0,
      };
    })
    .filter((r) => r.rate_type);
  return { code: items.length ? 'OK' : 'RNF', items };
};

const getCustRate = async (params = {}) => {
  let ccode = params.bp_grp_code || null;
  let loccode = params.bp_loc_code || params.docket_loc || null;

  if (params.cnor_id) {
    const bp = await db('sss.ssm_business_partner')
      .where({ record_id: params.cnor_id })
      .first();
    if (bp) {
      ccode = bp.bp_grp_code || ccode;
      loccode = bp.loc_code || loccode;
    }
  }

  if (!ccode || !loccode) {
    const err = new Error('Consignor contract code / location is required to fetch customer rate');
    err.statusCode = 400;
    throw err;
  }

  const styp = String(params.load_type || params.service_type || '').trim().toUpperCase();
  const result = await db.raw(
    `SELECT sss.get_cust_rate(?, ?, ?, ?, ?, ?, ?, ?::numeric, ?, ?::date, ?::bigint, ?::bigint) AS rate`,
    [
      String(ccode),
      String(loccode),
      styp,
      params.from_loc || '',
      params.from_town || '',
      params.to_loc || '',
      params.to_town || '',
      params.chrg_wt ?? 0,
      params.veh_type || '',
      params.docket_date || null,
      params.cnor_id || null,
      params.cnee_id || null,
    ]
  );
  return parseCustRateString(result.rows?.[0]?.rate);
};

module.exports = {
  getAllDockets,
  getDocketsForBilling,
  getDocketById,
  getDocketByNo,
  getDocketByRecId,
  getDocketDetails,
  createDocket,
  createDocketDetails,
  updateDocket,
  updateDocketByRecId,
  deleteDocket,
  deleteDocketDetails,
  purgeDocket,
  getEwaybillDetails,
  getListEwayDetails,
  checkEwayBillStatus,
  extendEwayBillValidity,
  getChargeMaster,
  getChargesByDocketId,
  getChargesByDocketNos,
  getDocketRatesByNos,
  createCharge,
  updateCharge,
  deleteCharge,
  getDocketInvoices,
  listDocketInvoiceNos,
  listDocketVehicles,
  getDocketEwbUpdateRows,
  saveDocketInvoices,
  saveUpdateEwbDocket,
  getDocketPackages,
  saveDocketPackages,
  getEwayBillFromDB,
  saveEwayBillToDB,
  updateEwayBillByRecId,
  findOrCreateBp,
  getCustRate,
};
