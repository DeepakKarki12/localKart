import { NotificationLink } from "../components/NotificationLink";
import { Suspense, useEffect, useLayoutEffect } from "react";
import { Loading } from "../components/UI";
import {
  ProductSearch,
  homeServicePath,
  useHomeService,
} from "../pages/customer/Home";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import {
  ShoppingBasket,
  Bell,
  Store,
  Search,
  UserRound,
  House,
  Scissors,
  GraduationCap,
  ClipboardList,
  CalendarDays,
  LayoutDashboard,
  ArrowUpRight,
} from "lucide-react";
import { useLanguage } from "../i18n/LanguageContext";
import { useAuth } from "../context/AuthContext";
import { useCommerce } from "../context/CommerceContext";
import { LocationPicker } from "../components/LocationPicker";
import { useLiveOrders } from "../hooks/useLiveOrders";
import { SignInPrompt } from "../components/SignInPrompt";
import { useData } from "../components/MarketUI";
import { SnowControl, WinterTheme } from "../components/Snowfall";
import { MembershipPass, PassIcon } from "../components/MembershipPass";
import { LanguageSelector } from "../components/LanguageSelector";
import { NotificationSounds } from "../components/NotificationSound";

const services = [
  ["/shops", "Stores", Store],
  ["/classes", "Classes", GraduationCap],
  ["/barbers", "Barber appointments", Scissors],
];
const customerPages = new Set([
  "",
  "shops",
  "shop",
  "classes",
  "barbers",
  "search",
  "cart",
  "checkout",
  "orders",
  "bookings",
  "account",
  "notifications",
]);

