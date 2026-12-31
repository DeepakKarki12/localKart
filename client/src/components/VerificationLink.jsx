import { Link, useLocation } from "react-router-dom";
import { useLanguage } from "../i18n/LanguageContext";
import { verificationReturnTo } from "../../../shared/verification.js";

export function VerificationLink({ guest = false }) {
  const { pathname, search } = useLocation();
  const { t } = useLanguage();
  const next = verificationReturnTo(
    pathname + search,
    verificationReturnTo(pathname),
  );
  return (
    <Link
      className="button secondary"
      to={
        (guest ? "/login" : "/verify-email") +
        "?next=" +
        encodeURIComponent(next)
      }
    >
      {t(guest ? "Sign in to book" : "Verify your email")}
    </Link>
  );
}
