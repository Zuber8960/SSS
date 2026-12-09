DO $$
DECLARE
  v_parent bigint;
  v_src bigint;
  v_seq numeric;
  v_id bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM sss.ssm_menu WHERE menu_path = '/masters/account') THEN
    RETURN;
  END IF;

  SELECT parent_menu_id, menu_id
    INTO v_parent, v_src
  FROM sss.ssm_menu
  WHERE menu_path = '/masters/division'
    AND COALESCE(record_status, 0) = 0
  ORDER BY rec_id
  LIMIT 1;

  SELECT COALESCE(MAX(display_seq), 0) + 1
    INTO v_seq
  FROM sss.ssm_menu
  WHERE parent_menu_id IS NOT DISTINCT FROM v_parent;

  SELECT COALESCE(MAX(menu_id), 700) + 1
    INTO v_id
  FROM sss.ssm_menu;

  INSERT INTO sss.ssm_menu (
    menu_id, parent_menu_id, menu_name, menu_path, menu_icon, display_seq,
    active_yn, record_status, created_by, created_on, updated_by, updated_on
  ) VALUES (
    v_id, v_parent, 'Account Master', '/masters/account', NULL, v_seq,
    'Y', 0, 1, NOW(), 1, NOW()
  );

  IF v_src IS NOT NULL THEN
    INSERT INTO sss.ssm_role_menu (
      role_code, menu_id, view_yn, add_yn, edit_yn, delete_yn, created_by, created_on, updated_by, updated_on
    )
    SELECT rm.role_code, v_id, rm.view_yn, rm.add_yn, rm.edit_yn, rm.delete_yn,
           rm.created_by, NOW(), rm.updated_by, NOW()
    FROM sss.ssm_role_menu rm
    WHERE rm.menu_id = v_src
      AND NOT EXISTS (
        SELECT 1 FROM sss.ssm_role_menu existing
        WHERE existing.role_code = rm.role_code AND existing.menu_id = v_id
      );
  END IF;
END $$;
