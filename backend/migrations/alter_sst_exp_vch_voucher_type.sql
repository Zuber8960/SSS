ALTER TABLE sss.sst_exp_vch_hdr
  ADD COLUMN IF NOT EXISTS vch_type VARCHAR(20);

UPDATE sss.sst_exp_vch_hdr
   SET vch_type = 'Debit Voucher'
 WHERE vch_type IS NULL OR TRIM(vch_type) = '';

ALTER TABLE sss.sst_exp_vch_dtl
  ADD COLUMN IF NOT EXISTS account_group VARCHAR(20);

UPDATE sss.ssm_menu
   SET menu_name = 'Voucher Entry',
       updated_on = NOW()
 WHERE menu_path = '/transaction/expense-voucher';
