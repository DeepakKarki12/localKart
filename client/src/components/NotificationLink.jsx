import { lazy, Suspense, useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "react-router-dom";
import { X } from "lucide-react";
import { Dialog } from "./Dialog";
import { useLanguage } from "../i18n/LanguageContext";
import { Loading } from "./UI";
const Inbox = lazy(() =>
  import("../pages/customer/Orders").then((module) => ({
    default: module.Notifications,
  })),
);

export function NotificationLink({ children, ...props }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location]);
  const close = () => setOpen(false);
  return (
    <>
      <Link
        {...props}
        to="/notifications"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(event) => {
          event.preventDefault();
          setOpen(true);
        }}
      >
        {children}
      </Link>
      {open &&
        createPortal(
          <Dialog label={t("Notifications")} onClose={close} dropdown>
            <button
              className="inbox-close"
              aria-label={t("Close")}
              onClick={close}
            >
              <X size={20} />
            </button>
            <Suspense fallback={<Loading />}>
              <Inbox dropdown />
            </Suspense>
          </Dialog>,
          document.body,
        )}
    </>
  );
}
