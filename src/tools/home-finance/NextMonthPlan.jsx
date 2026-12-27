import { useState } from "react";
import { planMonth } from "./financeHelpers";

/**
 * Plan del próximo mes: con lo que espera recibir, le dice QUÉ HACER, en orden.
 *  1. Lo esencial (arriendo, servicios, mercado, salud, colegio, mascotas): siempre primero.
 *  2. Con lo que queda, las cuotas que alcanza a cubrir (primero las más pequeñas,
 *     para ir cerrando deudas). Las que no alcanzan esperan al mes siguiente, sin alarma.
 *  3. Lo que sobra es para el día a día.
 * Nunca muestra "te faltan millones": nadie salda todo en un mes.
 *
 * essentials: [{ id, name, amount, rank }] · others: [{ id, name, amount, kind: "fijo"|"deuda", remaining? }]
 */
export default function NextMonthPlan({ monthLabel, expected = 0, essentials = [], others = [], money, onTogglePriority }) {
  const [pct, setPct] = useState(100);
  const income = Math.round((expected * pct) / 100);

  const { ess, essTotal, essPaidTotal, essMissing, pay, wait, partial, abonos, payTotal, dayToDay } = planMonth(income, essentials, others);
  // Estrella para marcar una deuda (o pago) como prioritaria desde el mismo plan.
  const star = (o) => onTogglePriority && (
    <button type="button" className={`hf-star${o.priority ? " hf-star--on" : ""}`} aria-pressed={!!o.priority}
      aria-label={o.priority ? `Quitar prioridad a ${o.name}` : `Marcar ${o.name} como prioritaria`}
      title={o.priority ? "Prioritaria" : "Marcar como prioritaria"} onClick={() => onTogglePriority(o)}>{o.priority ? "★" : "☆"}</button>
  );

  if (expected <= 0) {
    return (
      <div className="hf-plan">
        <p className="hf-empty hf-empty--sm">
          Agrega en <strong>Ingresos esperados</strong> lo que te va a entrar en {monthLabel} (elige “El próximo mes” o “Cada mes”)
          y aquí te digo qué pagar primero y qué cuotas alcanzas a cubrir.
        </p>
      </div>
    );
  }

  return (
    <div className="hf-plan">
      <div className="hf-plan-head">
        <div>
          <span className="hf-outlook-lbl">Te va a entrar en {monthLabel}</span>
          <strong className="hf-plan-income">{money.format(income)}</strong>
          {pct !== 100 && <span className="hf-outlook-sub">simulando {pct}% de lo esperado ({money.format(expected)})</span>}
        </div>
        <label className="hf-plan-slider">
          <span className="hf-outlook-sub">¿Y si te entra más o menos?</span>
          <input type="range" min="50" max="150" step="5" value={pct} onChange={(e) => setPct(Number(e.target.value))}
            aria-label="Simular porcentaje del ingreso esperado" aria-valuetext={`${pct}%`} />
          <span className="hf-plan-slider-scale"><span>50%</span><button type="button" className="hf-link" onClick={() => setPct(100)}>100%</button><span>150%</span></span>
        </label>
      </div>

      <ol className="hf-plan-steps">
        <li className="hf-plan-step">
          <div className="hf-plan-step-top">
            <span className="hf-plan-step-name"><span className="hf-plan-num">1</span>Primero, lo esencial</span>
            <span className="hf-plan-step-amt">{money.format(essPaidTotal)}</span>
          </div>
          {ess.length === 0 ? (
            <span className="hf-outlook-sub">Marca como esenciales tus pagos de arriendo, servicios, mercado, salud, colegio o mascotas (toca el nombre del pago fijo).</span>
          ) : (
            <ul className="hf-plan-items">
              {ess.map((e) => (
                <li key={e.id} className={e.ok ? "" : "hf-plan-item--later"}>
                  <span>{e.ok ? "✓" : "•"} {e.name}</span><span>{money.format(e.amount)}</span>
                </li>
              ))}
            </ul>
          )}
          {partial && (
            <span className="hf-outlook-sub">Para <strong>{partial.name}</strong> tienes {money.format(partial.have)} de {money.format(partial.need)}: úsalos ahí.</span>
          )}
          {essMissing.length > 0 && (
            <span className="hf-outlook-sub">Con lo que te entra cubres {ess.length - essMissing.length} de {ess.length}. Para {essMissing.map((e) => e.name).join(", ")} busca un ingreso extra o un acuerdo de pago.</span>
          )}
        </li>

        <li className="hf-plan-step">
          <div className="hf-plan-step-top">
            <span className="hf-plan-step-name"><span className="hf-plan-num">2</span>Cubre estas cuotas</span>
            <span className="hf-plan-step-amt">{money.format(payTotal)}</span>
          </div>
          {pay.length > 0 || abonos.length > 0 ? (
            <ul className="hf-plan-items">
              {pay.map((o) => <li key={`${o.kind}-${o.id}`}><span>{star(o)}✓ {o.name}</span><span>{money.format(o.amount)}</span></li>)}
              {abonos.map((o) => (
                <li key={`${o.kind}-${o.id}`} className="hf-plan-item--abono">
                  <span>{star(o)}➜ {o.name} <span className="hf-outlook-sub">abona aunque sea una parte</span></span>
                  <span>{money.format(o.abono)} <span className="hf-outlook-sub">de {money.format(o.amount)}</span></span>
                </li>
              ))}
            </ul>
          ) : (
            <span className="hf-outlook-sub">{others.length ? "Este mes lo esencial se lleva lo que entra. Las cuotas quedan para cuando entre más." : "No tienes cuotas pendientes. 🎉"}</span>
          )}
          {onTogglePriority && others.length > 0 && (
            <span className="hf-outlook-sub">Toca la ☆ de una deuda para que vaya primero.</span>
          )}
          {wait.length > 0 && (
            <details className="hf-plan-wait">
              <summary>Para el próximo mes ({wait.length})</summary>
              <ul className="hf-plan-items">
                {wait.map((o) => <li key={`${o.kind}-${o.id}`} className="hf-plan-item--later"><span>{star(o)}{o.name}</span><span>{money.format(o.amount)}</span></li>)}
              </ul>
            </details>
          )}
        </li>

        <li className="hf-plan-step">
          <div className="hf-plan-step-top">
            <span className="hf-plan-step-name"><span className="hf-plan-num">3</span>Te queda para el día a día</span>
            <span className="hf-plan-step-amt hf-text-good">{money.format(dayToDay)}</span>
          </div>
          <span className="hf-outlook-sub">Transporte, salidas, gastos pequeños. Si puedes, aparta una parte para ahorro.</span>
        </li>
      </ol>

      <p className="hf-plan-result">
        <strong>Tu plan de {monthLabel}:</strong>{" "}
        {essMissing.length === 0 ? `paga lo esencial (${money.format(essTotal)})` : `paga primero ${ess.filter((e) => e.ok).map((e) => e.name).join(", ") || "lo que más urge"}`}
        {pay.length > 0 ? `, cubre ${pay.length === 1 ? "la cuota de" : `${pay.length} cuotas:`} ${pay.map((o) => o.name).join(", ")}` : ""}
        {abonos.length > 0 ? `, y abona ${abonos.map((o) => `${money.format(o.abono)} a ${o.name}`).join(", ")}` : ""}
        {dayToDay > 0 ? ` y usa ${money.format(dayToDay)} para el día a día.` : "."}
      </p>
    </div>
  );
}
