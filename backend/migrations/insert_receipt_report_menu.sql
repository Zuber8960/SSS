INSERT INTO sss.ssm_menu (
  menu_id, parent_menu_id, menu_name, menu_path, menu_icon, display_seq, active_yn, record_status, created_by, created_on, updated_by, updated_on
)
SELECT
  '707', '700', 'Receipt Report', '/reports/receipt-report', NULL, '7', 'Y', 0, '1', NOW(), '1', NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM sss.ssm_menu WHERE menu_path = '/reports/receipt-report'
);

INSERT INTO sss.ssm_role_menu (role_code, menu_id, view_yn, add_yn, edit_yn, delete_yn, created_by, created_on, updated_by, updated_on)
SELECT g.role_code, '707', g.view_yn, g.add_yn, g.edit_yn, g.delete_yn, g.created_by, NOW(), g.updated_by, NOW()
FROM (
  SELECT DISTINCT ON (rm.role_code) rm.role_code, rm.view_yn, rm.add_yn, rm.edit_yn, rm.delete_yn, rm.created_by, rm.updated_by
  FROM sss.ssm_role_menu rm
  JOIN sss.ssm_menu m ON m.menu_id = rm.menu_id
  WHERE m.menu_path = '/reports/invoice-report'
  ORDER BY rm.role_code, rm.rec_id
) g
WHERE NOT EXISTS (
  SELECT 1 FROM sss.ssm_role_menu rm WHERE rm.role_code = g.role_code AND rm.menu_id = '707'
);
