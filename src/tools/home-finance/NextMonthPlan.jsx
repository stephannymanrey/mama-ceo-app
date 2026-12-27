import { useState } from "react";

/**
 * Plan del próximo mes: reparte lo que espera recibir en orden de prioridad
 * (fijos → cuotas de deudas → día a día) y muestra si alcanza. Con la barra
 * deslizante simula qué pasa si le entra más o menos de lo esperado.
 *
 * expected: total esperado ese mes · fixed: pagos fijos de ese mes
 * debts: [{ id, name, cuota }] · dayToDay: lo que suele gastar en mercado, transporte, hormiga…
 * carry: con cuánto cerraría este mes (puede ser negativo) — solo se muestra como aviso.
 */
export default function NextMonthPlan({ monthLabel, expected = 0, fixed = 0, debts = [], dayToDay = 0, carry = null, money }) {
  const [pct, setPct] = useState(100);
  const income = Math.round((expected * pct) / 100);
  const debtTotal = debts.reduce((s, d) => s + d.cuota, 0);

  // Reparto en orden: lo que alcanza a cubrir cada cosa con lo que queda.
  let left = income;
  const steps = [
    { key: "fixed", label: "Fijos del mes", need: fixed, hint: "Arriendo, colegio, servicios…" },
    { key: "debts", label: "Cuotas de deudas", need: debtTotal, hint: debts.length ? debts.map((d) => d.name).join(", ") : "Sin deudas activas" },
    { key: "day", label: "Día a día", need: dayToDay, hint: "Mercado, transporte, hormiga (lo que sueles gastar)" },
  ].map((s) => {
    const covered = Math.max(0, Math.min(s.need, left));
    left -= covered;
    return { ...s, covered, missing: s.need - covered };
  });
  const totalNeed = steps.reduce((s, x) => s + x.need, 0);
  const rest = income - totalNeed;
  const firstShort = steps.find((s) => s.missing > 0);

  if (expected <= 0) {
    return (
      <div className="hf-plan">
        <p className="hf-empty hf-empty--sm">
          Agrega en <strong>Ingresos esperados</strong> lo que te va a entrar en {monthLabel} (marca “El próximo mes” o “Cada mes”)
          y aquí verás cómo repartirlo para cubrir tus fijos y tus deudas.
        </p>
        <p className="hf-outlook-sub">Necesitarías al menos {money.format(totalNeed)} para cubrir fijos ({money.format(fixed)}), cuotas ({money.format(debtTotal)}) y el día a día ({money.format(dayToDay)}).</p>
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
        {steps.map((s, i) => {
          const pctCovered = s.need > 0 ? Math.round((s.covered / s.need) * 100) : 100;
          return (
            <li key={s.key} className="hf-plan-step">
              <div className="hf-plan-step-top">
                <span className="hf-plan-step-name"><span className="hf-plan-num">{i + 1}</span>{s.label}</span>
                <span className="hf-plan-step-amt">{money.format(s.need)}</span>
              </div>
              <div className="hf-bar hf-bar--sm" aria-hidden="true">
                <div className={`hf-bar-fill${s.missing > 0 ? " hf-plan-bar--short" : " hf-plan-bar--ok"}`} style={{ width: `${pctCovered}%` }} />
              </div>
              <span className={`hf-outlook-sub${s.missing > 0 ? " hf-text-bad" : ""}`}>
                {s.need === 0 ? s.hint : s.missing > 0 ? `Faltan ${money.format(s.missing)} · ${s.hint}` : `Cubierto ✓ · ${s.hint}`}
              </span>
            </li>
          );
        })}
      </ol>

      <p className={`hf-plan-result${rest < 0 ? " hf-plan-result--short" : ""}`}>
        {rest >= 0
          ? <>Te sobran <strong>{money.format(rest)}</strong>. Sugerencia: aparta {money.format(Math.round(rest / 2))} para ahorro{debts.length ? <> y abona el resto a <strong>{debts[0].name}</strong> para salir antes de ella</> : null}.</>
          : <>No alcanza: te faltan <strong>{money.format(-rest)}</strong>{firstShort ? <> desde <strong>{firstShort.label.toLowerCase()}</strong></> : null}. Mira qué pago puedes mover o qué ingreso extra puedes conseguir.</>}
      </p>

      {carry !== null && carry < 0 && (
        <p className="hf-outlook-sub hf-text-bad">Ojo: si este mes cierra como va, arrancas {monthLabel} con {money.format(-carry)} menos. Ese número no está incluido en el plan.</p>
      )}
      {carry !== null && carry > 0 && (
        <p className="hf-outlook-sub">Si este mes cierra como va, te sobran {money.format(carry)} que puedes sumar a {monthLabel}.</p>
      )}
    </div>
  );
}
