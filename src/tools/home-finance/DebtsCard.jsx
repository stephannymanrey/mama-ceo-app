import { useState } from "react";
import { monthsToPayoff, addMonthsLabel } from "./financeHelpers";

/**
 * Deudas del hogar. Muestra el camino a cero deudas, ordena según la
 * estrategia elegida (bola de nieve: menor saldo primero / avalancha: mayor
 * interés primero) y marca cuál atacar primero. Cuota, tasa y día de pago
 * son opcionales: si la usuaria los llena, calculamos cuándo queda libre.
 */
export default function DebtsCard({ debts, abonos, money, onAdd, onEdit, onDelete, onAbono, onTogglePriority }) {
  const [strategy, setStrategy] = useState("snowball");
  const [showPaid, setShowPaid] = useState(false);

  const enriched = debts.map((d) => {
    const remaining = Math.max(0, d.total - d.paid);
    const pct = d.total > 0 ? Math.min(100, Math.round((d.paid / d.total) * 100)) : 0;
    const months = monthsToPayoff(remaining, Number(d.monthlyPayment) || 0, Number(d.rate) || 0);
    const history = abonos.filter((a) => String(a.linkedDebtId) === String(d.id))
      .sort((a, b) => (b.dueDate || "").localeCompare(a.dueDate || ""));
    return { ...d, remaining, pct, months, lastAbono: history[0] || null };
  });
  const active = enriched.filter((d) => d.remaining > 0);
  const paidOff = enriched.filter((d) => d.remaining <= 0);
  const hasRates = active.some((d) => Number(d.rate) > 0);
  const effectiveStrategy = strategy === "avalanche" && !hasRates ? "snowball" : strategy;
  // Las prioritarias (⭐) van arriba; entre ellas y entre las demás, según la estrategia.
  active.sort((a, b) => (b.priority ? 1 : 0) - (a.priority ? 1 : 0) || (effectiveStrategy === "avalanche"
    ? (Number(b.rate) || 0) - (Number(a.rate) || 0) || a.remaining - b.remaining
    : a.remaining - b.remaining));

  const totalDebt = enriched.reduce((s, d) => s + d.total, 0);
  const totalPaid = enriched.reduce((s, d) => s + Math.min(d.paid, d.total), 0);
  const totalRemaining = totalDebt - totalPaid;
  const freePct = totalDebt > 0 ? Math.round((totalPaid / totalDebt) * 100) : 0;
  const monthlyLoad = active.reduce((s, d) => s + (Number(d.monthlyPayment) || 0), 0);
  const knownMonths = active.map((d) => d.months);
  const freeInMonths = active.length > 0 && knownMonths.every((m) => m !== null && m !== undefined) ? Math.max(...knownMonths) : null;

  const confirmDelete = (d) => {
    if (window.confirm(`¿Eliminar la deuda "${d.name}"? Los abonos ya registrados se conservan en tus movimientos.`)) onDelete(d);
  };

  return (
    <section className="card hf-card" aria-labelledby="hf-debts-title">
      <header className="hf-card-head">
        <div>
          <h3 id="hf-debts-title" className="hf-card-title">Mis deudas</h3>
          <p className="hf-card-sub">{active.length > 0 ? "Tu camino a cero deudas" : "Lleva el control de lo que debes"}</p>
        </div>
        <button type="button" className="hf-btn hf-btn--outline" onClick={onAdd}>+ Deuda</button>
      </header>

      {debts.length === 0 ? (
        <p className="hf-empty">Agrega tarjetas, préstamos o lo que le debas a alguien. Con la cuota y la tasa te digo en qué mes quedas libre.</p>
      ) : (
        <>
          <div className="hf-debt-summary">
            <div className="hf-debt-summary-main">
              <span className="hf-stat-label">Me falta pagar</span>
              <span className="hf-debt-big">{money.format(totalRemaining)}</span>
              <span className="hf-stat-sub">
                Ya pagaste {money.format(totalPaid)} de {money.format(totalDebt)}
                {monthlyLoad > 0 && <> · cuotas {money.format(monthlyLoad)}/mes</>}
              </span>
            </div>
            <div className="hf-ring" style={{ "--p": freePct }} role="img" aria-label={`${freePct}% pagado`}>
              <span>{freePct}%</span>
            </div>
          </div>
          {freeInMonths !== null && freeInMonths > 0 && (
            <p className="hf-tip">🎯 Con tus cuotas actuales quedas libre de deudas en <strong>{addMonthsLabel(freeInMonths)}</strong> ({freeInMonths} {freeInMonths === 1 ? "mes" : "meses"}).</p>
          )}

          {active.length > 1 && (
            <div className="hf-strategy">
              <span className="hf-label">¿Cuál pago primero?</span>
              <div className="hf-seg" role="group" aria-label="Estrategia de pago">
                <button type="button" className={effectiveStrategy === "snowball" ? "hf-seg-on" : ""} onClick={() => setStrategy("snowball")}>❄️ Bola de nieve</button>
                <button type="button" className={effectiveStrategy === "avalanche" ? "hf-seg-on" : ""} disabled={!hasRates}
                  title={hasRates ? "" : "Agrega la tasa de interés de tus deudas para usar esta estrategia"}
                  onClick={() => setStrategy("avalanche")}>🏔️ Avalancha</button>
              </div>
              <p className="hf-hint">{effectiveStrategy === "snowball"
                ? "Paga el mínimo en todas y todo lo extra a la más pequeña. Ver una deuda cerrada motiva."
                : "Paga el mínimo en todas y todo lo extra a la de mayor interés. Pagas menos intereses en total."}</p>
            </div>
          )}

          <ul className="hf-debt-list">
            {active.map((d, idx) => (
              <li key={d.id} className={`hf-debt${idx === 0 && active.length > 1 ? " hf-debt--focus" : ""}`}>
                <div className="hf-debt-top">
                  {onTogglePriority && (
                    <button type="button" className={`hf-star${d.priority ? " hf-star--on" : ""}`} aria-pressed={!!d.priority}
                      aria-label={d.priority ? `Quitar prioridad a ${d.name}` : `Marcar ${d.name} como prioritaria`}
                      title={d.priority ? "Prioritaria: va primero en tu plan" : "Marcar como prioritaria"} onClick={() => onTogglePriority(d)}>{d.priority ? "★" : "☆"}</button>
                  )}
                  <button type="button" className="hf-debt-name" onClick={() => onEdit(d)} aria-label={`Editar ${d.name}`}>
                    {d.name} <span aria-hidden="true" className="hf-muted">✎</span>
                  </button>
                  {idx === 0 && active.length > 1 && <span className="hf-chip hf-chip--focus">🎯 Atacar primero</span>}
                </div>
                <div className="hf-debt-amounts">
                  <span className="hf-debt-remaining">{money.format(d.remaining)}</span>
                  <span className="hf-muted">de {money.format(d.total)}</span>
                </div>
                <div className="hf-bar"><div className="hf-bar-fill hf-bar-fill--debt" style={{ width: `${d.pct}%` }} /></div>
                <div className="hf-chips">
                  <span className="hf-chip">{d.pct}% pagado</span>
                  {Number(d.monthlyPayment) > 0 && <span className="hf-chip">Cuota {money.format(d.monthlyPayment)}</span>}
                  {Number(d.rate) > 0 && <span className="hf-chip">{d.rate}% mensual</span>}
                  {Number(d.payDay) > 0 && <span className="hf-chip">Paga el día {d.payDay}</span>}
                  {d.months === null && Number(d.monthlyPayment) > 0 && <span className="hf-chip hf-chip--bad">La cuota no cubre los intereses</span>}
                  {d.months > 0 && <span className="hf-chip hf-chip--good">Libre en {addMonthsLabel(d.months)}</span>}
                </div>
                <div className="hf-debt-foot">
                  <span className="hf-muted hf-debt-last">
                    {d.lastAbono ? `Último abono: ${money.format(d.lastAbono.amount)} el ${d.lastAbono.dueDate?.slice(8, 10)}/${d.lastAbono.dueDate?.slice(5, 7)}` : "Sin abonos registrados aún"}
                  </span>
                  <div className="hf-debt-actions">
                    <button type="button" className="hf-del" onClick={() => confirmDelete(d)} aria-label={`Eliminar deuda ${d.name}`}>×</button>
                    <button type="button" className="hf-btn hf-btn--accent hf-btn--sm" onClick={() => onAbono(d)}>+ Abono</button>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          {paidOff.length > 0 && (
            <div className="hf-subsection">
              <button type="button" className="hf-link" onClick={() => setShowPaid((v) => !v)} aria-expanded={showPaid}>
                🎉 {paidOff.length} {paidOff.length === 1 ? "deuda pagada" : "deudas pagadas"} {showPaid ? "▲" : "▼"}
              </button>
              {showPaid && (
                <ul className="hf-mov-list">
                  {paidOff.map((d) => (
                    <li key={d.id} className="hf-mov">
                      <span className="hf-mov-ico" aria-hidden="true">✅</span>
                      <div className="hf-mov-info"><span className="hf-mov-desc">{d.name}</span></div>
                      <span className="hf-mov-amt hf-text-good">{money.format(d.total)}</span>
                      <button type="button" className="hf-del" onClick={() => confirmDelete(d)} aria-label={`Eliminar deuda ${d.name}`}>×</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
