-- Chart of accounts for logistics expenses and the balance-sheet heads they settle against.
-- statement_type: BS = Balance Sheet, PL = Profit & Loss.
-- classification: ASSET / LIABILITY on the balance sheet, INCOME / EXPENSE on the profit and loss.
-- expense_type: DIRECT or INDIRECT for expense ledgers. Capital is on the liability side, as in traditional Indian books.
-- record_status: 0 = active, 1 = deleted.

CREATE TABLE IF NOT EXISTS sss.ssm_account_master (
  rec_id            BIGSERIAL PRIMARY KEY,
  tenant_id         INTEGER,
  company_code      INTEGER,
  account_code      VARCHAR(20) NOT NULL,
  account_name      VARCHAR(200) NOT NULL,
  account_group     VARCHAR(80) NOT NULL,
  parent_code       VARCHAR(20),
  is_group          BOOLEAN NOT NULL DEFAULT FALSE,
  statement_type    VARCHAR(2) NOT NULL,
  classification    VARCHAR(20) NOT NULL,
  expense_type      VARCHAR(10),
  record_status     INTEGER NOT NULL DEFAULT 0,
  aud_user          VARCHAR(50),
  aud_branch        VARCHAR(20),
  aud_date          TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
  created_by        VARCHAR(50),
  created_on        TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
  modified_by       VARCHAR(50),
  modified_on       TIMESTAMP WITHOUT TIME ZONE,
  CONSTRAINT ssm_account_master_statement_chk
    CHECK (statement_type IN ('BS', 'PL')),
  CONSTRAINT ssm_account_master_class_chk
    CHECK (classification IN ('ASSET', 'LIABILITY', 'INCOME', 'EXPENSE')),
  CONSTRAINT ssm_account_master_expense_chk
    CHECK (expense_type IS NULL OR expense_type IN ('DIRECT', 'INDIRECT'))
);

CREATE UNIQUE INDEX IF NOT EXISTS ssm_account_master_code_uk
  ON sss.ssm_account_master (COALESCE(tenant_id, 0), account_code)
  WHERE record_status = 0;

CREATE INDEX IF NOT EXISTS ssm_account_master_group_idx
  ON sss.ssm_account_master (account_group, statement_type, classification);

