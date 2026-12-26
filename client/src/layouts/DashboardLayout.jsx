import { NotificationLink } from "../components/NotificationLink";
import { T } from "../i18n/LanguageContext";
import { useLanguage } from "../i18n/LanguageContext";
import { NavLink, Outlet, Link } from "react-router-dom";
import { useState } from "react";
import {
  KeyRound,
  LayoutDashboard,
  Package,
  ListTree,
  ClipboardList,
  Settings,
  Store,
  Users,
  Receipt,
  ShieldCheck,
  Bell,
  MessageSquare,
  CalendarDays,
  Scissors,
  Menu,
  X,
} from "lucide-react";
import { useData, QueryState, Status } from "../components/MarketUI";
import { ImageUpload } from "../components/ImageUpload";
import { useAuth } from "../context/AuthContext";
import { useBarberQueue } from "../hooks/useBarberQueue";
import { AlertOnArrival } from "../components/NotificationSound";
const countLabels = {
  shops: "{count} pending approvals",
  orders: "{count} pending orders",
  requests: "{count} unresolved product requests",
  bookings: "{count} home visit requests",
};
export function DashboardLayout({ admin = false }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const shop = useData("my-shop", "/shops/mine", {
    enabled: !admin,
    refetchInterval: 30000,
  });
  const shopId = shop.data?.shop?._id;
  const countsEnabled =
    !admin &&
    !!shopId &&
    shop.data.shop.approvalStatus === "APPROVED" &&
    shop.data.shop.active;
  const retail =
    !shop.data?.shop?.businessType || shop.data.shop.businessType === "RETAIL";
  const pendingOrders = useData(
    ["sidebar-pending-orders", shopId],
    `/shops/${shopId}/orders?status=PENDING&limit=1`,
    { enabled: countsEnabled && retail, refetchInterval: 15000 },
  );
  const productRequests = useData(
    ["sidebar-product-requests", shopId],
    `/shops/${shopId}/requests?resolved=false&limit=1`,
    {
      enabled: countsEnabled && retail,
      refetchInterval: 15000,
      refetchIntervalInBackground: true,
    },
  );
  const approvals = useData("pending-approvals", "/admin/pending-approvals", {
    enabled: admin,
    refetchInterval: 15000,
  });
  const barberQueue = useBarberQueue(
    countsEnabled && shop.data.shop.businessType === "BARBER" ? shopId : null,
    15000,
  );
  const counts = admin
    ? { shops: approvals.data?.total || 0 }
    : countsEnabled
      ? {
          orders: pendingOrders.data?.total || 0,
          requests: productRequests.data?.total || 0,
          bookings:
            barberQueue.data?.items.filter(
              (ticket) => ticket.status === "REQUESTED",
            ).length || 0,
        }
      : {};
  const menuCount = Object.values(counts).reduce(
    (total, count) => total + count,
    0,
  );
  const links = admin
    ? [
        ["", "Overview", LayoutDashboard],
        ["shops", "Stores & approvals", Store],
        ["orders", "All orders", ClipboardList],
        ["products", "All products", Package],
        ["users", "Users", Users],
        ["catalog", "Shared image catalog", Package],
        ["subscriptions", "Subscriptions", Receipt],
        ["audit", "Audit trail", ShieldCheck],
        ["security", "Security activity", ShieldCheck],
        ["settings", "Platform settings", Settings],
      ]
    : !retail
      ? [
          ["", "Overview", LayoutDashboard],
          [
            "bookings",
            shop.data?.shop?.businessType === "BARBER"
              ? "Live barber queue"
              : "Manage classes",
            shop.data?.shop?.businessType === "BARBER"
              ? Scissors
              : CalendarDays,
          ],
          ["settings", "Store settings", Settings],
        ]
      : [
          ["", "Overview", LayoutDashboard],
          ["orders", "Incoming orders", ClipboardList],
          ["past-orders", "Past orders", Receipt],
          ["products", "Products", Package],
          ["categories", "Categories", ListTree],
          ["requests", "Product requests", MessageSquare],
          ["settings", "Store settings", Settings],
        ];
  const prefix = admin ? "/admin" : "/shopkeeper";
  return (
    <div className="dashboard">
      {countsEnabled && retail && (
        <AlertOnArrival data={productRequests.data} source="product-requests" />
      )}
      <aside className="dashboard-sidebar">
        <div>
          <button
            type="button"
            className="dashboard-menu"
            aria-expanded={menuOpen}
            aria-controls="dashboard-navigation"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <X size={18} /> : <Menu size={18} />}
            {t(menuOpen ? "Close" : "Menu")}
            {!menuOpen && menuCount > 0 && (
              <span className="sidebar-count" aria-hidden="true">
                {menuCount}
              </span>
            )}
          </button>
          <small>
            <Store size={16} />
            {t(admin ? "PLATFORM WORKSPACE" : "Shopkeeper")}
          </small>
          <h2>
            {admin
              ? "TheHometownKart Admin"
              : shop.data?.shop?.name || t("My store")}
          </h2>
          <span>{user.name}</span>
        </div>
        <nav
          id="dashboard-navigation"
          className={menuOpen ? "expanded" : ""}
          aria-label={t("Dashboard navigation")}
          onClick={() => setMenuOpen(false)}
        >
          {links.map(([path, title, Icon]) => (
            <NavLink
              end={path === ""}
              key={path}
              to={`${prefix}${path ? `/${path}` : ""}`}
            >
              <Icon size={18} />
              {t(title)}
              {counts[path] > 0 && (
                <span
                  className="sidebar-count"
                  aria-label={t(countLabels[path], { count: counts[path] })}
                >
                  {counts[path]}
                </span>
              )}
            </NavLink>
          ))}
          <Link to="/account/password">
            <KeyRound size={18} />
            <T>{"Change password"}</T>
          </Link>
          <NotificationLink>
            <Bell size={18} />
            <T>{"Notifications"}</T>
          </NotificationLink>
          <Link to="/shops">
            <Store size={18} />
            <T>{"Customer website"}</T>
          </Link>
        </nav>
      </aside>
      <div className="dashboard-content">
        {admin ? (
          <Outlet />
        ) : (
          <QueryState query={shop}>
            {shop.data?.shop &&
              (shop.data.shop.approvalStatus === "APPROVED" &&
              shop.data.shop.active ? (
                <Outlet context={{ shop: shop.data.shop }} />
              ) : (
                <div className="panel application-status">
                  <span className="eyebrow">
                    <T>{"Application status"}</T>
                  </span>
                  <h1>
                    <T>{"Your store’s next chapter."}</T>
                  </h1>
                  <Status value={shop.data.shop.approvalStatus} />
                  <p>
                    <T>
                      {
                        "Your storefront appears publicly only after our team verifies and approves your application."
                      }
                    </T>
                  </p>
                  {shop.data.shop.rejectionReason && (
                    <p className="notice">{shop.data.shop.rejectionReason}</p>
                  )}
                  <h2>{shop.data.shop.name}</h2>
                  <p>
                    {shop.data.shop.address}, {shop.data.shop.city} –{" "}
                    {shop.data.shop.pinCode}
                  </p>
                  <ImageUpload
                    type="shop"
                    id={shop.data.shop._id}
                    image={shop.data.shop.image}
                  />
                  <Link className="text-link" to="/support">
                    <T>{"Contact support"}</T>
                  </Link>
                </div>
              ))}
          </QueryState>
        )}
      </div>
    </div>
  );
}
