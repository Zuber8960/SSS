import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { isLogipodTenant } from "./utils/tenantService";
import MasterPortal from "./pages/MasterPortal";
import TenantLoginPage from "./pages/TenantLoginPage";
import DashboardPage from "./pages/DashboardPage";
import UserPage from "./pages/admin/UserPage";
import TenantPage from "./pages/admin/TenantPage";
import RolePage from "./pages/admin/RolePage";
import MenuPage from "./pages/admin/MenuPage";
import UserRolePage from "./pages/admin/UserRolePage";
import RoleMenuPage from "./pages/admin/RoleMenuPage";
import CompanyPage from "./pages/masters/CompanyPage";
import AccountMasterPage from "./pages/masters/AccountMasterPage";
import BankAccountPage from "./pages/masters/BankAccountPage";
import DivisionPage from "./pages/masters/DivisionPage";
import LocationPage from "./pages/masters/LocationPage";
import BusinessPartnerPage from "./pages/masters/BusinessPartnerPage";
import LorryPage from "./pages/masters/LorryPage";
import LorryOwnerVehiclePage from "./pages/masters/LorryOwnerVehiclePage";
import ZonePage from "./pages/masters/ZonePage";
import ZoneTownPage from "./pages/masters/ZoneTownPage";
import ItemGroupPage from "./pages/fleet/itemGroupPage";
import ItemPage from "./pages/fleet/itempage";
import ItemSuppPage from "./pages/fleet/ItemSuppPage";
import BillSubmissionPage from "./pages/transaction/BillSubmission";
import JobCardCreationPage from "./pages/fleet/JobCardCreation";
import JobApprovalPage from "./pages/fleet/JobApproval";
import AddTown from "./pages/transaction/AddTown";
import Docket from "./pages/transaction/Docket";
import UpdateEwbDocket from "./pages/transaction/UpdateEwbDocket";
import EwbStatus from "./pages/transaction/EwbStatus";
import TripSheet from "./pages/transaction/TripSheet";
import ManifestEntry from "./pages/transaction/ManifestEntry";
import HireVoucherPage from "./pages/transaction/Hire_voucher";
import ManifestUnloading from "./pages/transaction/manifestUnloading";
import DocketEnquiry from "./pages/transaction/DocketEnquiry";
import DocketPreAlloc from "./pages/transaction/DocketPreAlloc";
import DeliveryUpdate from "./pages/reports/DeliveryUpdate";
import DocketReport from "./pages/reports/DocketReport";
import InvoiceReport from "./pages/reports/InvoiceReport";
import ReceiptReport from "./pages/reports/ReceiptReport";
import ManifestReport from "./pages/reports/ManifestReport";
import HireVoucherReport from "./pages/reports/HireVoucherReport";
import CustomerMIS from "./pages/reports/CustomerMIS";
import EwayBillExtend from "./pages/reports/EwayBillExtend";
import CustomerBill from "./pages/transaction/CustomerBill";
import MoneyReceipt from "./pages/transaction/MoneyReceipt";
import BillAdjustment from "./pages/transaction/BillAdjustment";
import CreditNote from "./pages/transaction/CreditNote";
import ExpenseVoucher from "./pages/transaction/ExpenseVoucher";
import { isAuthenticated } from "./utils/authService";
import { useMenuAccess } from "./utils/accessControl";
import DistanceCalculator from "./pages/dev/DistanceCalculator";
import PincodeSearchPage from "./pages/dev/PincodeSearchPage";
import DocketEnquiryPage from "./pages/dev/DocketEnquiryPage";
import TermsAndConditions from "./pages/TermsAndConditions";
import DocketScanView from "./pages/DocketScanView";
import MyPage from "./pages/MyPage";

