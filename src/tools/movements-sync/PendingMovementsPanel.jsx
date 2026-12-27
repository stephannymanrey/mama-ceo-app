import { useState } from "react";
import { ANT_KINDS, SOURCE_LABEL, emailLink } from "../home-finance/financeHelpers";
import ConnectEmailWizard from "./ConnectEmailWizard";
import "./PendingMovementsPanel.css";

/**
 * Mi correo conectado: estado de la conexión y lo que quedó "por revisar".
 * Los datos vienen de useEmailSync (App.jsx), que además agrega solos los
 * movimientos firmados por un banco de confianza. Aquí solo se decide lo
 * que necesita a la usuaria:
 *  - "¿Este es tu banco?" la primera vez que llega un banco nuevo,
 *  - "¿Es el mismo?" cuando se parece a algo que ya dictó o escribió,
 *  - lo que no se pudo verificar.
 * onConfirmToHome/onConfirmToBusiness (App.jsx) crean el movimiento real.
 *
 * variant="dashboard": versión corta para el inicio. Solo aparece si hay algo
 * por revisar, muestra los primeros y un botón para ver todo en Mis Finanzas.
 */
const DEST_LABEL = { home: "Personal → Hogar", business: "Negocio → Finanzas del negocio", both: "Los dos (lo eliges tú)" };
const DASHBOARD_MAX = 3;

