ALTER TABLE sss.sst_mr_hdr
  ADD COLUMN IF NOT EXISTS bill_amt numeric(18,2) NOT NULL DEFAULT 0;

ALTER TABLE sss.sst_mr_hdr
  ADD COLUMN IF NOT EXISTS tds_rate numeric(8,2) NOT NULL DEFAULT 0;
