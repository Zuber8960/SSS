-- Stock that has already left the unloading branch, or has been delivered,
-- must not stay pending. Dispatched packages become the unloaded packages.

UPDATE sss.sst_unloading_dtl u
SET desp_pkgs = u.pkgs_received,
    desp_wt = COALESCE(u.weight_received, u.docket_act_wt, u.desp_wt),
    record_updated_by = 'SYSTEM',
    record_updated_on = NOW()
WHERE COALESCE(u.pkgs_received, 0) > COALESCE(u.desp_pkgs, 0)
  AND (
    EXISTS (
      SELECT 1
      FROM sss.sst_mnf_dtl md
      INNER JOIN sss.sst_mnf_hdr mh
        ON mh.mnf_no = md.mnf_no
       AND mh.mnf_loc = md.mnf_loc
       AND mh.mnf_date = md.mnf_date
      WHERE UPPER(TRIM(COALESCE(md.dwb_no::text, ''))) = UPPER(TRIM(COALESCE(u.docket_no::text, '')))
        AND UPPER(TRIM(COALESCE(mh.mnf_loc, ''))) = UPPER(TRIM(COALESCE(u.unld_loc_code, '')))
        AND LOWER(TRIM(COALESCE(mh.mnf_type, ''))) IN ('lh', 'ld')
        AND (mh.record_status = 0 OR mh.record_status IS NULL)
        AND mh.mnf_no::text IS DISTINCT FROM COALESCE(u.mnf_no::text, '')
    )
    OR EXISTS (
      SELECT 1
      FROM sss.sst_dly_note dn
      WHERE UPPER(TRIM(COALESCE(dn.docket_no::text, ''))) = UPPER(TRIM(COALESCE(u.docket_no::text, '')))
        AND LOWER(TRIM(COALESCE(dn.delivery_status, ''))) = 'delivered'
    )
  );
