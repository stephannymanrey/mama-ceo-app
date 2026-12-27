import { useState } from "react";
import { ANT_KINDS, SOURCE_LABEL } from "../home-finance/financeHelpers";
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
 */
export default function PendingMovementsPanel({ sync, money, currency, budgetCats = [], onConfirmToHome, onConfirmToBusiness }) {
  const [wizardOpen, setWizardOpen] = useState(false);
  const [resolving, setResolving] = useState(null);
  const [error, setError] = useState("");
  const [showBanks, setShowBanks] = useState(false);

  if (!sync?.active || !sync.loaded) return null;
  const { pending, trusted, gmailConfirm, connected } = sync;

  const fmt = (n) => (money ? money.format(n) : `${currency} ${Number(n || 0).toFixed(2)}`);

  const add = async (item, destination) => {
    setResolving(item.item_id);
    setError("");
    // onConfirmTo* devuelve false si el plan bloqueó la creación: se queda en la bandeja.
    const created = destination === "home" ? onConfirmToHome?.(item) !== false : onConfirmToBusiness?.(item) !== false;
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

  // "Sí, es mi banco": confía en el dominio y agrega este y los demás verificados del mismo banco.
  const trustBank = async (item) => {
    setResolving(item.item_id);
    setError("");
    const res = await sync.trust(item.bankDomain);
    if (res.error) { setError(res.error); setResolving(null); return; }
    const same = pending.filter((p) => p.verified && p.bankDomain === item.bankDomain && !p._dup);
    for (const p of same) {
      // secuencial a propósito: cada movimiento usa un id basado en Date.now()
      if (onConfirmToHome?.(p) !== false) await sync.resolve(p, true);
    }
    setResolving(null);
  };

  const describeClass = (item) => {
    if (item.type === "income") return null;
    const cat = budgetCats.find((c) => c.key === item.category);
    const ant = item.antKind ? ANT_KINDS.find((k) => k.key === item.antKind) : null;
    return [ant && `🐜 Hormiga · ${ant.label}`, cat && `${cat.emoji} ${cat.label}`].filter(Boolean).join(" · ") || null;
  };

  const Head = ({ item }) => (
    <>
      <div className="pms-item-info">
        <span className={`pms-badge pms-badge--${item.type}`}>{item.type === "income" ? "Entró" : "Salió"}</span>
        <span className="pms-item-amount">{fmt(item.amount)}</span>
        <span className="pms-item-desc">{item.description}</span>
        {item.date && <span className="pms-item-date">{item.date.slice(8, 10)}/{item.date.slice(5, 7)}</span>}
      </div>
      {describeClass(item) && <p className="pms-item-class">{describeClass(item)}</p>}
    </>
  );

  const dupItems = pending.filter((p) => p._dup);
  const askBank = pending.filter((p) => !p._dup && p.verified && p.bankDomain && !trusted.includes(p.bankDomain));
  const askBankFirst = [...new Map(askBank.map((p) => [p.bankDomain, p])).values()];
  const others = pending.filter((p) => !p._dup && !askBank.includes(p));

  return (
    <section className="pms-panel" aria-labelledby="pms-title">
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

      {error && <p className="pms-error" role="alert">{error}</p>}

      {gmailConfirm && !wizardOpen && (
        <div className="pms-code-banner">
          <span>Gmail te mandó un código para confirmar el reenvío{gmailConfirm.code ? `: ${gmailConfirm.code}` : ""}.</span>
          <button type="button" className="pms-text-btn" onClick={() => setWizardOpen(true)}>Ver cómo confirmarlo</button>
        </div>
      )}

      {connected && (
        <div className="pms-banks">
          <button type="button" className="pms-text-btn" aria-expanded={showBanks} onClick={() => setShowBanks((v) => !v)}>
            {trusted.length === 1 ? "1 banco de confianza" : `${trusted.length} bancos de confianza`} {showBanks ? "▲" : "▼"}
          </button>
          {showBanks && (
            <ul className="pms-bank-list">
              {trusted.map((d) => (
                <li key={d}><span>{d}</span>
                  <button type="button" className="pms-text-btn" onClick={() => sync.untrust(d)} aria-label={`Dejar de confiar en ${d}`}>Quitar</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {askBankFirst.length > 0 && (
        <div className="pms-list">
          {askBankFirst.map((item) => {
            const count = askBank.filter((p) => p.bankDomain === item.bankDomain).length;
            return (
              <div key={item.item_id} className="pms-item pms-item--ask">
                <p className="pms-ask">¿Este correo es de <strong>tu banco</strong>? <span className="pms-domain">{item.bankDomain}</span></p>
                <Head item={item} />
                {count > 1 && <p className="pms-item-source">y {count - 1} movimiento{count > 2 ? "s" : ""} más de este banco</p>}
                <div className="pms-item-actions">
                  <button type="button" className="pms-yes" disabled={resolving === item.item_id} onClick={() => trustBank(item)}>Sí, es mi banco</button>
                  <button type="button" disabled={resolving === item.item_id} onClick={() => discard(item)}>No es mío</button>
                </div>
                <p className="pms-item-source">Si dices que sí, lo que llegue de {item.bankDomain} entra solo de ahora en adelante.</p>
              </div>
            );
          })}
        </div>
      )}

      {dupItems.length > 0 && (
        <div className="pms-list">
          {dupItems.map((item) => (
            <div key={item.item_id} className="pms-item pms-item--dup">
              <p className="pms-ask">¿Es el mismo que ya registraste?</p>
              <Head item={item} />
              <p className="pms-item-source">
                Ya tienes "{item._dup.description}" por {fmt(item._dup.amount)}
                {item._dup.source ? ` · ${SOURCE_LABEL[item._dup.source] || ""}` : ""}
              </p>
              <div className="pms-item-actions">
                <button type="button" className="pms-yes" disabled={resolving === item.item_id} onClick={() => discard(item)}>Sí, es el mismo</button>
                <button type="button" disabled={resolving === item.item_id} onClick={() => add(item, "home")}>No, agrégalo</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {others.length > 0 && (
        <div className="pms-list">
          {others.map((item) => (
            <div key={item.item_id} className="pms-item">
              <Head item={item} />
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

      {wizardOpen && <ConnectEmailWizard sync={sync} onClose={() => setWizardOpen(false)} />}
    </section>
  );
}
