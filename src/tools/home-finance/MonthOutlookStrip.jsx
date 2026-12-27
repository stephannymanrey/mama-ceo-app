import { useState } from "react";
import NextMonthPlan from "./NextMonthPlan";

const MONTHS_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const nextMonthOf = (monthKey) => {
  const [y, m] = monthKey.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};
const WHEN = [
  { key: "this", label: "Este mes" },
  { key: "next", label: "El próximo mes" },
  { key: "months", label: "Elegir meses" },
  { key: "every", label: "Cada mes" },
];
const addMonths = (monthKey, n) => {
  const [y, m] = monthKey.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
};
let idSeq = 0;
const makeId = () => new Date().getTime() * 100 + (idSeq++ % 100);
const monthName = (key) => MONTHS_ES[Number(key.slice(5, 7)) - 1];
const monthLong = (key) => `${monthName(key)} ${key.slice(0, 4)}`;

/**
 * Fila pequeña debajo de "Mi mes": lo que espero que entre, lo fijo del mes y
 * cuánto voy a gastar en total (lo gastado + lo fijo que falta por pagar).
 *
 * expected: [{ id, name, amount, month }] — month null = cada mes; "2026-12" = solo ese mes.
 * Los ingresos esperados son un plan: no cuentan como dinero recibido.
 */
