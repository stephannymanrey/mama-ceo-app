import { useEffect, useRef, useState } from "react";
import { waitForPaidAccess, reportOtherEmail, SUPPORT_WHATSAPP } from "../lib/access";

const PLAN_NAMES = { mama: "Mamá", emprendedora: "Emprendedora", ceo: "CEO", premium: "CEO" };

/**
 * "Ya pagué": pregunta al servidor cada 4 s durante 2 minutos hasta que el
 * plan aparezca activo y desbloquea sin cerrar sesión. Si no llega, ofrece
 * WhatsApp y el formulario "pagué con otro correo" (que NO activa solo:
 * queda como solicitud para revisar a mano).
 */
export default function ActivationWaiter({ autoStart = false, onActivated, compact = false }) {
  const [phase, setPhase] = useState(autoStart ? "waiting" : "idle"); // idle | waiting | done | timeout
  const [plan, setPlan] = useState(null);
  const [showOther, setShowOther] = useState(false);
  const [form, setForm] = useState({ email: "", txn: "" });
  const [sent, setSent] = useState(null); // null | "ok" | mensaje de error
  const ctrl = useRef(null);

  const start = async () => {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    setPhase("waiting");
    const a = await waitForPaidAccess({ signal: c.signal });
    if (c.signal.aborted) return;
    if (a) {
      setPlan(a.plan);
      setPhase("done");
      onActivated?.(a);
    } else {
      setPhase("timeout");
    }
  };

  useEffect(() => {
    if (autoStart) {
      const t = setTimeout(start, 0);
      return () => { clearTimeout(t); ctrl.current?.abort(); };
    }
    return () => ctrl.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendOther = async (e) => {
    e.preventDefault();
    setSent(null);
    try {
      await reportOtherEmail(form.email.trim(), form.txn.trim());
      setSent("ok");
    } catch (err) {
      setSent(err.message || "No se pudo enviar. Escríbenos por WhatsApp.");
    }
  };

  return (
    <div className={`act-wait${compact ? " act-wait--compact" : ""}`}>
      {phase === "idle" && (
        <button type="button" className="act-btn" onClick={start}>Ya pagué, activar mi plan</button>
      )}
      {phase === "waiting" && (
        <p className="act-status" role="status" aria-live="polite">
          <span className="act-spinner" aria-hidden="true" /> Estamos activando tu plan… puede tardar hasta 2 minutos.
        </p>
      )}
      {phase === "done" && (
        <p className="act-status act-status--ok" role="status">
          🎉 ¡Listo! Tu plan {PLAN_NAMES[plan] || ""} está activo.
        </p>
      )}
      {phase === "timeout" && (
        <div className="act-help" role="status">
          <p>Todavía no vemos tu pago. A veces Hotmart tarda un poco más.</p>
          <div className="act-help-actions">
            <button type="button" className="act-btn act-btn--ghost" onClick={start}>Volver a revisar</button>
            <a className="act-btn act-btn--wa" href={SUPPORT_WHATSAPP} target="_blank" rel="noopener noreferrer">💬 Escríbenos por WhatsApp</a>
          </div>
        </div>
      )}

      {phase !== "done" && (
        <button type="button" className="act-link" onClick={() => setShowOther((v) => !v)} aria-expanded={showOther}>
          ¿Pagaste con otro correo?
        </button>
      )}
      {showOther && phase !== "done" && (
        sent === "ok" ? (
          <p className="act-status act-status--ok">Recibimos tu solicitud. La revisamos y te activamos el plan lo antes posible. 💛</p>
        ) : (
          <form className="act-form" onSubmit={sendOther}>
            <label>
              Correo con el que pagaste en Hotmart
              <input type="email" required maxLength={120} value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="tu-otro-correo@gmail.com" />
            </label>
            <label>
              Número de transacción (está en el correo de Hotmart, empieza por HP)
              <input type="text" required maxLength={40} value={form.txn}
                onChange={(e) => setForm({ ...form, txn: e.target.value })} placeholder="HP1234567890" />
            </label>
            {sent && <p className="act-error" role="alert">{sent}</p>}
            <button type="submit" className="act-btn">Enviar solicitud</button>
          </form>
        )
      )}
    </div>
  );
}
