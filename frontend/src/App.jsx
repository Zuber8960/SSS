import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { lazy, Suspense, Component } from "react";
import { isLogipodTenant } from "./utils/tenantService";
import { isAuthenticated } from "./utils/authService";
import { useMenuAccess } from "./utils/accessControl";

// These load immediately — needed before auth check
import MasterPortal from "./pages/MasterPortal";
import TenantLoginPage from "./pages/TenantLoginPage";

// All other pages load only when navigated to
const DashboardPage           = lazy(() => import("./pages/DashboardPage"));
const UserPage                = lazy(() => import("./pages/admin/UserPage"));
const TenantPage              = lazy(() => import("./pages/admin/TenantPage"));
const RolePage                = lazy(() => import("./pages/admin/RolePage"));
const MenuPage                = lazy(() => import("./pages/admin/MenuPage"));
const UserRolePage            = lazy(() => import("./pages/admin/UserRolePage"));
const RoleMenuPage            = lazy(() => import("./pages/admin/RoleMenuPage"));
const CompanyPage             = lazy(() => import("./pages/masters/CompanyPage"));
const AccountMasterPage       = lazy(() => import("./pages/masters/AccountMasterPage"));
const BankAccountPage         = lazy(() => import("./pages/masters/BankAccountPage"));
const DivisionPage            = lazy(() => import("./pages/masters/DivisionPage"));
const LocationPage            = lazy(() => import("./pages/masters/LocationPage"));
const BusinessPartnerPage     = lazy(() => import("./pages/masters/BusinessPartnerPage"));
const LorryPage               = lazy(() => import("./pages/masters/LorryPage"));
const LorryOwnerVehiclePage   = lazy(() => import("./pages/masters/LorryOwnerVehiclePage"));
const ZonePage                = lazy(() => import("./pages/masters/ZonePage"));
const ZoneTownPage            = lazy(() => import("./pages/masters/ZoneTownPage"));
const ItemGroupPage           = lazy(() => import("./pages/fleet/itemGroupPage"));
const ItemPage                = lazy(() => import("./pages/fleet/itempage"));
const ItemSuppPage            = lazy(() => import("./pages/fleet/ItemSuppPage"));
const BillSubmissionPage      = lazy(() => import("./pages/transaction/BillSubmission"));
const JobCardCreationPage     = lazy(() => import("./pages/fleet/JobCardCreation"));
const JobApprovalPage         = lazy(() => import("./pages/fleet/JobApproval"));
const AddTown                 = lazy(() => import("./pages/transaction/AddTown"));
const Docket                  = lazy(() => import("./pages/transaction/Docket"));
const UpdateEwbDocket         = lazy(() => import("./pages/transaction/UpdateEwbDocket"));
const EwbStatus               = lazy(() => import("./pages/transaction/EwbStatus"));
const TripSheet               = lazy(() => import("./pages/transaction/TripSheet"));
const ManifestEntry           = lazy(() => import("./pages/transaction/ManifestEntry"));
const HireVoucherPage         = lazy(() => import("./pages/transaction/Hire_voucher"));
const ManifestUnloading       = lazy(() => import("./pages/transaction/manifestUnloading"));
const DocketEnquiry           = lazy(() => import("./pages/transaction/DocketEnquiry"));
const DocketPreAlloc          = lazy(() => import("./pages/transaction/DocketPreAlloc"));
const DeliveryUpdate          = lazy(() => import("./pages/reports/DeliveryUpdate"));
const DocketReport            = lazy(() => import("./pages/reports/DocketReport"));
const InvoiceReport           = lazy(() => import("./pages/reports/InvoiceReport"));
const ReceiptReport           = lazy(() => import("./pages/reports/ReceiptReport"));
const ManifestReport          = lazy(() => import("./pages/reports/ManifestReport"));
const HireVoucherReport       = lazy(() => import("./pages/reports/HireVoucherReport"));
const CustomerMIS             = lazy(() => import("./pages/reports/CustomerMIS"));
const EwayBillExtend          = lazy(() => import("./pages/reports/EwayBillExtend"));
const CustomerBill            = lazy(() => import("./pages/transaction/CustomerBill"));
const MoneyReceipt            = lazy(() => import("./pages/transaction/MoneyReceipt"));
const BillAdjustment          = lazy(() => import("./pages/transaction/BillAdjustment"));
const CreditNote              = lazy(() => import("./pages/transaction/CreditNote"));
const ExpenseVoucher          = lazy(() => import("./pages/transaction/ExpenseVoucher"));
const DistanceCalculator      = lazy(() => import("./pages/dev/DistanceCalculator"));
const PincodeSearchPage       = lazy(() => import("./pages/dev/PincodeSearchPage"));
const DocketEnquiryPage       = lazy(() => import("./pages/dev/DocketEnquiryPage"));
const TermsAndConditions      = lazy(() => import("./pages/TermsAndConditions"));
const DocketScanView          = lazy(() => import("./pages/DocketScanView"));
const MyPage                  = lazy(() => import("./pages/MyPage"));

class ErrorBoundary extends Component {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  render() {
    if (this.state.hasError)
      return (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh", color: "#b91c1c", fontSize: 14 }}>
          Failed to load page — please refresh.
        </div>
      );
    return this.props.children;
  }
}

const PageLoader = () => (
  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh", color: "#64748b", fontSize: 14 }}>
    Loading...
  </div>
);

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
      <ErrorBoundary>
        <Suspense fallback={<PageLoader />}>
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
        </Suspense>
      </ErrorBoundary>
    </BrowserRouter>
  );
}

export default App;
