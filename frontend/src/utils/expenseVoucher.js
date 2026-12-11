import Api from '../services/Api';

export const fetchExpenseAccounts = () =>
  Api.get('/expenseVoucher/accounts').then((response) => response.data.data || { pay: [], expense: [] });

export const fetchExpenseLookups = () =>
  Api.get('/expenseVoucher/lookups').then((response) => response.data.data || {
    suppliers: [], customers: [], branches: [], fleets: [], employees: [],
  });

export const fetchExpenseVouchers = (loc) =>
  Api.get('/expenseVoucher', { params: loc ? { loc_code: loc } : {} })
    .then((response) => response.data.data || []);

export const fetchExpenseVoucher = (vchNo, loc) =>
  Api.get(`/expenseVoucher/${encodeURIComponent(vchNo)}`, { params: loc ? { loc_code: loc } : {} })
    .then((response) => response.data.data);

export const saveExpenseVoucher = (header, lines) =>
  Api.post('/expenseVoucher', { header, lines }).then((response) => response.data.data);

export const updateExpenseVoucher = (vchNo, header, lines) =>
  Api.put(`/expenseVoucher/${encodeURIComponent(vchNo)}`, { header, lines }).then((response) => response.data.data);

export const uploadVoucherInvoice = (file) => {
  const formData = new FormData();
  formData.append('file', file);
  return Api.post('/expenseVoucher/invoice', formData).then((response) => response.data?.data?.url || '');
};
