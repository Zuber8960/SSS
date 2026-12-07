import { useState, useEffect } from "react";
import { NoteAddIcon, SaveIcon, RefreshIcon, EditIcon, DeleteIcon } from "../../components/common/icons";
import MainLayout from "../../layouts/MainLayout";
import { fetchTenantsAdmin, createTenant, updateTenant, deleteTenant } from "../../utils/tenantMaster";
import {
  DataTable,
  FormPanel,
  PageBody,
  PageToolbar,
} from "../../components/common/MasterPage";
import { TextField } from "@mui/material";
import CommonAlertDialog from "../../components/common/CommonAlertDialog";
import useAlert from "../../components/common/UseAlert";

const fieldSx = { "& .MuiInputBase-input": { fontSize: 13 }, "& .MuiInputLabel-root": { fontSize: 13 } };

const columns = [
  { key: "user_id", label: "Login User ID" },
  { key: "tenant_code", label: "Tenant Code" },
  { key: "tenant_name", label: "Tenant Name" },
  { key: "tenant_slug", label: "Login Address", render: (row) => (row.tenant_slug ? `/${row.tenant_slug}/login` : "") },
  { key: "company_code", label: "Company Code" },
];

const emptyForm = {
  rec_id: null,
  user_id: "",
  tenant_password: "",
  tenant_code: "",
  tenant_name: "",
  tenant_slug: "",
  company_code: "",
  tagline: "",
  logo_url: "",
};

export default function TenantPage() {
  const [searchText, setSearchText] = useState("");
  const [tenants, setTenants] = useState([]);
  const [loading, setLoading] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const { dialog, closeAlert, showSuccess, showError, showWarning } = useAlert();

  const setField = (name, value) => setForm((prev) => ({ ...prev, [name]: value }));

  const loadTenants = async () => {
    try {
      setLoading(true);
      setTenants(await fetchTenantsAdmin());
    } catch (err) {
      showError(err.message || "Failed to load tenants");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTenants();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clearForm = () => {
    setForm(emptyForm);
    setIsEditing(false);
  };

  const saveTenant = async () => {
    if (!form.user_id || !form.tenant_code || !form.tenant_name || (!isEditing && !form.tenant_password)) {
      showError("Login user id, tenant code, tenant name, and password are required");
      return;
    }
    const payload = {
      user_id: form.user_id,
      tenant_code: form.tenant_code,
      tenant_name: form.tenant_name,
      tenant_slug: form.tenant_slug,
      company_code: form.company_code,
      tagline: form.tagline,
      logo_url: form.logo_url,
      tenant_password: form.tenant_password,
    };
    try {
      setLoading(true);
      if (isEditing) {
        const updated = await updateTenant(form.rec_id, payload);
        setTenants((prev) => prev.map((row) => (row.rec_id === form.rec_id ? updated : row)));
        showSuccess("Tenant updated successfully");
      } else {
        const created = await createTenant(payload);
        setTenants((prev) => [...prev, created]);
        showSuccess("Tenant created successfully");
      }
      clearForm();
    } catch (err) {
      showError(err.message || "Failed to save tenant");
    } finally {
      setLoading(false);
    }
  };

  const editTenant = (row) => {
    setForm({
      rec_id: row.rec_id,
      user_id: row.user_id ?? "",
      tenant_password: "",
      tenant_code: row.tenant_code || "",
      tenant_name: row.tenant_name || "",
      tenant_slug: row.tenant_slug || "",
      company_code: row.company_code || "",
      tagline: row.tagline || "",
      logo_url: row.logo_url || "",
    });
    setIsEditing(true);
  };

  const handleDelete = (row) => {
    showWarning("Confirm Delete", `Delete tenant '${row.tenant_code}'? It will disappear from the login page.`, async () => {
      try {
        setLoading(true);
        await deleteTenant(row.rec_id);
        setTenants((prev) => prev.filter((item) => item.rec_id !== row.rec_id));
        if (form.rec_id === row.rec_id) clearForm();
        showSuccess("Tenant deleted successfully");
      } catch (err) {
        showError(err.message || "Failed to delete tenant");
      } finally {
        setLoading(false);
      }
    });
  };

  const filtered = tenants.filter((row) => {
    const q = searchText.toLowerCase();
    return [row.tenant_code, row.tenant_name, row.tenant_slug, String(row.user_id || ""), String(row.company_code || "")]
      .some((value) => value.toLowerCase().includes(q));
  });

  return (
    <MainLayout>
      <PageBody title="Tenant Master">
        <PageToolbar
          actions={[
            { label: "New", icon: <NoteAddIcon />, onClick: clearForm },
            { label: "Save", icon: <SaveIcon />, onClick: saveTenant },
            { label: "Refresh", icon: <RefreshIcon />, onClick: loadTenants },
          ]}
          search={{ placeholder: "Search Tenant...", value: searchText, onChange: setSearchText }}
        />
        {loading && <div className="alertBox info">Loading...</div>}
        <FormPanel columns={3}>
          <TextField size="small" label="Login User ID" fullWidth sx={fieldSx}
            value={form.user_id} onChange={(e) => setField("user_id", e.target.value)}
            disabled={isEditing} />
          <TextField size="small" label={isEditing ? "New Password (optional)" : "Password"} type="password" fullWidth sx={fieldSx}
            value={form.tenant_password} onChange={(e) => setField("tenant_password", e.target.value)} />
          <TextField size="small" label="Tenant Code" fullWidth sx={fieldSx}
            value={form.tenant_code} onChange={(e) => setField("tenant_code", e.target.value.toUpperCase())}
            disabled={isEditing} />
          <TextField size="small" label="Tenant Name" fullWidth sx={fieldSx}
            value={form.tenant_name} onChange={(e) => setField("tenant_name", e.target.value)} />
          <TextField size="small" label="Slug (blank uses the name)" fullWidth sx={fieldSx}
            value={form.tenant_slug} onChange={(e) => setField("tenant_slug", e.target.value)} />
          <TextField size="small" label="Company Code" fullWidth sx={fieldSx}
            value={form.company_code} onChange={(e) => setField("company_code", e.target.value)} />
          <TextField size="small" label="Tagline" fullWidth sx={fieldSx}
            value={form.tagline} onChange={(e) => setField("tagline", e.target.value)} />
          <TextField size="small" label="Logo URL" fullWidth sx={fieldSx}
            value={form.logo_url} onChange={(e) => setField("logo_url", e.target.value)} />
        </FormPanel>
        <DataTable
          columns={columns}
          rows={filtered}
          getKey={(row) => row.rec_id}
          actions={[
            { label: "Edit", icon: <EditIcon />, onClick: editTenant },
            { label: "Delete", icon: <DeleteIcon />, onClick: handleDelete },
          ]}
          isHeight={420}
        />
        <CommonAlertDialog dialog={dialog} onClose={closeAlert} />
      </PageBody>
    </MainLayout>
  );
}
