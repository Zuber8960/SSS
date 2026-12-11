const db = require('../../config/db');
const { applyTenant, tenantSql } = require('../../utils/tenantScope');

/**
 * CNS Validation for Manifest Entry
 * 
 * Validates whether a docket can be added to a manifest based on manifest type.
 */

const deliveryDoneSql = (docketExpr) => `EXISTS (
  SELECT 1
  FROM sss.sst_dly_note dn
  WHERE UPPER(TRIM(COALESCE(dn.docket_no::text, ''))) = UPPER(TRIM(COALESCE(${docketExpr}, '')))
    AND LOWER(TRIM(COALESCE(dn.delivery_status, ''))) = 'delivered'
)`;

const activeManifestJoin = function () {
  this.on('mh.mnf_no', '=', 'md.mnf_no')
    .andOn('mh.mnf_loc', '=', 'md.mnf_loc')
    .andOn('mh.mnf_date', '=', 'md.mnf_date');
};

/* Pickup and line haul may leave a location and town only once.
   A local delivery is a later trip, so it is blocked only by another local delivery. */
const excludeAlreadyManifestedFrom = (qb, docketNoExpr, fromLoc, fromTown, manifestType) =>
  qb.whereNotExists(function () {
    this.select(db.raw('1'))
      .from({ md: 'sss.sst_mnf_dtl' })
      .innerJoin({ mh: 'sss.sst_mnf_hdr' }, activeManifestJoin)
      .whereRaw(
        `UPPER(TRIM(COALESCE(md.dwb_no::text, ''))) = UPPER(TRIM(COALESCE(${docketNoExpr}, '')))`
      )
      .whereRaw("UPPER(TRIM(COALESCE(mh.mnf_loc, ''))) = UPPER(TRIM(?))", [fromLoc])
      .whereRaw("UPPER(TRIM(COALESCE(mh.mnf_from_town, ''))) = UPPER(TRIM(?))", [fromTown])
      .andWhere(function () {
        this.where('mh.record_status', 0).orWhereNull('mh.record_status');
      });
    if (manifestType) {
      this.whereRaw("LOWER(TRIM(COALESCE(mh.mnf_type, ''))) = LOWER(TRIM(?))", [manifestType]);
    }
  });

const findManifestAtLocationTown = async ({ docketNo, fromLoc, fromTown, tenantId, exclude, manifestType, trx = db }) => {
  const query = trx('sss.sst_mnf_dtl as md')
    .innerJoin('sss.sst_mnf_hdr as mh', function () {
      this.on('mh.mnf_no', '=', 'md.mnf_no')
        .andOn('mh.mnf_loc', '=', 'md.mnf_loc')
        .andOn('mh.mnf_date', '=', 'md.mnf_date');
    })
    .whereRaw("UPPER(TRIM(COALESCE(md.dwb_no::text, ''))) = UPPER(TRIM(?))", [docketNo])
    .whereRaw("UPPER(TRIM(COALESCE(mh.mnf_loc, ''))) = UPPER(TRIM(?))", [fromLoc])
    .whereRaw("UPPER(TRIM(COALESCE(mh.mnf_from_town, ''))) = UPPER(TRIM(?))", [fromTown])
    .andWhere(function () {
      this.where('mh.record_status', 0).orWhereNull('mh.record_status');
    });
  if (manifestType) {
    query.whereRaw("LOWER(TRIM(COALESCE(mh.mnf_type, ''))) = LOWER(TRIM(?))", [manifestType]);
  }
  applyTenant(query, 'mh.tenant_id', tenantId);
  if (exclude?.mnf_no) {
    query.whereNot(function () {
      this.where('mh.mnf_no', exclude.mnf_no)
        .andWhereRaw("UPPER(TRIM(COALESCE(mh.mnf_loc, ''))) = UPPER(TRIM(?))", [exclude.mnf_loc || ''])
        .andWhereRaw('mh.mnf_date::date = ?::date', [exclude.mnf_date]);
    });
  }
  return query.select('mh.mnf_no', 'mh.mnf_loc', 'mh.mnf_from_town', 'mh.mnf_date').first();
};

const alreadyManifestedMessage = (docketNo, existing) =>
  `Docket ${docketNo} is already on manifest ${existing.mnf_no} from ${existing.mnf_loc}${existing.mnf_from_town ? ` / ${existing.mnf_from_town}` : ''}`;

/* A later line haul from this branch is blocked only by another line haul.
   A pickup that has been unloaded is stock, not a second dispatch of the booking. */
