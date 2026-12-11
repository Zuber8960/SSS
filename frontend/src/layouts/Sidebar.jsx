import { useState, useCallback, useMemo, useEffect } from "react";
import { getTenantConfig, isLogipodTenant } from "../utils/tenantService";
import { useMenuAccess } from "../utils/accessControl";
import { Link, useLocation } from "react-router-dom";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Collapse from "@mui/material/Collapse";
import Dialog from "@mui/material/Dialog";
import HomeIcon from "@mui/icons-material/Home";
import ShieldIcon from "@mui/icons-material/Shield";
import SecurityIcon from "@mui/icons-material/Security";
import BusinessIcon from "@mui/icons-material/Business";
import ApartmentIcon from "@mui/icons-material/Apartment";
import AccountBalanceIcon from "@mui/icons-material/AccountBalance";
import GroupIcon from "@mui/icons-material/Group";
import DomainIcon from "@mui/icons-material/Domain";
import MenuBookIcon from "@mui/icons-material/MenuBook";
import CategoryIcon from "@mui/icons-material/Category";
import PublicIcon from "@mui/icons-material/Public";
import LocationOnIcon from "@mui/icons-material/LocationOn";
import HandshakeIcon from "@mui/icons-material/Handshake";
import LocalShippingIcon from "@mui/icons-material/LocalShipping";
import DirectionsCarIcon from "@mui/icons-material/DirectionsCar";
import LinkIcon from "@mui/icons-material/Link";
import AssignmentIcon from "@mui/icons-material/Assignment";
import SwapHorizIcon from "@mui/icons-material/SwapHoriz";
import DescriptionIcon from "@mui/icons-material/Description";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import FindInPageIcon from "@mui/icons-material/FindInPage";
import BarChartIcon from "@mui/icons-material/BarChart";
import AccountTreeSharp from "@mui/icons-material/TireRepair";
import AccessTime from "@mui/icons-material/ManageHistory";
import SystemUpdateAltIcon from "@mui/icons-material/SystemUpdateAlt";
import UnarchiveIcon from "@mui/icons-material/Unarchive";
import ListAltIcon from "@mui/icons-material/ListAlt";
import RequestQuoteIcon from "@mui/icons-material/RequestQuote";
import PaymentsIcon from "@mui/icons-material/Payments";
import QueryStatsIcon from "@mui/icons-material/QueryStats";
import ZoneIcon from "@mui/icons-material/Map";
import BuildIcon from "@mui/icons-material/Build";
import PostAddIcon from "@mui/icons-material/PostAdd";
import FactCheckIcon from "@mui/icons-material/FactCheck";
import ManageSearchIcon from "@mui/icons-material/ManageSearch";
import ExpandLess from "@mui/icons-material/ExpandLess";
import ExpandMore from "@mui/icons-material/ExpandMore";
import Tooltip from "@mui/material/Tooltip";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import SearchIcon from "@mui/icons-material/Search";
import Inventory2Icon from "@mui/icons-material/Inventory2";
import "./Sidebar.css";
import logoFallback from "../images/loogo.PNG";

// Pages grouped under the "Fleet" sidebar section.
const FLEET_PATHS = [
  "/masters/item-group",
  "/masters/item",
  "/masters/item-supplier",
  "/transaction/job-card-creation",
  "/transaction/job-approval",
];