function CustomerNavigation({ signedIn }) {
  const { t } = useLanguage();
  const { pathname } = useLocation();
  const service = useHomeService();
  const activeService =
    pathname === "/"
      ? service
      : pathname.startsWith("/shop/") || pathname === "/search"
        ? "/shops"
        : pathname;
  return (
    <nav className="service-nav" aria-label={t("Explore TheHometownKart")}>
      <div className="container browse-nav">
        {pathname === "/" && <ProductSearch />}
        <div className="service-links">
          {services.map(([to, label, Icon]) => (
            <Link
              key={to}
              to={pathname === "/" ? homeServicePath(to) : to}
              className={activeService === to ? "active" : undefined}
              aria-current={activeService === to ? "page" : undefined}
            >
              <Icon size={19} />
              {t(label)}
            </Link>
          ))}
          {signedIn && (
            <>
              <NavLink to="/orders">
                <ClipboardList size={18} />
                {t("My orders")}
              </NavLink>
              <NavLink to="/bookings">
                <CalendarDays size={18} />
                {t("My bookings")}
              </NavLink>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}

function Brand() {
  return (
    <Link className="brand" to="/" aria-label="TheHometownKart">
      <img
        className="brand-icon"
        src="/icon.svg"
        alt=""
        width="44"
        height="44"
      />
      <span>
        TheHometown<strong>Kart</strong>
      </span>
    </Link>
  );
}

export function Layout() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { cart } = useCommerce();
  const settings = useData("public-settings", "/settings", {
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });
  const theme = settings.data?.theme ?? "winter";
  const passesEnabled =
    settings.data?.membershipPassesEnabled === true &&
    user?.role === "customer";
  const membership = useData(["membership", user?.id], "/auth/me", {
    enabled: passesEnabled,
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });
  const member = membership.data?.user ?? user;
  const tier =
    passesEnabled && member?.id === user?.id && member.membershipActive
      ? member.membershipTier
      : null;
  const snowfall = settings.data
    ? (settings.data.snowfallIntensity ?? "moderate")
    : "off";
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content =
      theme === "winter" ? "#0c2026" : "#e7f7ed";
  }, [theme]);
  const dashboard =
    user?.role === "admin"
      ? "/admin"
      : user?.role === "shopkeeper"
        ? "/shopkeeper"
        : null;
  const authPage = ["/login", "/register", "/verify-email"].includes(pathname);
  const shopping =
    !dashboard && customerPages.has(pathname.split("/")[1].toLowerCase());
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  const unread = useData(
    ["unread-notifications", user?.id],
    "/notifications?read=false&limit=1",
    {
      enabled: !!user,
      refetchInterval: 15000,
      refetchIntervalInBackground: true,
    },
  );
  const unreadCount = unread.data?.total || 0;
  useLiveOrders();
  return (
    <WinterTheme active={theme === "winter"} intensity={snowfall} tier={tier}>
      <NotificationSounds unread={unread.data}>
        <header className="site-header">
          <div className="container nav">
            <Brand />
            {shopping && (
              <div className="header-location">
                <LocationPicker key={pathname} />
              </div>
            )}
            {!user && !authPage && pathname !== "/apply" && (
              <Link to="/apply" className="owner-link">
                <Store size={17} />
                {t("For shopkeepers")}
              </Link>
            )}
            <nav aria-label={t("Main navigation")}>
              {dashboard && !pathname.startsWith(dashboard) && (
                <Link
                  className="workspace-link"
                  to={dashboard}
                  aria-label={t("Dashboard")}
                >
                  <LayoutDashboard size={18} />
                  <span>{t("Dashboard")}</span>
                </Link>
              )}
              {theme === "winter" && snowfall !== "off" && <SnowControl />}
              <LanguageSelector />
              {user && (
                <NotificationLink
                  className="cart-nav"
                  aria-label={
                    unreadCount
                      ? t("Notifications, {count} unread", {
                          count: unreadCount,
                        })
                      : t("Notifications")
                  }
                >
                  <Bell size={19} />
                  {unreadCount > 0 && <span>{unreadCount}</span>}
                </NotificationLink>
              )}
              {!authPage && (
                <Link
                  className="nav-account"
                  to={user ? "/account" : "/login"}
                  aria-label={t(user ? "My account" : "Sign in")}
                >
                  {tier ? (
                    <PassIcon tier={tier} size={18} />
                  ) : (
                    <UserRound size={18} />
                  )}
                  <span>{t(user ? "My account" : "Sign in")}</span>
                </Link>
              )}
              {shopping && (
                <Link
                  to="/cart"
                  className="button basket-link"
                  aria-label={t("Basket with {count} products", {
                    count: cart.items.length,
                  })}
                >
                  <ShoppingBasket size={19} />
                  {t("Basket")}
                  {cart.items.length > 0 && <span>{cart.items.length}</span>}
                </Link>
              )}
            </nav>
          </div>
          {(shopping || pathname === "/") && (
            <CustomerNavigation signedIn={user?.role === "customer"} />
          )}
        </header>
        <main>
          {tier && (pathname === "/" || pathname === "/account") && (
            <MembershipPass
              tier={tier}
              user={user}
              compact={pathname === "/"}
            />
          )}
            {pathname === "/" && user && !user.emailVerified && (
              <p className="container"><Link className="text-link" to="/verify-email?next=%2F">{t("Verify your email")}</Link></p>
            )}
            <Suspense fallback={<Loading />}>
            <Outlet />
          </Suspense>
        </main>
        <SignInPrompt />
        <footer className="container footer">
          <Brand />
          <div className="footer-links">
            {["About", "Support", "Privacy", "Terms"].map((name) => (
              <Link key={name} to={"/" + name.toLowerCase()}>
                {t(name)}
              </Link>
            ))}
          </div>
          {!dashboard && pathname !== "/apply" && !authPage && (
            <Link className="footer-owner" to="/apply">
              {t("Bring your shop online")} <ArrowUpRight size={15} />
            </Link>
          )}
        </footer>
        {shopping && (
          <nav className="mobile-nav" aria-label={t("Shopping navigation")}>
            <NavLink to="/">
              <House size={20} />
              {t("Home")}
            </NavLink>
            <NavLink to="/search">
              <Search size={20} />
              {t("Search")}
            </NavLink>
            <NavLink to="/cart">
              <ShoppingBasket size={20} />
              {t("Basket")}
              {cart.items.length > 0 && <strong>{cart.items.length}</strong>}
            </NavLink>
            {user ? (
              <>
                <NavLink to="/orders">
                  <ClipboardList size={20} />
                  {t("Orders")}
                </NavLink>
                <NavLink to="/bookings">
                  <CalendarDays size={20} />
                  {t("Bookings")}
                </NavLink>
              </>
            ) : (
              <NavLink to="/login">
                <UserRound size={20} />
                {t("Sign in")}
              </NavLink>
            )}
          </nav>
        )}
      </NotificationSounds>
    </WinterTheme>
  );
}