export default function MonthOutlookStrip({ expected = [], monthKey, money, fixedTotal = 0, fixedPending = 0, fixedLaterCount = 0, spent = 0, realIncome = 0, onChangeExpected,
  planEssentials = [], planOthers = [], planFor, onTogglePriority }) {
  const [view, setView] = useState("this");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", amount: "", when: "this", months: [] });
  const nextKey = nextMonthOf(monthKey);
  // Los próximos 12 meses (desde el siguiente) para elegir varios a la vez.
  const pickMonths = Array.from({ length: 12 }, (_, i) => addMonths(monthKey, i + 1));

  const monthItems = expected.filter((e) => !e.month || e.month === monthKey);
  // En la lista se ven este mes, cada mes y los meses que vienen (todavía no suman), agrupados.
  const futureKeys = [...new Set(expected.filter((e) => e.month && e.month > monthKey).map((e) => e.month))].sort();
  const groups = [
    { key: "every", label: "Cada mes", items: expected.filter((e) => !e.month) },
    { key: monthKey, label: `Este mes · ${monthName(monthKey)}`, items: expected.filter((e) => e.month === monthKey) },
    ...futureKeys.map((k) => ({ key: k, label: monthLong(k), future: true, items: expected.filter((e) => e.month === k) })),
  ].filter((g) => g.items.length > 0);
  const everyTotal = expected.filter((e) => !e.month).reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const yearTotal = pickMonths.reduce((s, k) => s + everyTotal + expected.filter((e) => e.month === k).reduce((a, e) => a + (Number(e.amount) || 0), 0), 0);
  const expectedTotal = monthItems.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const projected = spent + fixedPending;
  const base = expectedTotal > 0 ? expectedTotal : realIncome;
  const left = base - projected;
  const nextLabel = MONTHS_ES[Number(nextKey.slice(5, 7)) - 1];

  const add = (e) => {
    e.preventDefault();
    const amount = Number(String(form.amount).replace(/[^\d.]/g, ""));
    if (!form.name.trim() || !amount) return;
    const name = form.name.trim().slice(0, 60);
    if (form.when === "months") {
      if (!form.months.length) return;
            onChangeExpected([...expected, ...[...form.months].sort().map((month) => ({ id: makeId(), name, amount, month }))]);
    } else {
      const month = form.when === "this" ? monthKey : form.when === "next" ? nextKey : null;
      onChangeExpected([...expected, { id: makeId(), name, amount, month }]);
    }
    setForm({ name: "", amount: "", when: form.when, months: form.months });
  };
  const remove = (id) => onChangeExpected(expected.filter((x) => x.id !== id));
  const toggleMonth = (k) => setForm((f) => ({ ...f, months: f.months.includes(k) ? f.months.filter((x) => x !== k) : [...f.months, k] }));
  const allPicked = pickMonths.every((k) => form.months.includes(k));
  const viewPlan = view === "this" || view === nextKey || !planFor
    ? { essentials: planEssentials, others: planOthers }
    : planFor(view, Math.max(1, pickMonths.indexOf(view) + 1));
  const viewExpected = expected.filter((e) => !e.month || e.month === view).reduce((s, e) => s + (Number(e.amount) || 0), 0);

  return (
    <div className="hf-outlook">
      <div className="hf-seg hf-outlook-tabs" role="tablist" aria-label="Ver este mes o el plan de un mes que viene">
        <button type="button" role="tab" aria-selected={view === "this"} className={view === "this" ? "hf-seg-on" : ""} onClick={() => setView("this")}>Este mes</button>
        {pickMonths.map((k, i) => (
          <button key={k} type="button" role="tab" aria-selected={view === k} className={view === k ? "hf-seg-on" : ""} onClick={() => setView(k)}>
            {i === 0 ? `Plan de ${monthName(k)}` : `${monthName(k)}${k.slice(0, 4) !== nextKey.slice(0, 4) ? ` ${k.slice(2, 4)}` : ""}`}
          </button>
        ))}
      </div>

      {view !== "this" ? (
        <>
          <NextMonthPlan key={view} monthLabel={monthName(view)} expected={viewExpected} essentials={viewPlan.essentials} others={viewPlan.others} money={money} onTogglePriority={onTogglePriority} />
          <button type="button" className="hf-link hf-plan-edit" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
            {open ? "Cerrar" : "✎ Editar ingresos esperados"}
          </button>
        </>
      ) : (
      <>
      <div className="hf-outlook-row">
        <button type="button" className="hf-outlook-cell hf-outlook-cell--btn" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <span className="hf-outlook-lbl">Ingresos esperados ✎</span>
          <strong className="hf-text-good">{money.format(expectedTotal)}</strong>
          <span className="hf-outlook-sub">{monthItems.length ? `${monthItems.length} ${monthItems.length === 1 ? "ingreso" : "ingresos"}` : "Toca para agregar"}</span>
        </button>
        <div className="hf-outlook-cell">
          <span className="hf-outlook-lbl">Fijos del mes</span>
          <strong>{money.format(fixedTotal)}</strong>
          <span className="hf-outlook-sub">{fixedPending > 0 ? `faltan ${money.format(fixedPending)}` : fixedTotal === 0 && fixedLaterCount > 0 ? `empiezan en ${nextLabel}` : fixedTotal === 0 ? "sin pagos este mes" : "todo pagado"}</span>
        </div>
        <div className="hf-outlook-cell">
          <span className="hf-outlook-lbl">Gasto total del mes</span>
          <strong>{money.format(projected)}</strong>
          <span className="hf-outlook-sub">gastado + fijos que faltan</span>
        </div>
      </div>
      {(base > 0 || projected > 0) && (
        <p className="hf-outlook-note">
          {left >= 0
            ? `Si todo sale así, te quedan ${money.format(left)} este mes.`
            : `Este mes salió un poco más de lo que entró; es normal en meses de fin de año. Mira el plan de ${nextLabel}: ahí te digo qué cubrir primero.`}
        </p>
      )}

      </>
      )}

      {open && (
        <div className="hf-outlook-edit">
          <p className="hf-label">Lo que sé que me va a entrar</p>
          {groups.map((g) => (
            <div key={g.key} className="hf-outlook-group">
              <p className="hf-outlook-group-lbl">
                <span>{g.label}</span>
                <span>{money.format(g.items.reduce((s, e) => s + (Number(e.amount) || 0), 0))}</span>
              </p>
              <ul className="hf-outlook-list">
                {g.items.map((e) => (
                  <li key={e.id} className={g.future ? "hf-outlook-next" : ""}>
                    <span>{e.name}</span>
                    <strong>{money.format(e.amount)}</strong>
                    <button type="button" className="hf-del" onClick={() => remove(e.id)} aria-label={`Quitar ${e.name} de ${g.label}`}>×</button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {yearTotal > 0 && (
            <p className="hf-outlook-year">En los próximos 12 meses esperas <strong>{money.format(yearTotal)}</strong>.</p>
          )}
          <form className="hf-newcat" onSubmit={add}>
            <input className="hf-newcat-name" value={form.name} maxLength={60} placeholder="Ej: Sueldo, Cliente Laura, Ventas"
              aria-label="Nombre del ingreso" onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
            <input className="hf-outlook-amt" inputMode="numeric" value={form.amount ? Number(form.amount).toLocaleString("es-CO") : ""} placeholder="$ 0" aria-label="Monto"
              onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value.replace(/[^\d]/g, "").slice(0, 12) }))} />
            <div className="hf-seg hf-seg--wrap" role="group" aria-label="¿Cuándo te entra?">
              {WHEN.map((w) => (
                <button key={w.key} type="button" aria-pressed={form.when === w.key} className={form.when === w.key ? "hf-seg-on hf-seg-on--in" : ""}
                  onClick={() => setForm((f) => ({ ...f, when: w.key }))}>{w.label}</button>
              ))}
            </div>
            {form.when === "months" && (
              <div className="hf-outlook-months" role="group" aria-label="¿En qué meses te entra?">
                <button type="button" className="hf-link" onClick={() => setForm((f) => ({ ...f, months: allPicked ? [] : [...pickMonths] }))}>
                  {allPicked ? "Quitar todos" : "Todo el año"}
                </button>
                {pickMonths.map((k) => (
                  <button key={k} type="button" aria-pressed={form.months.includes(k)} className={`hf-month-pick${form.months.includes(k) ? " hf-month-pick--on" : ""}`}
                    onClick={() => toggleMonth(k)}>{monthName(k).slice(0, 3)}{k.slice(0, 4) !== monthKey.slice(0, 4) ? ` ${k.slice(2, 4)}` : ""}</button>
                ))}
              </div>
            )}
            <button type="submit" className="hf-btn hf-btn--green" disabled={!form.name.trim() || !Number(form.amount) || (form.when === "months" && !form.months.length)}>
              {form.when === "months" && form.months.length > 1 ? `Agregar en ${form.months.length} meses` : "Agregar"}
            </button>
          </form>
          <p className="hf-outlook-sub">Es tu plan: no se suma a lo que ya te entró. Lo de otros meses empieza a contar cuando llegue ese mes.</p>
        </div>
      )}
    </div>
  );
}