export default function PendingMovementsPanel({ sync, money, currency, budgetCats = [], onConfirmToHome, onConfirmToBusiness, variant = "full", onSeeAll, debts = [], payments = [] }) {
  const [wizardOpen, setWizardOpen] = useState(false);
  const [resolving, setResolving] = useState(null);
  const [error, setError] = useState("");
  const [showBanks, setShowBanks] = useState(false);
  const [catOverride, setCatOverride] = useState({}); // item_id → categoría que ella eligió
  const [linkSel, setLinkSel] = useState({}); // item_id → "d:<deuda>" | "p:<pago fijo>"
  const [notes, setNotes] = useState({}); // item_id → nota que ella escribió
  const targetOf = (id) => {
    const [k, v] = String(linkSel[id] || "").split(":");
    const num = Number(v) || v;
    return k === "d" ? { debtId: num } : k === "p" ? { paymentId: num } : null;
  };

  if (!sync?.active || !sync.loaded) return null;
  const { pending, trusted, gmailConfirm, connected } = sync;
  const trustedDest = sync.trustedDest || {};
  const isDash = variant === "dashboard";
  if (isDash && pending.length === 0) return null;

  // Si cambió la categoría, va con la elegida (y deja de contarse como gasto hormiga).
  // También lleva la nota que ella escribió.
  const withCat = (item) => {
    const note = (notes[item.item_id] || "").trim().slice(0, 140);
    const base = note ? { ...item, note } : item;
    return catOverride[item.item_id] ? { ...base, category: catOverride[item.item_id], antKind: null, isAnt: false } : base;
  };
  const fmt = (n) => (money ? money.format(n) : `${currency} ${Number(n || 0).toFixed(2)}`);

  const add = async (rawItem, destination) => {
    const item = withCat(rawItem);
    setResolving(item.item_id);
    setError("");
    // onConfirmTo* devuelve false si el plan bloqueó la creación: se queda en la bandeja.
    const created = destination === "home" ? onConfirmToHome?.(item, targetOf(item.item_id)) !== false : onConfirmToBusiness?.(item) !== false;
    if (created) {
      const res = await sync.resolve(item, true);
      if (res.error) setError(res.error);
    }
    setResolving(null);
  };

  const discard = async (item) => {
    setResolving(item.item_id);
    const res = await sync.resolve(item, false);
    if (res.error) setError(res.error);
    setResolving(null);
  };

  // "Sí, es mi banco": confía en el dominio y, según sea personal o del negocio,
  // agrega este y los demás verificados del mismo banco. "Los dos": quedan para que ella elija.
  const trustBank = async (item, destination) => {
    setResolving(item.item_id);
    setError("");
    const res = await sync.trust(item.bankDomain, destination);
    if (res.error) { setError(res.error); setResolving(null); return; }
    if (destination !== "both") {
      const same = pending.filter((p) => p.verified && p.bankDomain === item.bankDomain && !p._dup);
      const confirm = destination === "business" ? onConfirmToBusiness : onConfirmToHome;
      for (const p of same) {
        // secuencial a propósito: cada movimiento usa un id basado en Date.now()
        if (confirm?.(withCat(p)) !== false) await sync.resolve(p, true);
      }
    }
    setResolving(null);
  };

  const describeClass = (item) => {
    if (item.type === "income") return null;
    const cat = budgetCats.find((c) => c.key === item.category);
    const ant = item.antKind ? ANT_KINDS.find((k) => k.key === item.antKind) : null;
    return [ant && `🐜 Hormiga · ${ant.label}`, cat && `${cat.emoji} ${cat.label}`].filter(Boolean).join(" · ") || null;
  };

  // Función (no componente) para que el selector de categoría no se vuelva a montar en cada cambio.
  const head = (item) => (
    <>
      <div className="pms-item-info">
        <span className={`pms-badge pms-badge--${item.type}`}>{item.type === "income" ? "Entró" : "Salió"}</span>
        <span className="pms-item-amount">{fmt(item.amount)}</span>
        <span className="pms-item-desc">{item.description}</span>
        {item.date && <span className="pms-item-date">{item.date.slice(8, 10)}/{item.date.slice(5, 7)}</span>}
      </div>
      {item.type !== "income" && (debts.length > 0 || payments.length > 0) && (
        <label className="pms-cat">
          <span className="pms-cat-lbl">¿Es el pago de…?</span>
          <select className="pms-dest-select" value={linkSel[item.item_id] || ""}
            onChange={(e) => setLinkSel((o) => ({ ...o, [item.item_id]: e.target.value }))}>
            <option value="">No, es un gasto normal</option>
            {debts.length > 0 && (
              <optgroup label="El abono de una deuda">
                {debts.map((d) => <option key={d.id} value={`d:${d.id}`}>📋 {d.name}</option>)}
              </optgroup>
            )}
            {payments.length > 0 && (
              <optgroup label="Un pago fijo del mes">
                {payments.map((x) => <option key={x.id} value={`p:${x.id}`}>🏠 {x.name}</option>)}
              </optgroup>
            )}
          </select>
        </label>
      )}
      {item.type !== "income" && linkSel[item.item_id] ? (
        <p className="pms-item-class">{linkSel[item.item_id].startsWith("d:") ? "Al agregarlo a Hogar se suma a lo que llevas pagado de esa deuda." : "Al agregarlo a Hogar, ese pago fijo queda pagado."}</p>
      ) : item.type !== "income" && budgetCats.length > 0 ? (
        <label className="pms-cat">
          <span className="pms-cat-lbl">Categoría</span>
          <select className="pms-dest-select" value={catOverride[item.item_id] || (budgetCats.some((c) => c.key === item.category) ? item.category : "")}
            onChange={(e) => setCatOverride((o) => ({ ...o, [item.item_id]: e.target.value }))}>
            {!budgetCats.some((c) => c.key === item.category) && !catOverride[item.item_id] && <option value="">Elige una…</option>}
            {budgetCats.map((c) => <option key={c.key} value={c.key}>{c.emoji} {c.label}</option>)}
          </select>
          {!catOverride[item.item_id] && item.antKind && <span className="pms-cat-ant">🐜 {ANT_KINDS.find((k) => k.key === item.antKind)?.label || "Hormiga"}</span>}
        </label>
      ) : describeClass(item) && <p className="pms-item-class">{describeClass(item)}</p>}
      <input className="pms-note" value={notes[item.item_id] || ""} maxLength={140}
        placeholder="Nota (opcional): arriendo, recibo de la luz…" aria-label="Nota del movimiento"
        onChange={(e) => setNotes((o) => ({ ...o, [item.item_id]: e.target.value }))} />
      {emailLink(item) && (
        <a className="pms-mail-link" href={emailLink(item)} target="_blank" rel="noopener noreferrer">Ver correo ↗</a>
      )}
    </>
  );

  const dupItems = pending.filter((p) => p._dup);
  const askBank = pending.filter((p) => !p._dup && p.verified && p.bankDomain && !trusted.includes(p.bankDomain));
  const askBankFirst = [...new Map(askBank.map((p) => [p.bankDomain, p])).values()];
  const others = pending.filter((p) => !p._dup && !askBank.includes(p));
  // En el inicio solo se muestran los primeros (en el mismo orden que se ven en Mis Finanzas).
  const max = isDash ? DASHBOARD_MAX : Infinity;
  const showAsk = askBankFirst.slice(0, max);
  const showDup = dupItems.slice(0, Math.max(0, max - showAsk.length));
  const showOthers = others.slice(0, Math.max(0, max - showAsk.length - showDup.length));
  const hidden = pending.length - showDup.length - showOthers.length
    - askBank.filter((p) => showAsk.some((a) => a.bankDomain === p.bankDomain)).length;

  return (
    <section className="pms-panel" aria-labelledby="pms-title">
      {isDash ? (
        <div className="pms-head">
          <div>
            <p id="pms-title" className="pms-title">
              📧 Por revisar de tu correo
              <span className="pms-count" aria-label={`${pending.length} por revisar`}>{pending.length}</span>
            </p>
            <p className="pms-sub">Elige a dónde va cada uno: tu casa o tu negocio.</p>
          </div>
          {onSeeAll && <button type="button" className="pms-config-btn" onClick={onSeeAll}>Ver todo</button>}
        </div>
      ) : (
      <div className="pms-head">
        <div>
          <p id="pms-title" className="pms-title">
            📧 {connected ? "Tu correo está conectado" : "Conecta tu correo"}
            {pending.length > 0 && <span className="pms-count" aria-label={`${pending.length} por revisar`}>{pending.length}</span>}
          </p>
          <p className="pms-sub">
            {connected
              ? "Lo que llega de tu banco se registra solo."
              : "Tus ingresos y gastos del banco se registran solos, sin que tengas que anotarlos."}
          </p>
        </div>
        <button type="button" className={connected ? "pms-config-btn" : "hf-btn hf-btn--accent"} onClick={() => setWizardOpen(true)}>
          {connected ? "Ajustes" : "Conectar"}
        </button>
      </div>
      )}

      {error && <p className="pms-error" role="alert">{error}</p>}

      {!isDash && gmailConfirm && !wizardOpen && (
        <div className="pms-code-banner">
          <span>Gmail te mandó un código para confirmar el reenvío{gmailConfirm.code ? `: ${gmailConfirm.code}` : ""}.</span>
          <button type="button" className="pms-text-btn" onClick={() => setWizardOpen(true)}>Ver cómo confirmarlo</button>
        </div>
      )}

      {!isDash && connected && (
        <div className="pms-banks">
          <button type="button" className="pms-text-btn" aria-expanded={showBanks} onClick={() => setShowBanks((v) => !v)}>
            {trusted.length === 1 ? "1 banco de confianza" : `${trusted.length} bancos de confianza`} {showBanks ? "▲" : "▼"}
          </button>
          {showBanks && (
            <ul className="pms-bank-list">
              {trusted.map((d) => (
                <li key={d}><span>{d}</span>
                  <select className="pms-dest-select" value={trustedDest[d] || "home"} aria-label={`A dónde va lo que llega de ${d}`}
                    onChange={(e) => sync.trust(d, e.target.value)}>
                    {Object.entries(DEST_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                  </select>
                  <button type="button" className="pms-text-btn" onClick={() => sync.untrust(d)} aria-label={`Dejar de confiar en ${d}`}>Quitar</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {showAsk.length > 0 && (
        <div className="pms-list">
          {showAsk.map((item) => {
            const count = askBank.filter((p) => p.bankDomain === item.bankDomain).length;
            return (
              <div key={item.item_id} className="pms-item pms-item--ask">
                <p className="pms-ask">¿Este correo es de <strong>tu banco o tus pagos</strong>? <span className="pms-domain">{item.bankDomain}</span></p>
                {head(item)}
                {count > 1 && <p className="pms-item-source">y {count - 1} movimiento{count > 2 ? "s" : ""} más de este banco</p>}
                <p className="pms-item-source">Sí, es mío. Esta cuenta es…</p>
                <div className="pms-item-actions">
                  <button type="button" className="pms-yes" disabled={resolving === item.item_id} onClick={() => trustBank(item, "home")}>🏠 Personal</button>
                  <button type="button" className="pms-yes" disabled={resolving === item.item_id} onClick={() => trustBank(item, "business")}>💼 Del negocio</button>
                  <button type="button" disabled={resolving === item.item_id} onClick={() => trustBank(item, "both")}>Las dos</button>
                  <button type="button" className="pms-discard" disabled={resolving === item.item_id} onClick={() => discard(item)}>No es mío</button>
                </div>
                <p className="pms-item-source">Personal va a Hogar y la del negocio a las finanzas de tu empresa, solos de ahora en adelante. Si la usas para las dos cosas, cada movimiento te espera aquí para que elijas.</p>
              </div>
            );
          })}
        </div>
      )}

      {showDup.length > 0 && (
        <div className="pms-list">
          {showDup.map((item) => (
            <div key={item.item_id} className="pms-item pms-item--dup">
              <p className="pms-ask">¿Es el mismo que ya registraste?</p>
              {head(item)}
              <p className="pms-item-source">
                Ya tienes "{item._dup.description}" por {fmt(item._dup.amount)}
                {item._dup.source ? ` · ${SOURCE_LABEL[item._dup.source] || ""}` : ""}
              </p>
              <div className="pms-item-actions">
                <button type="button" className="pms-yes" disabled={resolving === item.item_id} onClick={() => discard(item)}>Sí, es el mismo</button>
                <button type="button" disabled={resolving === item.item_id} onClick={() => add(item, "home")}>No, va a Hogar</button>
                <button type="button" disabled={resolving === item.item_id} onClick={() => add(item, "business")}>No, va al Negocio</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showOthers.length > 0 && (
        <div className="pms-list">
          {showOthers.map((item) => (
            <div key={item.item_id} className="pms-item">
              {head(item)}
              <p className="pms-item-source">
                {item.verified ? `de ${item.bankDomain}` : item.manualForward ? `Lo reenviaste tú${item.bankDomain ? ` · de ${item.bankDomain}` : ""}. Revisa el monto y elige dónde va.` : `No pudimos comprobar que venga del banco${item.fromAddress ? ` (${item.fromAddress})` : ""}. Revísalo.`}
              </p>
              <div className="pms-item-actions">
                <button type="button" disabled={resolving === item.item_id} onClick={() => add(item, "home")}>Agregar a Hogar</button>
                <button type="button" disabled={resolving === item.item_id} onClick={() => add(item, "business")}>Agregar a Negocio</button>
                <button type="button" className="pms-discard" disabled={resolving === item.item_id} onClick={() => discard(item)}>Descartar</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {isDash && hidden > 0 && onSeeAll && (
        <button type="button" className="pms-text-btn pms-more" onClick={onSeeAll}>
          Ver {hidden} más en Mis Finanzas →
        </button>
      )}

      {wizardOpen && <ConnectEmailWizard sync={sync} onClose={() => setWizardOpen(false)} />}
    </section>
  );
}