const appRoutes = [
  { path: "/",                   element: <MasterPortal />,    protected: false },
  { path: "/:tenantSlug/login",  element: <TenantLoginPage />, protected: false },
  { path: "/login",              element: <Navigate to="/" replace />, protected: false },
{ path: "/dashboard", element: <DashboardPage />, protected: true },
  { path: "/admin/users", element: <UserPage />, protected: true },
  { path: "/admin/tenants", element: <TenantPage />, protected: true },
  { path: "/admin/roles", element: <RolePage />, protected: true },
  { path: "/admin/menus", element: <MenuPage />, protected: true },
  { path: "/admin/user-role", element: <UserRolePage />, protected: true },
  { path: "/admin/role-menu", element: <RoleMenuPage />, protected: true },
  { path: "/masters/company", element: <CompanyPage />, protected: true },
  { path: "/masters/account", element: <AccountMasterPage />, protected: true },
  { path: "/masters/bank-account", element: <BankAccountPage />, protected: true },
  { path: "/masters/division", element: <DivisionPage />, protected: true },
  { path: "/masters/location", element: <LocationPage />, protected: true },
  { path: "/masters/business-partner", element: <BusinessPartnerPage />, protected: true },
  { path: "/masters/lorry", element: <LorryPage />, protected: true },
  { path: "/masters/lorry-owner-vehicle", element: <LorryOwnerVehiclePage />, protected: true },
  { path: "/masters/zone", element: <ZonePage />, protected: true },
  { path: "/masters/zone-town", element: <ZoneTownPage />, protected: true },
  { path: "/masters/item-group", element: <ItemGroupPage />, protected: true },
  { path: "/masters/item", element: <ItemPage />, protected: true },
  { path: "/masters/item-supplier", element: <ItemSuppPage />, protected: true },
  { path: "/transaction/add-town", element: <AddTown />, protected: true },
  { path: "/transaction/docket", element: <Docket />, protected: true },
  { path: "/transaction/update-ewb-docket", element: <UpdateEwbDocket />, protected: true },
  { path: "/transaction/ewb-status", element: <EwbStatus />, protected: true },
  { path: "/transaction/docket-pre-alloc", element: <DocketPreAlloc />, protected: true },
  { path: "/transaction/trip-sheet", element: <TripSheet />, protected: true },
  { path: "/transaction/manifest-entry", element: <ManifestEntry />, protected: true },
  { path: "/transaction/hire-voucher", element: <HireVoucherPage />, protected: true },
  { path: "/transaction/manifest-unloading", element: <ManifestUnloading />, protected: true },
  { path: "/reports/docket-enquiry", element: <DocketEnquiry />, protected: true },
  { path: "/transaction/customer-bill", element: <CustomerBill />, protected: true },
  { path: "/transaction/money-receipt", element: <MoneyReceipt />, protected: true },
  { path: "/transaction/bill-adjustment", element: <BillAdjustment />, protected: true },
  { path: "/transaction/credit-note", element: <CreditNote />, protected: true },
  { path: "/transaction/expense-voucher", element: <ExpenseVoucher />, protected: true },
  { path: "/transaction/bill-submission", element: <BillSubmissionPage />, protected: true },
  { path: "/transaction/job-card-creation", element: <JobCardCreationPage />, protected: true },
  { path: "/transaction/job-approval", element: <JobApprovalPage />, protected: true },
  { path: "/transaction/delivery-update", element: <DeliveryUpdate />, protected: true },
  { path: "/reports/docket-report", element: <DocketReport />, protected: true },
  { path: "/reports/invoice-report", element: <InvoiceReport />, protected: true },
  { path: "/reports/receipt-report", element: <ReceiptReport />, protected: true },
  { path: "/reports/manifest-report", element: <ManifestReport />, protected: true },
  { path: "/reports/hire-voucher-report", element: <HireVoucherReport />, protected: true },
  { path: "/reports/customer-mis", element: <CustomerMIS />, protected: true },
  { path: "/reports/eway-bill-extend", element: <EwayBillExtend />, protected: true },
  { path: "/dev/distance-calculator", element: <DistanceCalculator />,  protected: false },
  { path: "/dev/pincode-search",      element: <PincodeSearchPage />,   protected: false },
  { path: "/dev/docket-enquiry",      element: <DocketEnquiryPage />,   protected: false },
  { path: "/common/terms-conditions", element: <TermsAndConditions />,  protected: false },
  { path: "/docket-scan/:docketNo",   element: <DocketScanView />,      protected: false },
  { path: "/mypage",                  element: <MyPage />,             protected: false },
];

const AccessDenied = () => (
  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "60vh", gap: 12 }}>
    <h2 style={{ margin: 0, color: "#b91c1c" }}>Access Denied</h2>
    <p style={{ margin: 0, color: "#64748b", fontSize: 14 }}>
      You do not have permission to view this page. Please contact your administrator.
    </p>
  </div>
);

// Dashboard is the landing page — always accessible after login.
const ALWAYS_ALLOWED = ["/dashboard"];

function ProtectedRoute({ children, path }) {
  const { isAdmin, allowedPaths, loading } = useMenuAccess();
  if (!isAuthenticated()) return <Navigate to="/" replace />;
  if (path === "/masters/company" && isLogipodTenant()) return <Navigate to="/dashboard" replace />;
  if (loading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh", color: "#64748b", fontSize: 14 }}>
        Loading...
      </div>
    );
  }
  // Admins pass everything; other users need view access from role_menu.
  // if (!isAdmin && allowedPaths && !allowedPaths.has(path) && !ALWAYS_ALLOWED.includes(path)) {
  //   return <AccessDenied />;
  // }
  return children;
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {appRoutes.map((route) => (
          <Route
            key={route.path}
            path={route.path}
            element={
              route.protected ? (
                <ProtectedRoute path={route.path}>{route.element}</ProtectedRoute>
              ) : (
                route.element
              )
            }
          />
        ))}
      </Routes>
    </BrowserRouter>
  );
}

export default App;