export default function Sidebar({ isMobileOpen, onToggleMobile }) {
  const { pathname } = useLocation();
  const tenantConfig = getTenantConfig();
  const tenantBrand = tenantConfig?.brand || {};
  const sidebarGradient = tenantBrand.gradient || "linear-gradient(180deg, #8e2de2, #c850c0, #a4508b)";
  const logoSrc = tenantConfig?.logo_url || logoFallback;
  const tenantName = tenantConfig?.tenant_name || "SSS-ERP";
  const [openAdmin, setOpenAdmin] = useState(() => pathname.startsWith("/admin"));
  const isFleetPath = FLEET_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const [openMasters, setOpenMasters] = useState(() => pathname.startsWith("/masters") && !isFleetPath);
  const [openTransaction, setOpenTransaction] = useState(() => pathname.startsWith("/transaction") && !isFleetPath);
  const [openReports, setOpenReports] = useState(() => pathname.startsWith("/reports"));
  const [openFleet, setOpenFleet] = useState(() => isFleetPath);
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem("sidebarCollapsed") === "true"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [menuView, setMenuView] = useState(
    () => (localStorage.getItem("menuView") === "modal" ? "modal" : "stacked")
  );
  const [modalSectionKey, setModalSectionKey] = useState(null);
  const [narrow, setNarrow] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(max-width: 768px)").matches
  );

  useEffect(() => {
    const media = window.matchMedia("(max-width: 768px)");
    const apply = () => setNarrow(media.matches);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);

  const isActive = (path) => pathname === path;
  // A section is "active" when the current path belongs to one of its children.
  // This keeps the highlight exclusive, since sections such as Fleet and
  // Master Modules share route roots (/masters, /transaction).
  const isSectionActive = (section) =>
    section.children.some((child) => pathname === child.path || pathname.startsWith(`${child.path}/`));
  const textVisible = narrow || !collapsed;
  const isSearchActive = searchQuery.trim().length > 0;

  // ── Nav config ──────────────────────────────────────────────────────────────
  const navConfig = [
    {
      key: "admin",
      label: "Administration",
      icon: <ShieldIcon />,
      prefix: "/admin",
      open: openAdmin,
      onToggle: () => {
        setOpenAdmin((p) => !p);
        setOpenMasters(false);
        setOpenTransaction(false);
        setOpenReports(false);
        setOpenFleet(false);
      },
      children: [
        { path: "/admin/tenants",   label: "Tenant Master",      icon: <DomainIcon /> },
        { path: "/admin/users",     label: "User Master",        icon: <GroupIcon /> },
        { path: "/admin/roles",     label: "Role Master",        icon: <SecurityIcon /> },
        { path: "/admin/menus",     label: "Menu Master",        icon: <MenuBookIcon /> },
        { path: "/admin/role-menu", label: "Role Menu Mapping",  icon: <SwapHorizIcon /> },
        { path: "/admin/user-role", label: "User Role Mapping",  icon: <PublicIcon /> },
      ],
    },
    {
      key: "masters",
      label: "Master Modules",
      icon: <BusinessIcon />,
      prefix: "/masters",
      open: openMasters,
      onToggle: () => {
        setOpenMasters((p) => !p);
        setOpenAdmin(false);
        setOpenTransaction(false);
        setOpenReports(false);
        setOpenFleet(false);
      },
      children: [
        { path: "/masters/account", label: "Account Master", icon: <AccountBalanceIcon /> },
        { path: "/masters/bank-account", label: "Bank Account", icon: <AccountBalanceIcon /> },
        ...(isLogipodTenant() ? [] : [{ path: "/masters/company", label: "Company Master", icon: <ApartmentIcon /> }]),
        { path: "/masters/division",         label: "Division Master",   icon: <CategoryIcon /> },
        { path: "/masters/location",         label: "Location Master",   icon: <LocationOnIcon /> },
        { path: "/masters/business-partner", label: "Business Partner",  icon: <HandshakeIcon /> },
        { path: "/masters/lorry",            label: "Lorry Master",      icon: <DirectionsCarIcon /> },
        { path: "/masters/lorry-owner-vehicle", label: "Lorry Owner Vehicle", icon: <LinkIcon /> },
        { path: "/masters/zone",             label: "Make Zone",         icon: <ZoneIcon /> },
        { path: "/masters/zone-town",        label: "Zone Town Mapping", icon: <ZoneIcon /> },
        { path: "/transaction/add-town",     label: "Add Town",          icon: <LocationOnIcon /> },
      ],
    },
    {
      key: "transaction",
      label: "Transaction",
      icon: <AssignmentIcon />,
      prefix: "/transaction",
      open: openTransaction,
      onToggle: () => {
        setOpenTransaction((p) => !p);
        setOpenAdmin(false);
        setOpenMasters(false);
        setOpenReports(false);
        setOpenFleet(false);
      },
      children: [
        { path: "/transaction/docket",           label: "Docket",          icon: <DescriptionIcon /> },
        { path: "/transaction/update-ewb-docket", label: "Update EWB Docket", icon: <FactCheckIcon /> },
        { path: "/transaction/ewb-status", label: "EWB Status", icon: <ManageSearchIcon /> },
        { path: "/transaction/docket-pre-alloc", label: "Docket Pre Allocation", icon: <PostAddIcon /> },
        { path: "/transaction/trip-sheet",       label: "Trip Sheet",      icon: <AccountTreeSharp /> },
        { path: "/transaction/manifest-entry",   label: "Manifest Entry",  icon: <AccessTime /> },
        { path: "/transaction/hire-voucher",     label: "Hire Voucher",    icon: <ReceiptLongIcon /> },
        { path: "/transaction/manifest-unloading", label: "Manifest Unloading", icon: <UnarchiveIcon /> },
        { path: "/transaction/customer-bill", label: "Customer Bill", icon: <ReceiptLongIcon /> },
        { path: "/transaction/credit-note", label: "Credit Note", icon: <ReceiptLongIcon /> },
        { path: "/transaction/money-receipt", label: "Money Receipt", icon: <RequestQuoteIcon /> },
        { path: "/transaction/expense-voucher", label: "Expense Voucher", icon: <ReceiptLongIcon /> },
        { path: "/transaction/bill-adjustment", label: "Bill Adjustment", icon: <SwapHorizIcon /> },
        { path: "/transaction/delivery-update", label: "Delivery Update", icon: <SystemUpdateAltIcon /> },
        { path: "/transaction/bill-submission", label: "Bill Submission", icon: <PostAddIcon /> },
      ],
    },
    {
      key: "fleet",
      label: "Fleet",
      icon: <LocalShippingIcon />,
      prefix: "/fleet",
      open: openFleet,
      onToggle: () => {
        setOpenFleet((p) => !p);
        setOpenAdmin(false);
        setOpenMasters(false);
        setOpenTransaction(false);
        setOpenReports(false);
      },
      children: [
        { path: "/masters/item-group",          label: "Item Group Master", icon: <CategoryIcon /> },
        { path: "/masters/item",                label: "Item Master",       icon: <Inventory2Icon /> },
        { path: "/masters/item-supplier",       label: "Item Supp Master",  icon: <HandshakeIcon /> },
        { path: "/transaction/job-card-creation", label: "Job Card Creation", icon: <BuildIcon /> },
        { path: "/transaction/job-approval",      label: "Job Approval",       icon: <FactCheckIcon /> },
      ],
    },
    {
      key: "reports",
      label: "Reports",
      icon: <BarChartIcon />,
      prefix: "/reports",
      open: openReports,
      onToggle: () => {
        setOpenReports((p) => !p);
        setOpenAdmin(false);
        setOpenMasters(false);
        setOpenTransaction(false);
        setOpenFleet(false);
      },
      children: [
        { path: "/reports/docket-enquiry", label: "Docket Enquiry", icon: <FindInPageIcon /> },
        { path: "/reports/docket-report", label: "All Docket Report", icon: <ListAltIcon /> },
        { path: "/reports/manifest-report", label: "Manifest Report", icon: <UnarchiveIcon /> },
        { path: "/reports/hire-voucher-report", label: "Hire Voucher Report", icon: <ReceiptLongIcon /> },
        { path: "/reports/invoice-report", label: "Invoice Report", icon: <RequestQuoteIcon /> },
        { path: "/reports/receipt-report", label: "Receipt Report", icon: <PaymentsIcon /> },
        { path: "/reports/customer-mis", label: isLogipodTenant() ? "CUST MIS" : "Toyota MIS", icon: <QueryStatsIcon /> },
        { path: "/reports/eway-bill-extend", label: "Extend EWB Validity", icon: <SystemUpdateAltIcon /> },
      ],
    },
  ];
  // ────────────────────────────────────────────────────────────────────────────

  // ── Role-menu based access filtering ────────────────────────────────────────
  const { isAdmin, allowedPaths } = useMenuAccess();

  // NOTE: intentionally NOT memoized — each section object carries its
  // `open`/`onToggle` state which must stay fresh on every render, otherwise
  // the collapsible children stop expanding.
  const navSections =
    isAdmin || !allowedPaths
      ? navConfig
      : navConfig
          .map((section) => {
            const allowedChildren = section.children.filter((child) => allowedPaths.has(child.path));
            if (allowedChildren.length === 0) return null;
            return { ...section, children: allowedChildren };
          })
          .filter(Boolean);
  // ────────────────────────────────────────────────────────────────────────────

  // Flatten all nav items with their section info for search
  const allNavItems = useMemo(() => {
    const items = [];
    navSections.forEach((section) => {
      items.push({
        type: "section",
        key: section.key,
        label: section.label,
        prefix: section.prefix,
        path: section.prefix,
      });
      section.children.forEach((child) => {
        items.push({
          type: "child",
          key: child.path,
          label: child.label,
          path: child.path,
          sectionKey: section.key,
        });
      });
    });
    items.push({
      type: "dashboard",
      key: "/dashboard",
      label: "Dashboard",
      path: "/dashboard",
    });
    return items;
  }, [navSections]);

  // Determine which items match the search query
  const matchedPaths = useMemo(() => {
    if (!isSearchActive) return new Set();
    const q = searchQuery.toLowerCase();
    const matches = new Set();
    const items = [...allNavItems]; // defensive copy
    for (const item of items) {
      if (item.label.toLowerCase().includes(q)) {
        matches.add(item.path);
        if (item.sectionKey) {
          const section = navSections.find((s) => s.key === item.sectionKey);
          if (section) matches.add(section.prefix);
        }
      }
    }
    return matches;
  }, [searchQuery, isSearchActive, allNavItems, navSections]);

  const isVisible = useCallback((path) => {
    if (!isSearchActive) return true;
    return matchedPaths.has(path);
  }, [isSearchActive, matchedPaths]);
  const isSectionVisible = useCallback((section) => {
    if (!isSearchActive) return true;
    if (matchedPaths.has(section.prefix)) return true;
    return section.children.some((child) => matchedPaths.has(child.path));
  }, [isSearchActive, matchedPaths]);

  const handleNavClick = useCallback(() => {
    if (onToggleMobile) onToggleMobile();
    setSearchQuery("");
  }, [onToggleMobile]);

  const handleSearchChange = useCallback((e) => {
    setSearchQuery(e.target.value);
  }, []);

  const chooseMenuView = (view) => {
    setMenuView(view);
    localStorage.setItem("menuView", view);
    if (view !== "modal") setModalSectionKey(null);
  };

  useEffect(() => {
    setModalSectionKey(null);
  }, [pathname]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem("sidebarCollapsed", next);
      return next;
    });
  };

  const modalMode = menuView === "modal" && !isSearchActive;
  const modalSection = navSections.find((section) => section.key === modalSectionKey) || null;

  return (
    <>
      <aside className={`sidebar${collapsed && !narrow ? " collapsed" : ""}${isMobileOpen ? " mobileOpen" : ""}`} style={{ background: sidebarGradient }}>
        <div className="sidebarHeader">
          {!collapsed && (
            <div className="sidebarLogoBlock">
              <h2 className="sidebarLogoTitle">{tenantName}</h2>
              <img
                src={logoSrc}
                alt={tenantName}
                className="sidebarLogoLarge"
              />
            </div>
          )}

          {/* <div className="sidebarBrand">
            <h2 className="sidebarTitle">SSS-ERP</h2>
            <h5 className="sidebarSubtitle">Smart Transport ERP</h5>
          </div> */}
          {/* <Tooltip title={collapsed ? "Expand Sidebar" : "Collapse Sidebar"} placement="right"> */}
            <button
              type="button"
              className="sidebarToggle"
              onClick={toggleCollapsed}
              aria-label={collapsed ? "Expand Sidebar" : "Collapse Sidebar"}
            >
              {collapsed ? <ChevronRightIcon /> : <ChevronLeftIcon />}
            </button>
          {/* </Tooltip> */}
        </div>

        <div className="menuViewPick" role="radiogroup" aria-label="Menu view" style={{ display: textVisible ? "flex" : "none" }}>
          {[["stacked", "Stacked"], ["modal", "Modal"]].map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={menuView === value ? "is-on" : ""}
              aria-pressed={menuView === value}
              onClick={() => chooseMenuView(value)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* ── Search Bar ── */}
        <div className="sidebarSearchWrapper" style={{ display: textVisible ? "flex" : "none" }}>
          <div className="sidebarSearchInput">
            <SearchIcon className="sidebarSearchIcon" />
            <input
              type="text"
              placeholder="Search menu..."
              value={searchQuery}
              onChange={handleSearchChange}
              className="sidebarSearchField"
            />
            {searchQuery && (
              <button
                className="sidebarSearchClear"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
              >
                &times;
              </button>
            )}
          </div>
        </div>

        <List className="sidebarList">
          {/* Dashboard — top-level single item */}
          {isVisible("/dashboard") && (
            <ListItem disablePadding>
              <ListItemButton
                component={Link}
                to="/dashboard"
                onClick={handleNavClick}
                className={`sidebarItem${isActive("/dashboard") ? " sidebarItemActive" : ""}`}
              >
                <ListItemIcon className="sidebarIcon">
                  <HomeIcon />
                </ListItemIcon>
                <ListItemText
                  primary="Dashboard"
                  style={{ display: textVisible ? "block" : "none" }}
                  primaryTypographyProps={{ style: { color: "#f8fafc" } }}
                />
              </ListItemButton>
            </ListItem>
          )}

          {/* Collapsible sections */}
          {navSections.map((section) => {
            const expanded = modalMode
              ? false
              : isSearchActive
                ? isSectionVisible(section)
                : section.open;

            return (
              <div key={section.key}>
                {isSectionVisible(section) && (
                  <>
                    <ListItem disablePadding>
                      <ListItemButton
                        onClick={modalMode ? () => setModalSectionKey(section.key) : section.onToggle}
                        className={`sidebarItem sidebarCollapseButton${isSectionActive(section) ? " sidebarItemActive" : ""}${modalMode && modalSectionKey === section.key ? " sidebarItemActive" : ""}`}
                      >
                        <ListItemIcon className="sidebarIcon">
                          {section.icon}
                        </ListItemIcon>
                        <ListItemText
                          primary={section.label}
                          style={{ display: textVisible ? "block" : "none" }}
                          primaryTypographyProps={{ style: { color: "#f8fafc" } }}
                        />
                        {modalMode ? null : expanded ? <ExpandLess /> : <ExpandMore />}
                      </ListItemButton>
                    </ListItem>

                    <Collapse in={expanded} timeout="auto" unmountOnExit>
                      <List component="div" disablePadding className="nestedList">
                        {section.children.map((child) =>
                          isVisible(child.path) ? (
                            <ListItem key={child.path} disablePadding>
                              <ListItemButton
                                component={Link}
                                to={child.path}
                                onClick={handleNavClick}
                                className={`sidebarNestedItem${isActive(child.path) ? " sidebarItemActive" : ""}`}
                              >
                                <ListItemIcon className="sidebarIcon">
                                  {child.icon}
                                </ListItemIcon>
                                <ListItemText
                                  secondary={child.label}
                                  style={{ display: textVisible ? "block" : "none" }}
                                  secondaryTypographyProps={{ style: { color: "#cbd5e1" } }}
                                />
                              </ListItemButton>
                            </ListItem>
                          ) : null
                        )}
                      </List>
                    </Collapse>
                  </>
                )}
              </div>
            );
          })}
        </List>
      </aside>

      <div
        className={`sidebarOverlay${isMobileOpen ? " open" : ""}`}
        onClick={handleNavClick}
      />

      <Dialog open={Boolean(modalSection)} onClose={() => setModalSectionKey(null)} fullWidth maxWidth="sm">
        {modalSection && (
          <div className="menuModal">
            <div className="menuModal__head">
              <span className="menuModal__mark">{modalSection.icon}</span>
              <div>
                <h2>{modalSection.label}</h2>
                <p>Choose a page</p>
              </div>
              <button type="button" className="menuModal__close" onClick={() => setModalSectionKey(null)} aria-label="Close menu">
                &times;
              </button>
            </div>
            <div className="menuModal__grid">
              {modalSection.children.filter((child) => isVisible(child.path)).map((child) => (
                <Link
                  key={child.path}
                  to={child.path}
                  className={`menuModal__item${isActive(child.path) ? " is-on" : ""}`}
                  onClick={() => { setModalSectionKey(null); handleNavClick(); }}
                >
                  <span className="menuModal__itemIcon">{child.icon}</span>
                  <span>{child.label}</span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}