const findLineHaulAtLocation = async ({ docketNo, fromLoc, tenantId, exclude, trx = db }) => {
  const query = trx('sss.sst_mnf_dtl as md')
    .innerJoin('sss.sst_mnf_hdr as mh', function () {
      this.on('mh.mnf_no', '=', 'md.mnf_no')
        .andOn('mh.mnf_loc', '=', 'md.mnf_loc')
        .andOn('mh.mnf_date', '=', 'md.mnf_date');
    })
    .whereRaw("UPPER(TRIM(COALESCE(md.dwb_no::text, ''))) = UPPER(TRIM(?))", [docketNo])
    .whereRaw("UPPER(TRIM(COALESCE(mh.mnf_loc, ''))) = UPPER(TRIM(?))", [fromLoc])
    .whereRaw("LOWER(TRIM(COALESCE(mh.mnf_type, ''))) = 'lh'")
    .andWhere(function () {
      this.where('mh.record_status', 0).orWhereNull('mh.record_status');
    });
  applyTenant(query, 'mh.tenant_id', tenantId);
  if (exclude?.mnf_no) {
    query.whereNot(function () {
      this.where('mh.mnf_no', exclude.mnf_no)
        .andWhereRaw("UPPER(TRIM(COALESCE(mh.mnf_loc, ''))) = UPPER(TRIM(?))", [exclude.mnf_loc || ''])
        .andWhereRaw('mh.mnf_date::date = ?::date', [exclude.mnf_date]);
    });
  }
  return query.select('mh.mnf_no', 'mh.mnf_loc', 'mh.mnf_from_town', 'mh.mnf_date').first();
};

const rejectIfAlreadyManifested = async (args) => {
  const existing = await findManifestAtLocationTown(args);
  if (!existing) return null;
  return {
    valid: false,
    message: alreadyManifestedMessage(args.docketNo, existing),
  };
};

const LOCAL_PICKUP_COLUMNS = [
  'd.docket_no',
  'd.docket_date',
  'd.docket_loc',
  'd.docket_to_loc',
  'd.docket_pickup_town',
  'd.docket_dly_town',
  'd.docket_tot_pkgs',
  'd.desp_pkgs',
  'd.docket_act_wt',
  'd.docket_chrg_wt',
  'd.docket_pay_type',
  'cnor.bp_name as cnor_name',
  'cnee.bp_name as cnee_name',
];

const localPickupBaseQuery = ({ fromLoc, fromTown, tenantId }) => {
  const q = db('sss.sst_docket as d')
    .leftJoin('sss.ssm_business_partner as cnor', 'd.cnor_id', 'cnor.record_id')
    .leftJoin('sss.ssm_business_partner as cnee', 'd.cnee_id', 'cnee.record_id')
    .whereRaw("UPPER(TRIM(COALESCE(d.docket_loc, ''))) = UPPER(TRIM(?))", [fromLoc])
    .whereRaw("UPPER(TRIM(COALESCE(d.docket_pickup_town, ''))) = UPPER(TRIM(?))", [fromTown])
    .whereRaw('(COALESCE(d.docket_tot_pkgs, 0) - COALESCE(d.desp_pkgs, 0)) > 0')
    .where({ 'd.record_status': 0 })
    .select(LOCAL_PICKUP_COLUMNS);
  applyTenant(q, 'd.tenant_id', tenantId);
  return excludeAlreadyManifestedFrom(q, 'd.docket_no::text', fromLoc, fromTown);
};

/**
 * Validate docket for LOCAL PICKUP manifest type
 * Check from sst_docket:
 *   DOCKET FROM LOC = MANIFEST FROM LOC
 *   DOCKET FROM TOWN = MANIFEST FROM TOWN
 *   AND (TOT_PKGS - DESP_PKGS) > 0
 *   AND no Local Pickup manifest already exists for the docket
 */
const validateLocalPickup = async ({ docketNo, fromLoc, fromTown, tenantId, exclude }) => {
  const duplicate = await rejectIfAlreadyManifested({ docketNo, fromLoc, fromTown, tenantId, exclude });
  if (duplicate) return duplicate;
  const result = await localPickupBaseQuery({ fromLoc, fromTown, tenantId })
    .andWhere('d.docket_no', docketNo)
    .first();

  if (!result) {
    return {
      valid: false,
      message: 'Docket not found, or no pending packages at this location/town',
    };
  }

  return {
    valid: true,
    message: 'Docket is valid for local pickup',
    data: result,
  };
};

