import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../i18n/LanguageContext";
import { Button } from "./UI";

const Sound = createContext(null);

function readSetting(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

// Keep names, addresses and pickup codes out of spoken notifications.
function announcement(item, source) {
  if (source === "barber-queue") return "New customer in the waiting queue.";
  if (source === "product-requests" || item.type === "PRODUCT_REQUEST")
    return "New product request.";
  if (item.type === "ORDER_STATUS") {
    return (
      {
        READY_FOR_PICKUP: "Order ready for pickup.",
        OUT_FOR_DELIVERY: "Order out for delivery.",
        ACCEPTED: "Order accepted.",
        PREPARING: "Order accepted and being prepared.",
        COMPLETED: "Order completed.",
        REJECTED: "Order rejected.",
        CANCELLED: "Order cancelled.",
      }[item.orderStatus] || "Order updated."
    );
  }
  return (
    {
      NEW_ORDER: "New order received.",
      HOME_VISIT_REQUEST: "New home visit request",
      HOME_VISIT_UPDATE: "Home visit updated.",
      BOOKING_UPDATE: "Booking updated.",
      SHOP_APPLICATION: "New store application.",
      PRODUCT_AVAILABLE: "Requested item available.",
    }[item.type] || "New notification."
  );
}

// A last resort for browsers without a working speech engine.
function ping(context) {
  if (context?.state !== "running") return;
  const now = context.currentTime;
  const tone = context.createOscillator();
  const gain = context.createGain();
  tone.frequency.setValueAtTime(1040, now);
  tone.frequency.exponentialRampToValueAtTime(850, now + 0.12);
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(0.16, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
  tone.connect(gain).connect(context.destination);
  tone.start(now);
  tone.stop(now + 0.5);
}

export function NotificationSounds({ children, unread }) {
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const audio = useRef(null);
  const unlocked = useRef(false);
  const [unavailable, setUnavailable] = useState(false);
  const key = user && `thk-sound-${user.id}`;
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    setEnabled(readSetting(key) !== "off");
    setUnavailable(false);
    function sync(event) {
      if (event.key === key) setEnabled(event.newValue !== "off");
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);

  useEffect(() => {
    if (!enabled) window.speechSynthesis?.cancel();
  }, [enabled]);
  useEffect(() => () => window.speechSynthesis?.cancel(), [key]);

  // Register before sign-in so submitting the login form can unlock audio.
  useEffect(() => {
    function unlock() {
      if (!unlocked.current) window.speechSynthesis?.getVoices();
      unlocked.current = true;
      try {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return;
        audio.current ??= new Audio();
        if (audio.current.state !== "running")
          audio.current.resume().catch(() => {});
      } catch {
        // A future user interaction may allow playback.
      }
    }
    window.addEventListener("pointerup", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerup", unlock);
      window.removeEventListener("keydown", unlock);
      audio.current?.close().catch(() => {});
      audio.current = null;
    };
  }, []);

  function speak(text) {
    function fallback() {
      setUnavailable(true);
      ping(audio.current);
    }
    try {
      const engine = window.speechSynthesis;
      if (!engine || !window.SpeechSynthesisUtterance) return fallback();
      const voices = engine.getVoices();
      const voiceFor = (lang) =>
        voices.find((voice) => voice.lang.toLowerCase() === lang + "-in") ||
        voices.find((voice) => voice.lang.toLowerCase().startsWith(lang));
      const voice = voiceFor(language) || voiceFor("en");
      const hindi =
        language === "hi" &&
        (!voice || voice.lang.toLowerCase().startsWith("hi"));
      const utterance = new SpeechSynthesisUtterance(hindi ? t(text) : text);
      utterance.lang = hindi ? "hi-IN" : "en-IN";
      if (voice) utterance.voice = voice;
      utterance.onstart = () => setUnavailable(false);
      utterance.onerror = ({ error }) => {
        if (error !== "canceled" && error !== "interrupted") fallback();
      };
      engine.speak(utterance);
    } catch {
      fallback();
    }
  }

  function toggle() {
    setEnabled(!enabled);
    try {
      localStorage.setItem(key, enabled ? "off" : "on");
    } catch {
      // Keep the preference in memory when device storage is unavailable.
    }
    if (!enabled) speak("Voice alerts are on.");
  }

  return (
    <Sound.Provider
      value={{ unlocked, enabled, toggle, key, speak, unavailable }}
    >
      <AlertOnArrival data={unread} source="inbox" />
      {children}
    </Sound.Provider>
  );
}

export function AlertOnArrival({ data, source }) {
  const { unlocked, enabled, key, speak } = useContext(Sound);
  const previous = useRef(null);
  useEffect(() => {
    if (!key || !data) {
      previous.current = null;
      return;
    }
    // The first fetch is a baseline. Reading the newest alert can reveal an
    // older item, so compare creation times instead of watching the count.
    const item = data.items[0];
    const cursor = item ? `${item.createdAt}/${item._id}` : "";
    if (previous.current?.key !== key) {
      previous.current = { key, cursor };
      return;
    }
    if (cursor <= previous.current.cursor) return;
    previous.current.cursor = cursor;
    if (!enabled || !unlocked.current) return;

    // Only one open tab should play the same alert.
    const lastPlayed = `${key}-last-${source}`;
    function playOnce() {
      if (readSetting(lastPlayed) >= cursor) return;
      try {
        localStorage.setItem(lastPlayed, cursor);
      } catch {
        // The tab's own cursor still prevents repeated polling alerts.
      }
      speak(announcement(item, source));
    }
    if (navigator.locks)
      navigator.locks.request(lastPlayed, playOnce).catch(() => {});
    else playOnce();
  }, [unlocked, data, enabled, key, source, speak]);
  return null;
}

export function NotificationSoundButton() {
  const { t } = useLanguage();
  const { enabled, toggle, speak, unavailable } = useContext(Sound);
  const Icon = enabled ? Volume2 : VolumeX;
  return (
    <>
      <Button
        className="secondary"
        aria-pressed={enabled}
        aria-label={t("Notification sound")}
        onClick={toggle}
      >
        <Icon size={18} />
        {t(enabled ? "Voice alerts on" : "Voice alerts off")}
      </Button>
      {enabled && (
        <Button
          className="secondary"
          onClick={() => speak("Voice alerts are on.")}
        >
          {t("Test voice")}
        </Button>
      )}
      {enabled && unavailable && (
        <small role="status">
          {t("Voice unavailable. Check your device’s speech settings.")}
        </small>
      )}
    </>
  );
}
