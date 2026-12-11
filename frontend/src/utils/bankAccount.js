import Api from '../services/Api';

export const fetchBankNames = () =>
  Api.get('/bankAccount/banks').then((response) => response.data.data || []);

export const fetchBankAccounts = () =>
  Api.get('/bankAccount').then((response) => response.data.data || []);

export const saveBankAccount = (payload) =>
  Api.post('/bankAccount', payload).then((response) => response.data.data);
