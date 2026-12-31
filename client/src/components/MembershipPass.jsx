import { ArrowUpRight, Crown, Medal } from "lucide-react";
import { Link } from "react-router-dom";
import { passNames } from "../../../shared/membership.js";
import { useLanguage } from "../i18n/LanguageContext";

export function PassIcon({ tier, ...props }) {
  const Icon = tier === "royal" ? Crown : Medal;
  return <Icon aria-hidden="true" {...props} />;
}

export function MembershipPass({ tier, user, compact }) {
  const { t } = useLanguage();
  if (compact)
    return (
      <div className="container pass-welcome">
        <Link className={`member-pass ${tier}`} to="/account">
          <PassIcon tier={tier} size={20} />
          <strong>{t(passNames[tier])}</strong>
          <span>
            {t("Welcome back, {name}", { name: user.name.split(" ")[0] })}
          </span>
          <ArrowUpRight size={18} aria-hidden="true" />
        </Link>
      </div>
    );
  return (
    <div className="container pass-wallet">
      <section
        className={`member-pass ${tier}`}
        aria-label={t("Membership pass")}
      >
        <PassIcon tier={tier} size={30} />
        <div>
          <small>TheHometownKart</small>
          <h2>{t(passNames[tier])}</h2>
        </div>
        <div className="pass-holder">
          <strong>{user.name}</strong>
          <small>{t("Active member")}</small>
        </div>
      </section>
    </div>
  );
}
