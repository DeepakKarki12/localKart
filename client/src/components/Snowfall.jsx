import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Snowflake, Pause, Play } from "lucide-react";
import { useLanguage } from "../i18n/LanguageContext";

const Snow = createContext(null);
const preference = "thk-snow";
const snowfallEffects = {
  light: { density: 0.45, speed: 0.75 },
  moderate: { density: 1, speed: 1 },
  heavy: { density: 1.65, speed: 1.25 },
};

export function WinterTheme({ active, intensity, tier, children }) {
  const [playing, setPlaying] = useState(() => {
    if (typeof window === "undefined") return false;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    try {
      return !reduced && localStorage.getItem(preference) !== "off";
    } catch {
      return !reduced;
    }
  });
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    function change(event) {
      if (event.matches) setPlaying(false);
    }
    motion.addEventListener("change", change);
    return () => motion.removeEventListener("change", change);
  }, []);
  function toggle() {
    setPlaying(!playing);
    try {
      localStorage.setItem(preference, playing ? "off" : "on");
    } catch {}
  }
  return (
    <Snow.Provider value={{ active, playing, toggle }}>
      {children}
      {active && playing && intensity !== "off" && (
        <Snowfall intensity={intensity} tier={tier} />
      )}
    </Snow.Provider>
  );
}

export function SnowControl() {
  const { playing, toggle } = useContext(Snow);
  const { t } = useLanguage();
  const label = t(playing ? "Pause snowfall" : "Start snowfall");
  const Icon = playing ? Pause : Play;
  return (
    <button
      type="button"
      className="snow-control"
      onClick={toggle}
      aria-label={label}
      title={label}
    >
      <Snowflake size={19} />
      <Icon size={10} fill="currentColor" />
    </button>
  );
}

export function MarketScene({ hero = false }) {
  const { active } = useContext(Snow);
  if (!active)
    return (
      <img
        className={hero ? "market-illustration" : undefined}
        src="/neighborhood.webp"
        alt=""
        width="1152"
        height="768"
      />
    );
  return (
    <div className="winter-scene" aria-hidden="true">
      <img
        src="/winter-market.webp"
        alt=""
        width="1536"
        height="1024"
        fetchPriority="high"
      />
    </div>
  );
}

function crystalPath() {
  const path = new Path2D();
  for (let arm = 0; arm < 6; arm++) {
    const angle = (arm * Math.PI) / 3;
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    path.moveTo(0, 0);
    path.lineTo(x, y);
    for (const side of [-1, 1]) {
      path.moveTo(x * 0.5, y * 0.5);
      path.lineTo(x * 0.75 - side * y * 0.25, y * 0.75 + side * x * 0.25);
    }
  }
  return path;
}

// Project falling particles through a perspective camera. Nearby flakes move
// faster across the scene and blur as they pass in front of the focal plane.
function Snowfall({ intensity, tier }) {
  const ref = useRef(null);
  useEffect(() => {
    const { density, speed } =
      snowfallEffects[intensity] ?? snowfallEffects.moderate;
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const crystal = crystalPath();
    let width, height, frame, flakes, last;
    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const ratio = Math.min(window.devicePixelRatio, 1.25);
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = Math.ceil(density * Math.min(230, (width * height) / 4500));
      flakes = Array.from({ length: count }, (_, index) => {
        const z = 0.52 + Math.random() * 2.6;
        return {
          z,
          crystal: index % 14 === 0,
          color:
            tier === "royal" && index % 2
              ? "#dab9ff"
              : tier
                ? "#ffdc86"
                : "#ffffff",
          x: Math.random() * width * z,
          y: Math.random() * height * z,
          speed: speed * (42 + Math.random() * 48),
          radius: 2 + Math.random() * 1.8,
          phase: Math.random() * Math.PI * 2,
        };
      });
    }
    function render(now) {
      frame = requestAnimationFrame(render);
      if (now - last < 1000 / 30 - 1) return;
      const dt = Math.min(0.06, (now - last) / 1000 || 0);
      last = now;
      const time = now / 1000;
      ctx.clearRect(0, 0, width, height);
      const wind = 10 + 18 * Math.sin(time * 0.67);
      for (const f of flakes) {
        const flutter = time * 1.7 + f.phase;
        f.y += dt * f.speed;
        f.x += dt * (wind + Math.cos(flutter) * 20);
        const depth = f.z + 0.1 * Math.sin(flutter * 0.55);
        if (f.y > (height + 10) * depth) {
          f.y = -10 * depth;
          f.x = Math.random() * width * depth;
        }
        if (f.x > (width + 10) * depth) f.x = -10 * depth;
        if (f.x < -10 * depth) f.x = (width + 10) * depth;
        const x = f.x / depth,
          y = f.y / depth,
          r = f.radius / depth;
        ctx.globalAlpha = 0.92 * Math.min(1, 1.7 / depth);
        if (f.crystal) {
          const size = Math.min(10, 4 + r * 1.7);
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(flutter * 0.28);
          ctx.scale(size, size);
          ctx.lineWidth = 1.3 / size;
          ctx.lineCap = "round";
          ctx.strokeStyle = tier ? f.color : "#e5faff";
          ctx.stroke(crystal);
          ctx.restore();
        } else if (depth < 0.85) {
          const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 1.65);
          glow.addColorStop(0, f.color);
          glow.addColorStop(0.3, f.color + "cc");
          glow.addColorStop(1, f.color + "00");
          ctx.fillStyle = glow;
          ctx.fillRect(x - r * 2, y - r * 2, r * 4, r * 4);
        } else {
          ctx.fillStyle = f.color;
          ctx.beginPath();
          ctx.ellipse(
            x,
            y,
            r,
            r * (0.75 + 0.25 * Math.cos(flutter)),
            flutter,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      }
    }
    const size = new ResizeObserver(resize);
    const visibility = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (entry.isIntersecting) frame = requestAnimationFrame(render);
    });
    resize();
    size.observe(canvas);
    visibility.observe(canvas);
    return () => {
      size.disconnect();
      visibility.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [intensity, tier]);
  return <canvas className="site-snow" ref={ref} aria-hidden="true" />;
}