/**
 * Long haul accepts either stock:
 * a) Docket stock — booked at this location and town, still not on a manifest from there
 * b) Unloading stock — packages received here, and not sent out on a later line haul from here.
 *    The manifest that was unloaded is the arrival, so it is not a dispatch.
 */
const unloadingStockQuery = ({ fromLoc, tenantId, exclude }) => {
  const dispatchBinds = [tenantId, tenantId];
  let exceptOpen = '';
  if (exclude?.mnf_no) {
    exceptOpen = `AND NOT (
      mh.mnf_no::text = ?
      AND UPPER(TRIM(COALESCE(mh.mnf_loc, ''))) = UPPER(TRIM(?))
      AND mh.mnf_date::date = ?::date
    )`;
    dispatchBinds.push(String(exclude.mnf_no), exclude.mnf_loc || '', exclude.mnf_date);
  }
  const query = db('sss.sst_unloading_dtl as ud')
    .innerJoin('sss.sst_docket as d', 'd.docket_no', 'ud.docket_no')
    .leftJoin('sss.ssm_business_partner as cnor', 'd.cnor_id', 'cnor.record_id')
    .leftJoin('sss.ssm_business_partner as cnee', 'd.cnee_id', 'cnee.record_id')
    .whereRaw("UPPER(TRIM(COALESCE(ud.unld_loc_code, ''))) = UPPER(TRIM(?))", [fromLoc])
    .whereRaw('ud.pkgs_received > ud.desp_pkgs')
    .whereRaw(`NOT ${deliveryDoneSql('ud.docket_no::text')}`)
    .whereRaw(`NOT EXISTS (
      SELECT 1
      FROM sss.sst_mnf_hdr arrived
      WHERE arrived.mnf_no::text = ud.mnf_no::text
        AND LOWER(TRIM(COALESCE(arrived.mnf_type, ''))) IN ('lh', 'ld')
        AND (arrived.record_status = 0 OR arrived.record_status IS NULL)
        AND UPPER(TRIM(COALESCE(arrived.mnf_to_town, ''))) = UPPER(TRIM(COALESCE(d.docket_dly_town, '')))
        AND UPPER(TRIM(COALESCE(arrived.mnf_to_loc, ''))) = UPPER(TRIM(COALESCE(d.docket_to_loc, '')))
        AND ${tenantSql('arrived.tenant_id')}
    )`, [tenantId, tenantId])
    .whereRaw(`NOT EXISTS (
      SELECT 1
      FROM sss.sst_mnf_dtl md
      INNER JOIN sss.sst_mnf_hdr mh
        ON mh.mnf_no = md.mnf_no
       AND mh.mnf_loc = md.mnf_loc
       AND mh.mnf_date = md.mnf_date
      WHERE UPPER(TRIM(COALESCE(md.dwb_no::text, ''))) = UPPER(TRIM(COALESCE(ud.docket_no::text, '')))
        AND UPPER(TRIM(COALESCE(mh.mnf_loc, ''))) = UPPER(TRIM(COALESCE(ud.unld_loc_code, '')))
        AND LOWER(TRIM(COALESCE(mh.mnf_type, ''))) = 'lh'
        AND (mh.record_status = 0 OR mh.record_status IS NULL)
        AND mh.mnf_no::text IS DISTINCT FROM COALESCE(ud.mnf_no::text, '')
        AND mh.mnf_date >= COALESCE(ud.arrival_date, ud.mnf_date, ud.docket_date)
        AND ${tenantSql('mh.tenant_id')}
        ${exceptOpen}
    )`, dispatchBinds)
    .select(
      'ud.docket_no',
      db.raw('COALESCE(d.docket_date, ud.docket_date) as docket_date'),
      'ud.pkgs_received',
      'ud.desp_pkgs',
      'ud.docket_act_wt',
      'ud.docket_chrg_wt',
      'd.docket_loc',
      'd.docket_pickup_town',
      'd.docket_to_loc',
      'd.docket_dly_town',
      'd.docket_pay_type',
      'cnor.bp_name as cnor_name',
      'cnee.bp_name as cnee_name'
    );
  applyTenant(query, 'd.tenant_id', tenantId);
  return query;
};

const hasPendingLineHaulStock = async ({ docketNo, fromLoc, tenantId, exclude }) => {
  const row = await unloadingStockQuery({ fromLoc, tenantId, exclude })
    .andWhereRaw("UPPER(TRIM(COALESCE(ud.docket_no::text, ''))) = UPPER(TRIM(?))", [docketNo])
    .first();
  return Boolean(row);
};

