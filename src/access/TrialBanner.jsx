import { useEffect, useState } from "react";
import { msLeft } from "../lib/access";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/**
 * Aviso fijo durante la prueba gratis, en todas las pantallas.
 * Los últimos 2 días muestra horas y cambia de color. El tiempo restante sale
 * del servidor (trialEndsAt + diferencia de reloj), no del celular.
 */
export default function TrialBanner({ access, onActivate }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 60 * 1000);
    return () => clearInterval(t);
  }, []);

  if (access?.status !== "trial") return null;
  const left = msLeft(access, access.trialEndsAt);
  if (left === null) return null;

  const urgent = left <= 2 * DAY;
  const hours = Math.max(1, Math.ceil(left / HOUR));
  const days = Math.max(1, Math.ceil(left / DAY));
  const when = urgent
    ? `${hours} hora${hours === 1 ? "" : "s"}`
    : `${days} día${days === 1 ? "" : "s"}`;

  return (
    <div className={`trial-banner${urgent ? " trial-banner--urgent" : ""}`} role="status">
      <span className="trial-banner-text">
        {urgent ? "⏳ " : "🌸 "}Te quedan <b>{when}</b> de tu prueba gratis
      </span>
      <button type="button" className="trial-banner-cta" onClick={onActivate}>
        Activa tu plan
      </button>
    </div>
  );
}
