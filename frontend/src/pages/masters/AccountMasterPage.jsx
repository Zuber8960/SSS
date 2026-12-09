import { useEffect, useMemo, useRef, useState } from "react";
import { NoteAddIcon, SaveIcon, EditIcon, DeleteIcon } from "../../components/common/icons";
import MainLayout from "../../layouts/MainLayout";
import {
  PageBody,
  PageToolbar,
  FormPanel,
  DataTable,
} from "../../components/common/MasterPage";
import { TextField, FormControl, InputLabel, Select, MenuItem } from "@mui/material";
import {
  deleteAccount,
  fetchAllAccounts,
  fetchNextAccountCode,
  saveAccount,
  updateAccount,
} from "../../utils/accountMaster";
import useAlert from "../../components/common/UseAlert";
import CommonAlertDialog from "../../components/common/CommonAlertDialog";

const fieldSx = {
  "& .MuiInputBase-input": { fontSize: 13 },
  "& .MuiSelect-select": { fontSize: 13 },
  "& .MuiInputLabel-root": { fontSize: 13 },
};

const BOOKS = [
  { value: "BS", label: "Balance Sheet" },
  { value: "PL", label: "Profit & Loss" },
];

const NATURES = {
  BS: [
    { value: "ASSET", label: "Asset" },
    { value: "LIABILITY", label: "Liability" },
  ],
  PL: [
    { value: "INCOME", label: "Income" },
    { value: "EXPENSE", label: "Expense" },
  ],
};

const FILTERS = [
  { id: "ALL", label: "All" },
  { id: "BS", label: "Balance Sheet" },
  { id: "PL", label: "Profit & Loss" },
  { id: "ASSET", label: "Assets" },
  { id: "LIABILITY", label: "Liabilities" },
  { id: "INCOME", label: "Income" },
  { id: "DIRECT", label: "Direct" },
  { id: "INDIRECT", label: "Indirect" },
];

const emptyForm = {
  rec_id: "",
  account_code: "",
  account_name: "",
  account_group: "",
  parent_code: "",
  is_group: false,
  statement_type: "PL",
  classification: "EXPENSE",
  expense_type: "DIRECT",
};

const codeSort = (left, right) => {
  const leftNo = Number(left);
  const rightNo = Number(right);
  if (Number.isFinite(leftNo) && Number.isFinite(rightNo) && leftNo !== rightNo) return leftNo - rightNo;
  return String(left || "").localeCompare(String(right || ""));
};

function Choice({ label, active, onClick }) {
  return (
    <button type="button" className={active ? "acct-choice on" : "acct-choice"} onClick={onClick}>
      {label}
    </button>
  );
}

function Badge({ children, tone }) {
  return <span className={`acct-badge ${tone}`}>{children}</span>;
}