const validateLongHaul = async ({ docketNo, fromLoc, fromTown, tenantId, exclude }) => {
  const stock = await unloadingStockQuery({ fromLoc, tenantId, exclude })
    .andWhereRaw("UPPER(TRIM(COALESCE(ud.docket_no::text, ''))) = UPPER(TRIM(?))", [docketNo])
    .first();
  if (stock) {
    return {
      valid: true,
      message: 'Docket is valid for long haul from unloading stock',
      data: { unloading: stock },
    };
  }

  const lineHaul = await findLineHaulAtLocation({ docketNo, fromLoc, tenantId, exclude });
  if (lineHaul) {
    return { valid: false, message: alreadyManifestedMessage(docketNo, lineHaul) };
  }

  const alreadyFromTown = await findManifestAtLocationTown({ docketNo, fromLoc, fromTown, tenantId, exclude });
  if (!alreadyFromTown) {
    const docketQuery = db('sss.sst_docket')
      .where({
        docket_no: docketNo,
        docket_loc: fromLoc,
        docket_pickup_town: fromTown,
      })
      .whereRaw('(docket_tot_pkgs - desp_pkgs) > 0')
      .where({ record_status: 0 });
    applyTenant(docketQuery, 'tenant_id', tenantId);
    const docket = await docketQuery.first();
    if (docket) {
      return {
        valid: true,
        message: 'Docket is valid for long haul from docket stock',
        data: { docket },
      };
    }
  }

  if (alreadyFromTown) {
    return { valid: false, message: alreadyManifestedMessage(docketNo, alreadyFromTown) };
  }
  return {
    valid: false,
    message: 'Docket not found or no pending packages for long haul at this location/town',
  };
};

const listLongHaulStockDockets = async ({ fromLoc, manifestDate, tenantId }) => {
  const query = unloadingStockQuery({ fromLoc, tenantId }).orderBy('ud.docket_no');
  if (manifestDate) {
    query.andWhereRaw('COALESCE(d.docket_date, ud.docket_date) <= ?::date', [String(manifestDate).slice(0, 10)]);
  }
  const rows = await query;
  const byNo = new Map();
  rows.forEach((row) => {
    const key = String(row.docket_no || '').trim().toUpperCase();
    if (!key) return;
    const received = Number(row.pkgs_received || 0);
    const desp = Number(row.desp_pkgs || 0);
    if (!(received > desp)) return;
    const prev = byNo.get(key);
    if (!prev) {
      byNo.set(key, { ...row });
      return;
    }
    prev.pkgs_received = Number(prev.pkgs_received || 0) + received;
    prev.desp_pkgs = Number(prev.desp_pkgs || 0) + desp;
  });
  return [...byNo.values()];
};

/**
 * Validate docket for LOCAL DELIVERY manifest type
 * Check from sst_unloading_dtl:
 *   unld_loc_code = MANIFEST FROM LOC
 *   and (pkgs_received - desp_pkgs) > 0
 *   docket_to_loc = MANIFEST TO LOC
 *   docket town (sst_docket.docket_dly_town) = MANIFEST TO TOWN
 *   AND no Local Delivery manifest already exists for the docket
 */
const LOCAL_DELIVERY_COLUMNS = [
  'ud.docket_no',
  db.raw('COALESCE(d.docket_date, ud.docket_date) as docket_date'),
  'ud.docket_from_loc',
  'ud.unld_loc_code',
  'ud.docket_to_loc',
  'ud.pkgs_received',
  'ud.desp_pkgs',
  'ud.docket_act_wt',
  'ud.docket_chrg_wt',
  'cnor.bp_name as cnor_name',
  'cnee.bp_name as cnee_name',
  'd.docket_pickup_town',
  'd.docket_dly_town',
  'd.docket_pay_type',
  'd.docket_loc',
];

