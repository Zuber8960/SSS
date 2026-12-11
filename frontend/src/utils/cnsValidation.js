import Api from '../services/Api';

/**
 * CNS Validation for Manifest Entry
 * 
 * Validates whether a docket can be added to a manifest based on manifest type.
 */

/**
 * Validate docket for LOCAL PICKUP manifest type
 * Check from sst_docket:
 *   DOCKET FROM LOC = MANIFEST FROM LOC
 *   DOCKET FROM TOWN = MANIFEST FROM TOWN
 *   AND (TOT_PKGS - DESP_PKGS) > 0
 */
const excludeParams = (exclude) => exclude?.mnf_no ? {
  excludeMnfNo: exclude.mnf_no,
  excludeMnfLoc: exclude.mnf_loc,
  excludeMnfDate: exclude.mnf_date,
} : {};

export const validateLocalPickup = (docketNo, fromLoc, fromTown, exclude) =>
  Api.get(`/cns/validate/local-pickup`, {
    params: {
      docketNo,
      fromLoc,
      fromTown,
      ...excludeParams(exclude),
    },
  }).then((r) => r.data.data || r.data);

/**
 * Validate docket for LONG HAUL manifest type
 * a) Check from sst_docket:
 *      DOCKET FROM LOC = MANIFEST FROM LOC
 *      DOCKET FROM TOWN = MANIFEST FROM TOWN
 *      AND (TOT_PKGS - DESP_PKGS) > 0
 * b) Check from sst_unloading_dtl:
 *      unld_loc_code = MANIFEST FROM LOC
 *      and (pkgs_received - desp_pkgs) > 0
 */
export const validateLongHaul = (docketNo, fromLoc, fromTown, exclude) =>
  Api.get(`/cns/validate/long-haul`, {
    params: {
      docketNo,
      fromLoc,
      fromTown,
      ...excludeParams(exclude),
    },
  }).then((r) => r.data.data || r.data);

/**
 * Validate docket for LOCAL DELIVERY manifest type
 * Check from sst_unloading_dtl:
 *   unld_loc_code = MANIFEST FROM LOC
 *   and (pkgs_received - desp_pkgs) > 0
 *   docket_to_loc = manifest_from_loc
 *   docket_to_loc = MANIFEST TO LOC
 *   docket_to_town = MANIFEST TO TOWN
 */
export const validateLocalDelivery = (docketNo, fromLoc, toLoc, toTown, fromTown, exclude) =>
  Api.get(`/cns/validate/local-delivery`, {
    params: {
      docketNo,
      fromLoc,
      fromTown,
      toLoc,
      toTown,
      ...excludeParams(exclude),
    },
  }).then((r) => r.data.data || r.data);

export const fetchLocalPickupDockets = (fromLoc, fromTown, manifestDate) =>
  Api.get(`/cns/local-pickup-dockets`, {
    params: { fromLoc, fromTown, manifestDate },
  }).then((r) => r.data.data || []);

export const fetchLocalDeliveryDockets = (fromLoc, toLoc, toTown, manifestDate, fromTown) =>
  Api.get(`/cns/local-delivery-dockets`, {
    params: { fromLoc, fromTown, toLoc, toTown, manifestDate },
  }).then((r) => r.data.data || []);

export const fetchLongHaulStockDockets = (fromLoc, manifestDate) =>
  Api.get('/cns/long-haul-stock', {
    params: { fromLoc, manifestDate },
  }).then((r) => r.data.data || []);

export const fetchManifestedDockets = (fromLoc, fromTown) =>
  Api.get(`/cns/manifested-dockets`, {
    params: { fromLoc, fromTown },
  }).then((r) => r.data.data || []);