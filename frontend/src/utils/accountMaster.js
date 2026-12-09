import Api from '../services/Api';

export const fetchAllAccounts = () =>
  Api.get('/accountMaster').then((response) => response.data.data || []);

export const fetchNextAccountCode = (params) =>
  Api.get('/accountMaster/next-code', { params }).then((response) => response.data.data?.account_code || '');

export const saveAccount = (payload) =>
  Api.post('/accountMaster', payload).then((response) => response.data.data);

export const updateAccount = (recId, payload) =>
  Api.put(`/accountMaster/${encodeURIComponent(recId)}`, payload).then((response) => response.data.data);

export const deleteAccount = (recId) =>
  Api.delete(`/accountMaster/${encodeURIComponent(recId)}`).then((response) => response.data);