const localDeliveryBaseQuery = ({ fromLoc, fromTown, toLoc, toTown, tenantId }) => {
  const q = db('sss.sst_unloading_dtl as ud')
    .innerJoin('sss.sst_docket as d', 'd.docket_no', 'ud.docket_no')
    .leftJoin('sss.ssm_business_partner as cnor', 'd.cnor_id', 'cnor.record_id')
    .leftJoin('sss.ssm_business_partner as cnee', 'd.cnee_id', 'cnee.record_id')
    .whereRaw("UPPER(TRIM(COALESCE(ud.unld_loc_code, ''))) = UPPER(TRIM(?))", [fromLoc])
    .whereRaw("UPPER(TRIM(COALESCE(ud.docket_to_loc, d.docket_to_loc, ''))) = UPPER(TRIM(?))", [toLoc])
    .whereRaw("UPPER(TRIM(COALESCE(d.docket_dly_town, ''))) = UPPER(TRIM(?))", [toTown])
    .whereRaw('ud.pkgs_received > ud.desp_pkgs')
    .whereRaw(`NOT ${deliveryDoneSql('ud.docket_no::text')}`)
    .select(LOCAL_DELIVERY_COLUMNS);
  applyTenant(q, 'd.tenant_id', tenantId);
  return excludeAlreadyManifestedFrom(q, 'ud.docket_no::text', fromLoc, fromTown || '', 'ld');
};

const validateLocalDelivery = async ({ docketNo, fromLoc, fromTown, toLoc, toTown, tenantId, exclude }) => {
  const duplicate = await rejectIfAlreadyManifested({ docketNo, fromLoc, fromTown: fromTown || '', tenantId, exclude, manifestType: 'ld' });
  if (duplicate) return duplicate;
  const result = await localDeliveryBaseQuery({ fromLoc, fromTown, toLoc, toTown, tenantId })
    .andWhere('ud.docket_no', docketNo)
    .first();

  if (!result) {
    return {
      valid: false,
      message: 'Docket not found, or no pending packages at this location/town',
    };
  }

  return {
    valid: true,
    message: 'Docket is valid for local delivery',
    data: result,
  };
};

/* Dockets at From Loc / From Town that do not already have a Local Pickup manifest */
const listLocalPickupDockets = async ({ fromLoc, fromTown, manifestDate, tenantId }) => {
  const query = localPickupBaseQuery({ fromLoc, fromTown, tenantId })
    .orderBy('d.docket_date')
    .orderBy('d.docket_no');
  if (manifestDate) {
    query.andWhereRaw('d.docket_date <= ?', [String(manifestDate).slice(0, 10)]);
  }
  const rows = await query;
  const seen = new Set();
  return rows.filter((r) => {
    if (!r.docket_no || seen.has(r.docket_no)) return false;
    seen.add(r.docket_no);
    return true;
  });
};

/* Dockets waiting at From Loc for local delivery to To Loc / To Town */
const listLocalDeliveryDockets = async ({ fromLoc, fromTown, toLoc, toTown, manifestDate, tenantId }) => {
  const query = localDeliveryBaseQuery({ fromLoc, fromTown, toLoc, toTown, tenantId })
    .orderBy('ud.docket_date')
    .orderBy('ud.docket_no');
  if (manifestDate) {
    query.andWhereRaw('ud.docket_date <= ?', [String(manifestDate).slice(0, 10)]);
  }
  const rows = await query;
  const seen = new Set();
  return rows.filter((r) => {
    if (!r.docket_no || seen.has(r.docket_no)) return false;
    seen.add(r.docket_no);
    return true;
  });
};

const listManifestedDockets = async ({ fromLoc, fromTown, tenantId }) => {
  const query = db('sss.sst_mnf_dtl as md')
    .innerJoin('sss.sst_mnf_hdr as mh', function () {
      this.on('mh.mnf_no', '=', 'md.mnf_no')
        .andOn('mh.mnf_loc', '=', 'md.mnf_loc')
        .andOn('mh.mnf_date', '=', 'md.mnf_date');
    })
    .whereRaw("UPPER(TRIM(COALESCE(mh.mnf_loc, ''))) = UPPER(TRIM(?))", [fromLoc])
    .whereRaw("UPPER(TRIM(COALESCE(mh.mnf_from_town, ''))) = UPPER(TRIM(?))", [fromTown])
    .andWhere(function () {
      this.where('mh.record_status', 0).orWhereNull('mh.record_status');
    })
    .distinct('md.dwb_no');
  applyTenant(query, 'mh.tenant_id', tenantId);
  const rows = await query;
  return rows.map((row) => row.dwb_no).filter(Boolean);
};

module.exports = {
  validateLocalPickup,
  validateLongHaul,
  validateLocalDelivery,
  listLocalPickupDockets,
  listLocalDeliveryDockets,
  listLongHaulStockDockets,
  listManifestedDockets,
  findManifestAtLocationTown,
  findLineHaulAtLocation,
  hasPendingLineHaulStock,
};