import Api from '../services/Api';

export const fetchCreditNoteSource = (invoiceNo, locCode, invoiceDate, excludeCn) =>
  Api.get('/creditNote/source', {
    params: {
      invoice_no: invoiceNo,
      ...(locCode ? { loc_code: locCode } : {}),
      ...(invoiceDate ? { invoice_date: invoiceDate } : {}),
      ...(excludeCn ? { exclude_cn: excludeCn } : {}),
    },
  }).then((r) => r.data.data || r.data);

export const fetchCreditNotes = (locCode) =>
  Api.get('/creditNote', { params: locCode ? { loc_code: locCode } : {} })
    .then((r) => r.data.data || r.data || []);

export const fetchCreditNoteReport = () =>
  Api.get('/creditNote', { params: { report: '1' } })
    .then((r) => r.data.data || r.data || []);

export const fetchCreditNote = (cnNo, locCode) =>
  Api.get(`/creditNote/${encodeURIComponent(cnNo)}`, { params: locCode ? { loc_code: locCode } : {} })
    .then((r) => r.data.data || r.data);

export const saveCreditNote = (payload) =>
  Api.post('/creditNote', payload).then((r) => r.data.data || r.data);

export const updateCreditNote = (cnNo, payload) =>
  Api.put(`/creditNote/${encodeURIComponent(cnNo)}`, payload).then((r) => r.data.data || r.data);

export const cancelCreditNote = (cnNo, locCode) =>
  Api.post(`/creditNote/${encodeURIComponent(cnNo)}/cancel`, { loc_code: locCode })
    .then((r) => r.data.data || r.data);