INSERT INTO sss.ssm_account_master (
  account_code, account_name, account_group, parent_code, is_group,
  statement_type, classification, expense_type, aud_user, created_by
)
VALUES
  ('1000', 'Fixed Assets', 'Fixed Assets', NULL, TRUE, 'BS', 'ASSET', NULL, 'SYSTEM', 'SYSTEM'),
  ('1100', 'Trucks and Commercial Vehicles', 'Fixed Assets', '1000', FALSE, 'BS', 'ASSET', NULL, 'SYSTEM', 'SYSTEM'),
  ('1110', 'Office Equipment', 'Fixed Assets', '1000', FALSE, 'BS', 'ASSET', NULL, 'SYSTEM', 'SYSTEM'),
  ('1120', 'Furniture and Fixtures', 'Fixed Assets', '1000', FALSE, 'BS', 'ASSET', NULL, 'SYSTEM', 'SYSTEM'),
  ('1130', 'Computers', 'Fixed Assets', '1000', FALSE, 'BS', 'ASSET', NULL, 'SYSTEM', 'SYSTEM'),
  ('1190', 'Accumulated Depreciation', 'Fixed Assets', '1000', FALSE, 'BS', 'ASSET', NULL, 'SYSTEM', 'SYSTEM'),

  ('1200', 'Current Assets', 'Current Assets', NULL, TRUE, 'BS', 'ASSET', NULL, 'SYSTEM', 'SYSTEM'),
  ('1210', 'Cash in Hand', 'Current Assets', '1200', FALSE, 'BS', 'ASSET', NULL, 'SYSTEM', 'SYSTEM'),
  ('1220', 'Bank Accounts', 'Current Assets', '1200', FALSE, 'BS', 'ASSET', NULL, 'SYSTEM', 'SYSTEM'),
  ('1230', 'Sundry Debtors', 'Current Assets', '1200', FALSE, 'BS', 'ASSET', NULL, 'SYSTEM', 'SYSTEM'),
  ('1240', 'GST Input CGST', 'Current Assets', '1200', FALSE, 'BS', 'ASSET', NULL, 'SYSTEM', 'SYSTEM'),
  ('1241', 'GST Input SGST', 'Current Assets', '1200', FALSE, 'BS', 'ASSET', NULL, 'SYSTEM', 'SYSTEM'),
  ('1242', 'GST Input IGST', 'Current Assets', '1200', FALSE, 'BS', 'ASSET', NULL, 'SYSTEM', 'SYSTEM'),
  ('1250', 'TDS Receivable', 'Current Assets', '1200', FALSE, 'BS', 'ASSET', NULL, 'SYSTEM', 'SYSTEM'),
  ('1260', 'Advance to Lorry Suppliers', 'Current Assets', '1200', FALSE, 'BS', 'ASSET', NULL, 'SYSTEM', 'SYSTEM'),
  ('1270', 'Advance to Staff', 'Current Assets', '1200', FALSE, 'BS', 'ASSET', NULL, 'SYSTEM', 'SYSTEM'),
  ('1280', 'Prepaid Expenses', 'Current Assets', '1200', FALSE, 'BS', 'ASSET', NULL, 'SYSTEM', 'SYSTEM'),
  ('1290', 'Security Deposits', 'Current Assets', '1200', FALSE, 'BS', 'ASSET', NULL, 'SYSTEM', 'SYSTEM'),
  ('1295', 'Truck Spares Stock', 'Current Assets', '1200', FALSE, 'BS', 'ASSET', NULL, 'SYSTEM', 'SYSTEM'),

  ('2000', 'Capital and Reserves', 'Capital and Reserves', NULL, TRUE, 'BS', 'LIABILITY', NULL, 'SYSTEM', 'SYSTEM'),
  ('2100', 'Capital Account', 'Capital and Reserves', '2000', FALSE, 'BS', 'LIABILITY', NULL, 'SYSTEM', 'SYSTEM'),
  ('2110', 'Reserves and Surplus', 'Capital and Reserves', '2000', FALSE, 'BS', 'LIABILITY', NULL, 'SYSTEM', 'SYSTEM'),

  ('2200', 'Non-Current Liabilities', 'Non-Current Liabilities', NULL, TRUE, 'BS', 'LIABILITY', NULL, 'SYSTEM', 'SYSTEM'),
  ('2210', 'Vehicle Loan', 'Non-Current Liabilities', '2200', FALSE, 'BS', 'LIABILITY', NULL, 'SYSTEM', 'SYSTEM'),
  ('2220', 'Unsecured Loans', 'Non-Current Liabilities', '2200', FALSE, 'BS', 'LIABILITY', NULL, 'SYSTEM', 'SYSTEM'),

  ('2300', 'Current Liabilities', 'Current Liabilities', NULL, TRUE, 'BS', 'LIABILITY', NULL, 'SYSTEM', 'SYSTEM'),
  ('2310', 'Sundry Creditors', 'Current Liabilities', '2300', FALSE, 'BS', 'LIABILITY', NULL, 'SYSTEM', 'SYSTEM'),
  ('2320', 'Lorry Hire Payable', 'Current Liabilities', '2300', FALSE, 'BS', 'LIABILITY', NULL, 'SYSTEM', 'SYSTEM'),
  ('2330', 'Loading and Unloading Payable', 'Current Liabilities', '2300', FALSE, 'BS', 'LIABILITY', NULL, 'SYSTEM', 'SYSTEM'),
  ('2340', 'Advance from Customers', 'Current Liabilities', '2300', FALSE, 'BS', 'LIABILITY', NULL, 'SYSTEM', 'SYSTEM'),
  ('2350', 'GST Output CGST', 'Current Liabilities', '2300', FALSE, 'BS', 'LIABILITY', NULL, 'SYSTEM', 'SYSTEM'),
  ('2351', 'GST Output SGST', 'Current Liabilities', '2300', FALSE, 'BS', 'LIABILITY', NULL, 'SYSTEM', 'SYSTEM'),
  ('2352', 'GST Output IGST', 'Current Liabilities', '2300', FALSE, 'BS', 'LIABILITY', NULL, 'SYSTEM', 'SYSTEM'),
  ('2360', 'TDS Payable', 'Current Liabilities', '2300', FALSE, 'BS', 'LIABILITY', NULL, 'SYSTEM', 'SYSTEM'),
  ('2370', 'Salary Payable', 'Current Liabilities', '2300', FALSE, 'BS', 'LIABILITY', NULL, 'SYSTEM', 'SYSTEM'),
  ('2380', 'Expenses Payable', 'Current Liabilities', '2300', FALSE, 'BS', 'LIABILITY', NULL, 'SYSTEM', 'SYSTEM'),
  ('2390', 'PF and ESI Payable', 'Current Liabilities', '2300', FALSE, 'BS', 'LIABILITY', NULL, 'SYSTEM', 'SYSTEM'),
  ('2395', 'Bank Overdraft and Cash Credit', 'Current Liabilities', '2300', FALSE, 'BS', 'LIABILITY', NULL, 'SYSTEM', 'SYSTEM'),

  ('3000', 'Direct Income', 'Direct Income', NULL, TRUE, 'PL', 'INCOME', NULL, 'SYSTEM', 'SYSTEM'),
  ('3100', 'Freight Income', 'Direct Income', '3000', FALSE, 'PL', 'INCOME', NULL, 'SYSTEM', 'SYSTEM'),
  ('3110', 'Loading and Unloading Income', 'Direct Income', '3000', FALSE, 'PL', 'INCOME', NULL, 'SYSTEM', 'SYSTEM'),
  ('3120', 'Detention Income', 'Direct Income', '3000', FALSE, 'PL', 'INCOME', NULL, 'SYSTEM', 'SYSTEM'),
  ('3130', 'Other Operating Income', 'Direct Income', '3000', FALSE, 'PL', 'INCOME', NULL, 'SYSTEM', 'SYSTEM'),
  ('3140', 'Fuel Surcharge Income', 'Direct Income', '3000', FALSE, 'PL', 'INCOME', NULL, 'SYSTEM', 'SYSTEM'),
  ('3150', 'Freight on Value Income', 'Direct Income', '3000', FALSE, 'PL', 'INCOME', NULL, 'SYSTEM', 'SYSTEM'),
  ('3170', 'Delivery Income', 'Direct Income', '3000', FALSE, 'PL', 'INCOME', NULL, 'SYSTEM', 'SYSTEM'),
  ('3180', 'Handling Income', 'Direct Income', '3000', FALSE, 'PL', 'INCOME', NULL, 'SYSTEM', 'SYSTEM'),
  ('3190', 'Stationery Income', 'Direct Income', '3000', FALSE, 'PL', 'INCOME', NULL, 'SYSTEM', 'SYSTEM'),
  ('3195', 'Door Pickup Income', 'Direct Income', '3000', FALSE, 'PL', 'INCOME', NULL, 'SYSTEM', 'SYSTEM'),
  ('3198', 'Door Delivery Income', 'Direct Income', '3000', FALSE, 'PL', 'INCOME', NULL, 'SYSTEM', 'SYSTEM'),

  ('3200', 'Indirect Income', 'Indirect Income', NULL, TRUE, 'PL', 'INCOME', NULL, 'SYSTEM', 'SYSTEM'),
  ('3210', 'Interest Income', 'Indirect Income', '3200', FALSE, 'PL', 'INCOME', NULL, 'SYSTEM', 'SYSTEM'),
  ('3220', 'Miscellaneous Income', 'Indirect Income', '3200', FALSE, 'PL', 'INCOME', NULL, 'SYSTEM', 'SYSTEM'),

  ('4000', 'Direct Expenses', 'Direct Expenses', NULL, TRUE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4100', 'Lorry Hire Charges', 'Direct Expenses', '4000', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4110', 'Diesel and Fuel', 'Direct Expenses', '4000', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4120', 'Toll and FASTag', 'Direct Expenses', '4000', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4130', 'Loading Charges', 'Direct Expenses', '4000', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4140', 'Unloading Charges', 'Direct Expenses', '4000', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4150', 'Hamali and Trip Labour', 'Direct Expenses', '4000', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4160', 'Driver Bata and Trip Allowance', 'Direct Expenses', '4000', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4170', 'Transit Insurance', 'Direct Expenses', '4000', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4180', 'Pickup Charges', 'Direct Expenses', '4000', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4190', 'Delivery Charges', 'Direct Expenses', '4000', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4200', 'Tyre and Tube', 'Direct Expenses', '4000', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4210', 'Green Tax and Border Charges', 'Direct Expenses', '4000', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4220', 'Vehicle Running on Trip', 'Direct Expenses', '4000', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4230', 'Shortage, Damage and Claims', 'Direct Expenses', '4000', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4240', 'Booking Commission', 'Direct Expenses', '4000', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4250', 'Warehouse Handling', 'Direct Expenses', '4000', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4260', 'Detention Paid', 'Direct Expenses', '4000', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),

  ('5000', 'Indirect Expenses', 'Indirect Expenses', NULL, TRUE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5100', 'Salaries and Wages', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5110', 'Staff Welfare', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5120', 'Office Rent', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5130', 'Godown Rent', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5140', 'Electricity', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5150', 'Telephone and Internet', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5160', 'Printing and Stationery', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5170', 'Travelling and Conveyance', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5180', 'Legal and Professional Fees', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5190', 'Audit Fees', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5200', 'Bank Charges', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5210', 'Interest on Borrowings', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5220', 'Depreciation', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5230', 'Vehicle Insurance', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5240', 'Office Insurance', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5250', 'Repairs and Maintenance - Vehicles', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5260', 'Repairs and Maintenance - Office', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5270', 'Advertisement and Business Promotion', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5280', 'GPS and Software Subscription', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5290', 'Security Charges', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5300', 'Rates and Taxes', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5310', 'Postage and Courier', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5320', 'Bad Debts', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5330', 'Office and General Expenses', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),
  ('5340', 'Ineligible GST', 'Indirect Expenses', '5000', FALSE, 'PL', 'EXPENSE', 'INDIRECT', 'SYSTEM', 'SYSTEM'),

  ('4300', 'Truck Expenses', 'Truck Expenses', '4000', TRUE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4310', 'Truck Spares', 'Truck Expenses', '4300', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4320', 'Truck Insurance', 'Truck Expenses', '4300', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4330', 'Fitness Certificate', 'Truck Expenses', '4300', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4340', 'Permit and National Permit', 'Truck Expenses', '4300', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4350', 'Road Tax and Token Tax', 'Truck Expenses', '4300', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4360', 'PUC and Pollution Certificate', 'Truck Expenses', '4300', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4370', 'Engine Oil and Lubricants', 'Truck Expenses', '4300', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4380', 'Battery', 'Truck Expenses', '4300', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4390', 'Truck Repairs and Workshop', 'Truck Expenses', '4300', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4395', 'RTO and Other Statutory Charges', 'Truck Expenses', '4300', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM'),
  ('4398', 'Other Truck Expenses', 'Truck Expenses', '4300', FALSE, 'PL', 'EXPENSE', 'DIRECT', 'SYSTEM', 'SYSTEM')
ON CONFLICT DO NOTHING;
