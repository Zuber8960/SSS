import { useEffect, useState } from "react";
import { Autocomplete, TextField } from "@mui/material";
import MainLayout from "../../layouts/MainLayout";
import { DataTable, FormField, PageBody, PageToolbar } from "../../components/common/MasterPage";
import useAlert from "../../components/common/UseAlert";
import CommonAlertDialog from "../../components/common/CommonAlertDialog";
import useLoading from "../../components/common/UseLoading";
import LoadingOverlay from "../../components/common/LoadingOverlay";
import { AddIcon, SaveIcon } from "../../components/common/icons";
import { fetchBankAccounts, fetchBankNames, saveBankAccount } from "../../utils/bankAccount";

const ACCOUNT_TYPES = [
  { value: "Current", label: "Current" },
  { value: "Saving", label: "Saving" },
];

const empty = { bank_name: "", account_type: "", account_no: "", branch_name: "", ifsc: "" };

export default function BankAccountPage() {
  const { dialog, closeAlert, showSuccess, showError } = useAlert();
  const { isLoading, withLoading } = useLoading();
  const [banks, setBanks] = useState([]);
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState(empty);

  const load = async () => {
    const [names, accounts] = await Promise.all([fetchBankNames(), fetchBankAccounts()]);
    setBanks(names);
    setRows(accounts);
  };

  useEffect(() => {
    withLoading(load).catch((error) => showError(error?.response?.data?.message || error.message));
  }, []);

  const save = async () => {
    try {
      const saved = await withLoading(() => saveBankAccount(form));
      showSuccess(`${saved.gl_code} — ${saved.bank_name} / ${saved.account_no} saved`);
      setForm(empty);
      setRows(await fetchBankAccounts());
    } catch (error) {
      showError(error?.response?.data?.message || error.message);
    }
  };

  return (
    <MainLayout>
      <PageBody title="Bank Account">
        <LoadingOverlay isLoading={isLoading} message="Working..." />
        <CommonAlertDialog dialog={dialog} onClose={closeAlert} />
        <PageToolbar
          actions={[
            { label: "New", icon: <AddIcon />, onClick: () => setForm(empty) },
            { label: "Save", icon: <SaveIcon />, onClick: save },
          ]}
        />
        <div style={{ background: "#fff", border: "1px solid #dfeaf8", borderRadius: 8, padding: 16, marginBottom: 12 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "12px 14px", alignItems: "center" }}>
            <Autocomplete
              options={banks.map((bank) => bank.bank_name)}
              value={form.bank_name || null}
              onChange={(_, value) => setForm((prev) => ({ ...prev, bank_name: value || "" }))}
              renderInput={(params) => <TextField {...params} label="Bank" size="small" />}
            />
            <FormField label="Account type" name="account_type" form={form} setForm={setForm} options={ACCOUNT_TYPES} />
            <FormField label="Account number" name="account_no" form={form} setForm={setForm} maxLength={40} />
            <FormField label="Branch name" name="branch_name" form={form} setForm={setForm} maxLength={120} />
            <FormField label="IFSC" name="ifsc" form={form} setForm={setForm} maxLength={20} />
          </div>
        </div>
        <div style={{ background: "#fff", border: "1px solid #dfeaf8", borderRadius: 8, padding: 8 }}>
          <DataTable
            columns={[
              { key: "gl_code", label: "Account code", minWidth: 120 },
              { key: "bank_name", label: "Bank", minWidth: 180 },
              { key: "account_type", label: "Account type", minWidth: 140 },
              { key: "account_no", label: "Account number", minWidth: 180 },
              { key: "branch_name", label: "Branch name", minWidth: 180 },
              { key: "ifsc", label: "IFSC", minWidth: 120 },
            ]}
            rows={rows.map((row) => ({ ...row, id: row.record_id }))}
            getKey={(row) => row.record_id}
            dense
            isHeight={360}
          />
        </div>
      </PageBody>
    </MainLayout>
  );
}
