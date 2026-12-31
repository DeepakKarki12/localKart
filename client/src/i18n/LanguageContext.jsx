import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";

const LanguageContext = createContext(null);
const statuses = {
  PENDING: "लंबित",
  WAITING: "इंतज़ार में",
  ONGOING: "काम जारी है",
  CONFIRMED: "बुकिंग पक्की",
  EXPIRED: "समय समाप्त",
  SCHEDULED: "निर्धारित",
  TEACHING: "पढ़ाई",
  GYM: "जिम",
  YOGA: "योग",
  ACCEPTED: "स्वीकृत",
  PREPARING: "तैयार हो रहा है",
  READY_FOR_PICKUP: "लेने के लिए तैयार",
  OUT_FOR_DELIVERY: "डिलीवरी के लिए निकला",
  COMPLETED: "पूरा हुआ",
  REJECTED: "अस्वीकृत",
  CANCELLED: "रद्द",
  AVAILABLE: "उपलब्ध",
  CONFIRM_AVAILABILITY: "उपलब्धता की पुष्टि करें",
  OUT_OF_STOCK: "स्टॉक में नहीं है",
  APPROVED: "मंज़ूर",
  SUSPENDED: "निलंबित",
  PAID: "भुगतान हो गया",
  UNPAID: "भुगतान बाकी है",
  CASH_ON_DELIVERY: "डिलीवरी पर नकद",
  PAY_AT_STORE: "दुकान पर भुगतान",
  PICKUP: "दुकान से लें",
  DELIVERY: "होम डिलीवरी",
};
export const LANGUAGE_KEY = "lc-language";
function translate(dictionary, text, values = {}) {
  if (typeof text !== "string") return text;
  const result = dictionary
    ? dictionary[text.trim()] ||
      statuses[text.trim().toUpperCase().replaceAll(" ", "_")] ||
      text
    : text;
  return result.replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match);
}

export function LanguageProvider({ children }) {
  const { user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [hindi, setHindi] = useState(null);
  const [language, setLanguage] = useState(() => {
    if (typeof window === "undefined") return "en";
    try {
      return localStorage.getItem(LANGUAGE_KEY) === "hi" ? "hi" : "en";
    } catch {
      return "en";
    }
  });
  useEffect(() => {
    if (user?.language) setLanguage(user.language);
    setSaveError(false);
  }, [user?.id, user?.language]);
  useEffect(() => {
    if (language !== "hi" || hindi) return;
    import("./hi")
      .then(({ default: dictionary }) => setHindi(dictionary))
      .catch(() => setSaveError(true));
  }, [language, hindi]);
  useEffect(() => {
    document.documentElement.lang = language;
    try {
      localStorage.setItem(LANGUAGE_KEY, language);
    } catch {
      /* Private browsing may disable storage. */
    }
  }, [language]);
  const value = useMemo(
    () => ({
      language,
      saving,
      saveError,
      setLanguage: async (next) => {
        if (saving || !["en", "hi"].includes(next)) return;
        setLanguage(next);
        setSaveError(false);
        if (!user) return;
        setSaving(true);
        try {
          await api.patch("/profile/language", { language: next });
        } catch {
          setSaveError(true);
        } finally {
          setSaving(false);
        }
      },
      t: (text, values) =>
        translate(language === "hi" ? hindi : null, text, values),
    }),
    [language, user, saving, saveError, hindi],
  );
  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguage requires LanguageProvider");
  return context;
}

// Renders text without adding markup, so it also works inside buttons and options.
export function T({ children, values }) {
  const { t } = useLanguage();
  return t(children, values);
}
