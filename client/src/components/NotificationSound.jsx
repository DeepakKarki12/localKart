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

// A short, soft ping. Keep the inbox usable when the browser blocks audio.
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
  const audio = useRef(null);
  const key = user && `thk-sound-${user.id}`;
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    setEnabled(readSetting(key) !== "off");
    function sync(event) {
      if (event.key === key) setEnabled(event.newValue !== "off");
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);

  // Register before sign-in so submitting the login form can unlock audio.
  useEffect(() => {
    function unlock() {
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

  function toggle() {
    setEnabled(!enabled);
    try {
      localStorage.setItem(key, enabled ? "off" : "on");
    } catch {
      // Keep the preference in memory when device storage is unavailable.
    }
    if (!enabled) ping(audio.current);
  }

  return (
    <Sound.Provider value={{ audio, enabled, toggle, key }}>
      <AlertOnArrival data={unread} source="inbox" />
      {children}
    </Sound.Provider>
  );
}

export function AlertOnArrival({ data, source }) {
  const { audio, enabled, key } = useContext(Sound);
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
    if (!enabled || audio.current?.state !== "running") return;

    // Only one open tab should play the same alert.
    const lastPlayed = `${key}-last-${source}`;
    function playOnce() {
      if (readSetting(lastPlayed) >= cursor) return;
      try {
        localStorage.setItem(lastPlayed, cursor);
      } catch {
        // The tab's own cursor still prevents repeated polling alerts.
      }
      ping(audio.current);
    }
    if (navigator.locks)
      navigator.locks.request(lastPlayed, playOnce).catch(() => {});
    else playOnce();
  }, [audio, data, enabled, key, source]);
  return null;
}

export function NotificationSoundButton() {
  const { t } = useLanguage();
  const { enabled, toggle } = useContext(Sound);
  const Icon = enabled ? Volume2 : VolumeX;
  return (
    <Button
      className="secondary"
      aria-pressed={enabled}
      aria-label={t("Notification sound")}
      onClick={toggle}
    >
      <Icon size={18} />
      {t(enabled ? "Sound on" : "Sound off")}
    </Button>
  );
}