export default function AccountMasterPage() {
  const { dialog, closeAlert, showSuccess, showError, showWarning } = useAlert();
  const [accounts, setAccounts] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [isEditing, setIsEditing] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [saving, setSaving] = useState(false);
  const [codeManual, setCodeManual] = useState(false);
  const codeManualRef = useRef(false);
  const groupManual = useRef(false);
  codeManualRef.current = codeManual;

  const setField = (name, value) => setForm((prev) => ({ ...prev, [name]: value }));

  const loadAccounts = async () => {
    const data = await fetchAllAccounts();
    setAccounts(Array.isArray(data) ? data : []);
  };

  useEffect(() => {
    loadAccounts().catch((error) => showError(error.message || "Could not load accounts"));
  }, []);

  const parentOptions = useMemo(() => {
    return accounts
      .filter((row) =>
        row.is_group
        && row.statement_type === form.statement_type
        && row.classification === form.classification
        && (form.classification !== "EXPENSE" || row.expense_type === form.expense_type)
        && String(row.rec_id) !== String(form.rec_id || "")
      )
      .slice()
      .sort((left, right) => codeSort(left.account_code, right.account_code));
  }, [accounts, form.statement_type, form.classification, form.expense_type, form.rec_id]);

  useEffect(() => {
    if (codeManual) return undefined;
    if (!form.is_group && !form.parent_code) {
      setForm((prev) => (prev.account_code ? { ...prev, account_code: "" } : prev));
      return undefined;
    }
    let cancelled = false;
    fetchNextAccountCode({
      parent_code: form.parent_code,
      statement_type: form.statement_type,
      classification: form.classification,
      expense_type: form.expense_type,
      is_group: form.is_group,
    })
      .then((code) => {
        if (cancelled || codeManualRef.current || !code) return;
        setForm((prev) => ({ ...prev, account_code: code }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [codeManual, form.is_group, form.parent_code, form.statement_type, form.classification, form.expense_type]);

  const clearForm = () => {
    codeManualRef.current = false;
    setCodeManual(false);
    groupManual.current = false;
    setIsEditing(false);
    setForm(emptyForm);
  };

  const pickStatement = (statementType) => {
    setForm((prev) => {
      const natures = NATURES[statementType];
      const classification = natures.some((item) => item.value === prev.classification)
        ? prev.classification
        : natures[0].value;
      return {
        ...prev,
        statement_type: statementType,
        classification,
        expense_type: classification === "EXPENSE" ? (prev.expense_type || "DIRECT") : "",
        parent_code: "",
        account_group: prev.is_group ? prev.account_group : "",
      };
    });
  };

  const pickNature = (classification) => {
    setForm((prev) => ({
      ...prev,
      classification,
      expense_type: classification === "EXPENSE" ? (prev.expense_type || "DIRECT") : "",
      parent_code: "",
      account_group: prev.is_group ? prev.account_group : "",
    }));
  };

  const pickExpense = (expenseType) => {
    setForm((prev) => ({
      ...prev,
      expense_type: expenseType,
      parent_code: "",
      account_group: prev.is_group ? prev.account_group : "",
    }));
  };

  const pickKind = (isGroup) => {
    setForm((prev) => {
      const parent = accounts.find((row) => row.account_code === prev.parent_code);
      return {
        ...prev,
        is_group: isGroup,
        account_group: isGroup
          ? (prev.account_group || prev.account_name)
          : (parent?.account_group || ""),
      };
    });
  };

  const pickParent = (parentCode) => {
    const parent = accounts.find((row) => row.account_code === parentCode);
    setForm((prev) => ({
      ...prev,
      parent_code: parentCode,
      account_group: prev.is_group
        ? (groupManual.current ? prev.account_group : (prev.account_group || prev.account_name))
        : (parent?.account_group || ""),
    }));
  };

  const useNextCode = async () => {
    codeManualRef.current = false;
    setCodeManual(false);
    if (!form.is_group && !form.parent_code) {
      setField("account_code", "");
      return;
    }
    try {
      const code = await fetchNextAccountCode({
        parent_code: form.parent_code,
        statement_type: form.statement_type,
        classification: form.classification,
        expense_type: form.expense_type,
        is_group: form.is_group,
      });
      if (!codeManualRef.current && code) setField("account_code", code);
    } catch (error) {
      showError(error.message || "Could not suggest a code");
    }
  };

  const editAccount = (row) => {
    codeManualRef.current = true;
    setCodeManual(true);
    groupManual.current = true;
    setIsEditing(true);
    setForm({
      rec_id: row.rec_id ?? "",
      account_code: row.account_code ?? "",
      account_name: row.account_name ?? "",
      account_group: row.account_group ?? "",
      parent_code: row.parent_code ?? "",
      is_group: Boolean(row.is_group),
      statement_type: row.statement_type || "PL",
      classification: row.classification || "EXPENSE",
      expense_type: row.expense_type || "",
    });
  };

  const save = async () => {
    if (!form.account_name.trim()) {
      showError("Account name is required");
      return;
    }
    if (!form.is_group && !form.parent_code) {
      showError("Choose the group this account belongs to");
      return;
    }
    if (!form.account_code.trim()) {
      showError("Account code is required");
      return;
    }
    const payload = {
      account_code: form.account_code.trim(),
      account_name: form.account_name.trim(),
      account_group: (form.account_group || form.account_name).trim(),
      parent_code: form.parent_code || null,
      is_group: Boolean(form.is_group),
      statement_type: form.statement_type,
      classification: form.classification,
      expense_type: form.classification === "EXPENSE" ? form.expense_type : null,
    };
    try {
      setSaving(true);
      if (isEditing && form.rec_id) {
        await updateAccount(form.rec_id, payload);
        showSuccess("Account updated");
      } else {
        await saveAccount(payload);
        showSuccess("Account saved");
      }
      clearForm();
      await loadAccounts();
    } catch (error) {
      showError(error.message || "Could not save the account");
    } finally {
      setSaving(false);
    }
  };

  const removeAccount = (row) => {
    showWarning("Delete account", `Delete ${row.account_code} ${row.account_name}?`, async () => {
      try {
        await deleteAccount(row.rec_id);
        if (String(form.rec_id) === String(row.rec_id)) clearForm();
        showSuccess("Account deleted");
        await loadAccounts();
      } catch (error) {
        showError(error.message || "Could not delete the account");
      }
    });
  };

  const filteredRows = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    return accounts.filter((row) => {
      if (filter === "BS" || filter === "PL") {
        if (row.statement_type !== filter) return false;
      } else if (filter === "DIRECT" || filter === "INDIRECT") {
        if (row.expense_type !== filter) return false;
      } else if (filter !== "ALL" && row.classification !== filter) {
        return false;
      }
      if (!query) return true;
      return [row.account_code, row.account_name, row.account_group, row.parent_code]
        .some((value) => String(value || "").toLowerCase().includes(query));
    });
  }, [accounts, filter, searchText]);

  const columns = [
    {
      key: "account_code",
      label: "Code",
      minWidth: 90,
      width: 100,
      sortComparator: codeSort,
      render: (row) => <strong>{row.account_code}</strong>,
    },
    { key: "account_name", label: "Account Name", minWidth: 220, align: "left", headerAlign: "left" },
    { key: "account_group", label: "Group", minWidth: 160, align: "left", headerAlign: "left" },
    {
      key: "statement_type",
      label: "Books",
      minWidth: 90,
      render: (row) => (row.statement_type === "BS" ? "Balance Sheet" : "Profit & Loss"),
    },
    {
      key: "classification",
      label: "Nature",
      minWidth: 110,
      render: (row) => {
        const label = { ASSET: "Asset", LIABILITY: "Liability", INCOME: "Income", EXPENSE: "Expense" }[row.classification] || row.classification;
        return <Badge tone={String(row.classification || "").toLowerCase()}>{label}</Badge>;
      },
    },
    {
      key: "expense_type",
      label: "Expense",
      minWidth: 100,
      render: (row) => row.expense_type
        ? <Badge tone={row.expense_type === "DIRECT" ? "direct" : "indirect"}>{row.expense_type === "DIRECT" ? "Direct" : "Indirect"}</Badge>
        : "—",
    },
    {
      key: "is_group",
      label: "Type",
      minWidth: 90,
      render: (row) => (row.is_group ? "Group" : "Account"),
    },
    { key: "parent_code", label: "Under", minWidth: 90 },
  ];

  const editingLabel = isEditing
    ? `Editing ${form.account_code || ""} ${form.account_name || ""}`.trim()
    : "New account";

  return (
    <MainLayout>
      <PageBody title="Account Master" className="account-master-page">
        <style>{`
          .account-master-page .acct-form {
            background: #fff;
            border: 1px solid #ede9fe;
            border-radius: 12px;
            padding: 14px 14px 4px;
            margin-bottom: 12px;
          }
          .account-master-page .acct-choices {
            display: flex;
            flex-wrap: wrap;
            gap: 14px 22px;
            margin-bottom: 12px;
          }
          .account-master-page .acct-choice-set {
            display: flex;
            flex-direction: column;
            gap: 6px;
          }
          .account-master-page .acct-choice-set span {
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.04em;
            text-transform: uppercase;
            color: #6d28d9;
          }
          .account-master-page .acct-pills {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
          }
          .account-master-page .acct-choice {
            border: 1px solid #ddd6fe;
            background: #faf7ff;
            color: #5b21b6;
            border-radius: 999px;
            padding: 5px 12px;
            font-size: 13px;
            cursor: pointer;
          }
          .account-master-page .acct-choice.on {
            background: #6d28d9;
            border-color: #6d28d9;
            color: #fff;
          }
          .account-master-page .acct-head {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 12px;
            margin-bottom: 8px;
          }
          .account-master-page .acct-head strong {
            color: #4c1d95;
            font-size: 14px;
          }
          .account-master-page .acct-hint button {
            border: none;
            background: transparent;
            color: #6d28d9;
            font-size: 12px;
            font-weight: 700;
            cursor: pointer;
            padding: 0;
          }
          .account-master-page .acct-hint {
            margin: 2px 0 12px;
            color: #64748b;
            font-size: 12px;
          }
          .account-master-page .acct-filters {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            margin: 4px 0 10px;
          }
          .account-master-page .acct-badge {
            display: inline-flex;
            align-items: center;
            border-radius: 999px;
            padding: 1px 8px;
            font-size: 12px;
            font-weight: 700;
          }
          .account-master-page .acct-badge.asset { background: #dbeafe; color: #1d4ed8; }
          .account-master-page .acct-badge.liability { background: #fee2e2; color: #b91c1c; }
          .account-master-page .acct-badge.income { background: #dcfce7; color: #166534; }
          .account-master-page .acct-badge.expense { background: #ffedd5; color: #9a3412; }
          .account-master-page .acct-badge.direct { background: #d1fae5; color: #047857; }
          .account-master-page .acct-badge.indirect { background: #fef3c7; color: #92400e; }
          .account-master-page .dgt-row-group,
          .account-master-page .dgt-row-group .MuiDataGrid-cell {
            background: #f5f3ff !important;
            font-weight: 650;
          }
        `}</style>

        <PageToolbar
          actions={[
            { label: "New", icon: <NoteAddIcon />, onClick: clearForm },
            { label: saving ? "Saving" : "Save", icon: <SaveIcon />, onClick: saving ? undefined : save },
          ]}
          search={{ placeholder: "Search code, name, or group", value: searchText, onChange: setSearchText }}
        />

        <div className="acct-form">
          <div className="acct-head">
            <strong>{editingLabel}</strong>
          </div>
          <div className="acct-choices">
            <div className="acct-choice-set">
              <span>Books</span>
              <div className="acct-pills">
                {BOOKS.map((item) => (
                  <Choice key={item.value} label={item.label} active={form.statement_type === item.value} onClick={() => pickStatement(item.value)} />
                ))}
              </div>
            </div>
            <div className="acct-choice-set">
              <span>Nature</span>
              <div className="acct-pills">
                {NATURES[form.statement_type].map((item) => (
                  <Choice key={item.value} label={item.label} active={form.classification === item.value} onClick={() => pickNature(item.value)} />
                ))}
              </div>
            </div>
            {form.classification === "EXPENSE" && (
              <div className="acct-choice-set">
                <span>Expense</span>
                <div className="acct-pills">
                  <Choice label="Direct" active={form.expense_type === "DIRECT"} onClick={() => pickExpense("DIRECT")} />
                  <Choice label="Indirect" active={form.expense_type === "INDIRECT"} onClick={() => pickExpense("INDIRECT")} />
                </div>
              </div>
            )}
            <div className="acct-choice-set">
              <span>Kind</span>
              <div className="acct-pills">
                <Choice label="Account" active={!form.is_group} onClick={() => pickKind(false)} />
                <Choice label="Group" active={form.is_group} onClick={() => pickKind(true)} />
              </div>
            </div>
          </div>

          <FormPanel columns={4}>
            <FormControl fullWidth size="small" sx={fieldSx}>
              <InputLabel>Under group</InputLabel>
              <Select
                label="Under group"
                value={form.parent_code}
                onChange={(event) => pickParent(event.target.value)}
              >
                <MenuItem value="">{form.is_group ? "Top level" : "Select a group"}</MenuItem>
                {parentOptions.map((row) => (
                  <MenuItem key={row.rec_id} value={row.account_code}>
                    {row.account_code} — {row.account_name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              size="small"
              label="Account group"
              fullWidth
              sx={fieldSx}
              value={form.account_group}
              disabled={!form.is_group}
              onChange={(event) => {
                groupManual.current = true;
                setField("account_group", event.target.value);
              }}
            />
            <TextField
              size="small"
              label="Account code"
              fullWidth
              sx={fieldSx}
              value={form.account_code}
              onChange={(event) => {
                codeManualRef.current = true;
                setCodeManual(true);
                setField("account_code", event.target.value.toUpperCase());
              }}
              helperText={codeManual ? "Code edited by hand" : "Next code from this group"}
            />
            <TextField
              size="small"
              label="Account name"
              fullWidth
              sx={fieldSx}
              value={form.account_name}
              onChange={(event) => {
                const accountName = event.target.value;
                setForm((prev) => ({
                  ...prev,
                  account_name: accountName,
                  account_group: prev.is_group && !groupManual.current ? accountName : prev.account_group,
                }));
              }}
            />
          </FormPanel>
          <p className="acct-hint">
            A new account takes the next code in the selected group. You can type a different code, and you can change the code of an account that is already saved.
            {" "}
            <button type="button" onClick={useNextCode}>Use the next code</button>
          </p>
        </div>

        <div className="acct-filters">
          {FILTERS.map((item) => (
            <Choice key={item.id} label={item.label} active={filter === item.id} onClick={() => setFilter(item.id)} />
          ))}
        </div>

        <DataTable
          columns={columns}
          rows={filteredRows.map((row) => ({ ...row, row_tone: row.is_group ? "group" : "" }))}
          getKey={(row) => row.rec_id}
          isHeight={480}
          statusKey="row_tone"
          rowColors={{ group: "#f5f3ff" }}
          actions={[
            { label: "Edit", icon: <EditIcon />, onClick: editAccount },
            { label: "Delete", icon: <DeleteIcon />, onClick: removeAccount },
          ]}
        />
      </PageBody>
      <CommonAlertDialog dialog={dialog} onClose={closeAlert} />
    </MainLayout>
  );
}
