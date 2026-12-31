import { useLanguage } from "../../i18n/LanguageContext";
import { T } from "../../i18n/LanguageContext";
import { useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowRight, ArrowUpRight, Eye, EyeOff, Store } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { Button, Field, Loading, Notice } from "../../components/UI";
import { MarketScene } from "../../components/Snowfall";
import { errorMessage } from "../../services/api";
import { verificationReturnTo } from "../../../../shared/verification.js";
const loginSchema = z.object({
  email: z.email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});
const registerSchema = loginSchema.extend({
  name: z.string().trim().min(2, "Enter at least two characters.").max(100),
  phone: z
    .string()
    .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number."),
  password: z.string().regex(/^\d{4}$/, "Use exactly 4 digits."),
});
export function AuthPage({ register = false, confirming = false }) {
  const { t, language } = useLanguage();
  const { user, loading, authenticate } = useAuth();
  const [params] = useSearchParams();
  const owner = params.get("shopkeeper") === "1";
  const next = verificationReturnTo(
    params.get("next"),
    owner ? "/apply" : register ? "/account" : "/",
  );
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [emailFocused, setEmailFocused] = useState(false);
  const {
    register: bind,
    handleSubmit,
    setError: setFieldError,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(register ? registerSchema : loginSchema),
  });
  const email = watch("email") || "";
  const parts = email.split("@");
  const suggestGmail =
    emailFocused &&
    parts.length === 2 &&
    parts[0].length > 0 &&
    !/\s/.test(email) &&
    "gmail.com".startsWith(parts[1].toLowerCase()) &&
    parts[1].toLowerCase() !== "gmail.com";
  const suggestedEmail = `${parts[0]}@gmail.com`;
  const emailBinding = bind("email");
  const acceptEmail = () => {
    setValue("email", suggestedEmail, {
      shouldValidate: true,
      shouldDirty: true,
    });
    setEmailFocused(false);
  };
  if (loading) return <Loading />;
  if (user) {
    return (
      <Navigate
        to={
          register && !user.emailVerified
            ? "/verify-email?next=" + encodeURIComponent(next)
            : next
        }
        replace
      />
    );
  }
  async function submit(values) {
    setError("");
    try {
      await authenticate(
        register ? "register" : "login",
        register ? { ...values, language, next } : values,
      );
    } catch (err) {
      setError(errorMessage(err));
      err.response?.data?.errors?.forEach((issue) =>
        setFieldError(issue.field, { message: issue.message }),
      );
    }
  }
  return (
    <section className="container auth-layout">
      <div className="auth-story" aria-hidden="true">
        <MarketScene />
      </div>
      <div className="auth-card">
        <h1>
          {owner
            ? t(register ? "Create owner account" : "Shopkeeper sign in")
            : t(
                register ? "Create your account" : "Sign in to TheHometownKart",
              )}
        </h1>
        {confirming ? (
          <p>
            {t("Sign in to the account that requested this verification link.")}
          </p>
        ) : owner ? (
          <p>{t("Sign in to manage your store or finish your application.")}</p>
        ) : (
          <Link className="owner-entry" to="/apply">
            <Store size={19} />
            {t("For shopkeepers")}
            <ArrowUpRight size={17} />
          </Link>
        )}
        <Notice>{error}</Notice>
        <form onSubmit={handleSubmit(submit)} noValidate>
          {register && (
            <Field
              label="Full name"
              id="name"
              autoComplete="name"
              error={errors.name?.message}
              {...bind("name")}
            />
          )}
          <div className="email-autocomplete">
            <Field
              label="Email address"
              id="email"
              type="email"
              autoComplete="email"
              error={errors.email?.message}
              {...emailBinding}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={suggestGmail}
              aria-controls={suggestGmail ? "email-suggestions" : undefined}
              aria-activedescendant={
                suggestGmail ? "gmail-suggestion" : undefined
              }
              onFocus={() => setEmailFocused(true)}
              onBlur={(event) => {
                emailBinding.onBlur(event);
                setEmailFocused(false);
              }}
              onChange={(event) => {
                emailBinding.onChange(event);
                setEmailFocused(true);
              }}
              onKeyDown={(event) => {
                if (suggestGmail && ["Enter", "Tab"].includes(event.key)) {
                  if (event.key === "Enter") event.preventDefault();
                  acceptEmail();
                } else if (event.key === "Escape") setEmailFocused(false);
              }}
            />
            {suggestGmail && (
              <div
                id="email-suggestions"
                role="listbox"
                aria-label="Email suggestions"
              >
                <button
                  id="gmail-suggestion"
                  className="email-suggestion"
                  type="button"
                  role="option"
                  aria-selected="true"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={acceptEmail}
                >
                  {suggestedEmail}
                  <small>
                    <T>{"Use Gmail · Enter to select"}</T>
                  </small>
                </button>
              </div>
            )}
          </div>
          {register && (
            <Field
              label="Mobile number"
              id="phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder={t("10-digit mobile number")}
              error={errors.phone?.message}
              {...bind("phone")}
            />
          )}
          <div className="password-input">
            <Field
              label="Password"
              id="password"
              type={visible ? "text" : "password"}
              inputMode={register ? "numeric" : undefined}
              pattern={register ? "[0-9]{4}" : undefined}
              autoComplete={register ? "new-password" : "current-password"}
              error={errors.password?.message}
              {...bind("password")}
            />
            <button
              type="button"
              aria-label={t(visible ? "Hide password" : "Show password")}
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </div>
          {register && (
            <small className="form-hint">{t("Use exactly 4 digits.")}</small>
          )}
          <Button type="submit" busy={isSubmitting}>
            <T>{register ? "Create account" : "Sign in"}</T>
            <ArrowRight size={17} />
          </Button>
        </form>
        {!confirming && (
          <p className="auth-switch">
            <T>
              {register
                ? "Already part of the neighborhood?"
                : "New to TheHometownKart?"}
            </T>{" "}
            <Link
              to={
                (register ? "/login" : "/register") +
                (params.size ? "?" + params.toString() : "")
              }
            >
              <T>{register ? "Sign in" : "Create an account"}</T>
            </Link>
          </p>
        )}
      </div>
    </section>
  );
}
