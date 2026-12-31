import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { verificationReturnTo } from "../../../../shared/verification.js";
import { Button, Field, Loading, Notice } from "../../components/UI";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../i18n/LanguageContext";
import { api, errorMessage } from "../../services/api";
import { AuthPage } from "./AuthPage";

export function VerifyEmail() {
  const { user, loading } = useAuth();
  const { hash, search } = useLocation();
  if (loading) return <Loading />;
  if (!user) return <AuthPage confirming />;
  return (
    <VerificationForm
      key={user.id + hash + search}
      user={user}
      token={hash.slice(1)}
      destination={verificationReturnTo(
        new URLSearchParams(search).get("next"),
      )}
    />
  );
}

function VerificationForm({ user, token, destination }) {
  const { t } = useLanguage();
  const { reloadUser, logout, confirmEmail } = useAuth();
  const storageKey = "lc-verification-next-" + user.id;
  const [next] = useState(() => {
    try {
      if (token)
        return verificationReturnTo(
          localStorage.getItem(storageKey),
          destination,
        );
    } catch {}
    return destination;
  });
  const [pending, setPending] = useState(null);
  const [canCorrect, setCanCorrect] = useState(false);
  const [checking, setChecking] = useState(!token && !user.emailVerified);
  const [confirmed, setConfirmed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState(user.email);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (token || user.emailVerified) return;
    try {
      localStorage.setItem(storageKey, destination);
    } catch {}
    const controller = new AbortController();
    api
      .get("/auth/verification", { signal: controller.signal })
      .then(({ data }) => {
        setPending(data.pendingEmail);
        setCanCorrect(data.canCorrectEmail);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(errorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    const refresh = () => {
      reloadUser().catch(() => {});
    };
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.removeEventListener("focus", refresh);
    };
  }, [token, destination, user.emailVerified, storageKey, reloadUser]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      if (token) {
        await confirmEmail(token);
        setConfirmed(true);
      } else {
        const { data } = await api.post("/auth/verification/send", {
          next,
          ...(editing ? { email, password } : {}),
        });
        setPending(data.pendingEmail);
        setFeedback("Verification email sent.");
        setEditing(false);
        setPassword("");
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const done = confirmed || (!token && user.emailVerified);
  return (
    <section className="container market-page">
      <div className="auth-card verification-card">
        <h1>
          {t(
            done
              ? "Email verified"
              : token
                ? "Confirm your email"
                : pending
                  ? "Check your email"
                  : "Verify your email",
          )}
        </h1>
        {done ? (
          <>
            <p>{t("Your email is verified for this account.")}</p>
            <Link
              className="button"
              to={next}
              replace
              onClick={() => {
                try {
                  localStorage.removeItem(storageKey);
                } catch {}
              }}
            >
              {t(
                next === "/checkout"
                  ? "Continue to checkout"
                  : next === "/apply"
                    ? "Continue to shop application"
                    : "Continue",
              )}
            </Link>
          </>
        ) : checking ? (
          <Loading />
        ) : (
          <>
            <p>
              {token
                ? t("Confirm this link for the account signed in as {email}.", {
                    email: user.email,
                  })
                : pending
                  ? t(
                      "We sent a verification link to {email}. It expires in 15 minutes.",
                      { email: pending },
                    )
                  : t("Request a verification link for {email}.", {
                      email: user.email,
                    })}
            </p>
            <Notice>{error}</Notice>
            {feedback && <p role="status">{t(feedback)}</p>}
            <form onSubmit={submit} className="market-form">
              {editing && (
                <>
                  <Field
                    id="correct-email"
                    label="Correct email address"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                  <Field
                    id="confirm-password"
                    label="Current password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <p>
                    {t(
                      "Keep using your original email to sign in until you confirm the new address.",
                    )}
                  </p>
                </>
              )}
              <Button type="submit" busy={busy}>
                {token
                  ? "Confirm email"
                  : editing || !pending
                    ? "Send verification email"
                    : "Resend email"}
              </Button>
            </form>
            <div className="row-actions">
              {token ? (
                <>
                  <Button
                    className="secondary"
                    disabled={busy}
                    onClick={() =>
                      logout().catch((err) => setError(errorMessage(err)))
                    }
                  >
                    Switch account
                  </Button>
                  <Link
                    className="text-link"
                    to={"/verify-email?next=" + encodeURIComponent(next)}
                    replace
                  >
                    {t("Request a new link")}
                  </Link>
                </>
              ) : (
                canCorrect && (
                  <Button
                    className="secondary"
                    disabled={busy}
                    onClick={() => {
                      setEditing(!editing);
                      setPassword("");
                      setError("");
                    }}
                  >
                    {editing ? "Cancel" : "Change email"}
                  </Button>
                )
              )}
              <Link className="text-link" to="/">
                {t("Continue browsing")}
              </Link>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
