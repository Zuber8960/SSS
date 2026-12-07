import Api from '../services/Api';

export const fetchTenantsAdmin = () => Api.get('/tenant/manage').then((r) => r.data.data || []);
export const createTenant = (payload) => Api.post('/tenant/manage', payload).then((r) => r.data.data);
export const updateTenant = (recId, payload) => Api.put(`/tenant/manage/${recId}`, payload).then((r) => r.data.data);
export const deleteTenant = (recId) => Api.delete(`/tenant/manage/${recId}`).then((r) => r.data);
