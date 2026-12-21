import { useState } from "react";
import Logo from "../Logo";
import ActivationWaiter from "./ActivationWaiter";

const TITLES = {
  trial_ended: { kicker: "Tu prueba gratis terminó", title: "elige tu plan para seguir 🌸" },
  paid_expired: { kicker: "Tu plan venció", title: "renueva tu plan para seguir 🌸" },
  trial_used: { kicker: "Ya usaste tu prueba gratis", title: "elige tu plan para seguir 🌸" },
  no_trial: { kicker: "Tu cuenta está lista", title: "elige tu plan para empezar 🌸" },
};

/**
 * Pantalla cuando el acceso venció (lo decide el servidor). Solo permite:
 * ver precios y pagar, "ya pagué", exportar movimientos (CSV), cerrar
 * sesión y eliminar la cuenta. Los datos no se tocan: aparecen tal cual
 * apenas se active el plan.
 */
export default function AccessLock({ access, firstName, renderPlans, onUnlocked, onSignOut, onExportCsv, onDeleteAccount }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const t = TITLES[access?.reason] || TITLES.trial_ended;

  return (
    <div className="paywall-shell">
      <header className="paywall-top">
        <Logo width={150} />
        <button type="button" className="paywall-logout" onClick={onSignOut}>Cerrar sesión</button>
      </header>

      <section className="paywall-hero" aria-labelledby="lock-title">
        <p className="paywall-kicker">{t.kicker}</p>
        <h1 id="lock-title" className="paywall-title">
          {firstName ? `${firstName}, ` : ""}{t.title}
        </h1>
        <p className="paywall-text">
          {access?.reason === "trial_used"
            ? "La prueba gratis es una por persona y ya se usó con este correo. Todo lo demás está listo: activa tu plan y empieza."
            : "Todo lo que organizaste sigue guardado. Activa tu plan y lo encuentras tal como lo dejaste."}
        </p>
        <div className="paywall-actions">
          <a className="paywall-btn paywall-btn--primary" href="#planes">Ver los planes</a>
          <a className="paywall-btn paywall-btn--ghost" href="/clase">▶ Ver la clase gratis</a>
        </div>
        <ActivationWaiter onActivated={onUnlocked} />
      </section>

      <div id="planes" className="paywall-plans">{renderPlans()}</div>

      <section className="lock-extras" aria-label="Tus datos">
        <p className="lock-extras-title">Tus datos son tuyos</p>
        <div className="lock-extras-actions">
          <button type="button" className="paywall-logout" onClick={onExportCsv}>⬇️ Exportar mis movimientos (CSV)</button>
          {!confirmDelete ? (
            <button type="button" className="lock-danger-link" onClick={() => setConfirmDelete(true)}>Eliminar mi cuenta</button>
          ) : (
            <div className="lock-confirm" role="alertdialog" aria-label="Confirmar eliminación">
              <p>¿Eliminar tu cuenta y todos tus datos? Esto no se puede deshacer.</p>
              <button type="button" className="lock-danger-btn" disabled={deleting}
                onClick={async () => { setDeleting(true); try { await onDeleteAccount(); } finally { setDeleting(false); } }}>
                {deleting ? "Eliminando…" : "Sí, eliminar"}
              </button>
              <button type="button" className="paywall-logout" onClick={() => setConfirmDelete(false)}>Cancelar</button>
            </div>
          )}
        </div>
        <p className="paywall-mini">
          Mientras tanto puedes usar gratis el <a href="/visionboard">Vision Board 2027</a> y el <a href="/businessplan">UMP Business Plan</a>.
        </p>
      </section>
    </div>
  );
}
