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
  { key: "every", label: "Cada mes" },
];

/**
 * Fila pequeña debajo de "Mi mes": lo que espero que entre, lo fijo del mes y
 * cuánto voy a gastar en total (lo gastado + lo fijo que falta por pagar).
 *
 * expected: [{ id, name, amount, month }] — month null = cada mes; "2026-12" = solo ese mes.
 * Los ingresos esperados son un plan: no cuentan como dinero recibido.
 */
export default function MonthOutlookStrip({ expected = [], monthKey, money, fixedTotal = 0, fixedPending = 0, spent = 0, realIncome = 0, onChangeExpected,
  planEssentials = [], planOthers = [], onTogglePriority }) {
  const [view, setView] = useState("this");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", amount: "", when: "this" });
  const nextKey = nextMonthOf(monthKey);

  const monthItems = expected.filter((e) => !e.month || e.month === monthKey);
  // En la lista también se ven los del próximo mes (todavía no suman).
  const listItems = expected.filter((e) => !e.month || e.month === monthKey || e.month === nextKey);
  const expectedTotal = monthItems.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const projected = spent + fixedPending;
  const base = expectedTotal > 0 ? expectedTotal : realIncome;
  const left = base - projected;
  const nextLabel = MONTHS_ES[Number(nextKey.slice(5, 7)) - 1];
  const nextExpected = expected.filter((e) => !e.month || e.month === nextKey).reduce((s, e) => s + (Number(e.amount) || 0), 0);

  const add = (e) => {
    e.preventDefault();
    const amount = Number(String(form.amount).replace(/[^\d.]/g, ""));
    if (!form.name.trim() || !amount) return;
    const month = form.when === "this" ? monthKey : form.when === "next" ? nextKey : null;
    onChangeExpected([...expected, { id: Date.now(), name: form.name.trim().slice(0, 60), amount, month }]);
    setForm({ name: "", amount: "", when: form.when });
  };
  const remove = (id) => onChangeExpected(expected.filter((x) => x.id !== id));

  return (
    <div className="hf-outlook">
      <div className="hf-seg hf-outlook-tabs" role="tablist" aria-label="Ver este mes o el próximo">
        <button type="button" role="tab" aria-selected={view === "this"} className={view === "this" ? "hf-seg-on" : ""} onClick={() => setView("this")}>Este mes</button>
        <button type="button" role="tab" aria-selected={view === "next"} className={view === "next" ? "hf-seg-on" : ""} onClick={() => setView("next")}>
          Plan de {nextLabel}
        </button>
      </div>

      {view === "next" ? (
        <>
          <NextMonthPlan monthLabel={nextLabel} expected={nextExpected} essentials={planEssentials} others={planOthers} money={money} onTogglePriority={onTogglePriority} />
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
          <span className="hf-outlook-sub">{fixedPending > 0 ? `faltan ${money.format(fixedPending)}` : "todo pagado"}</span>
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
            : `Este mes los gastos van ${money.format(-left)} por encima de lo que ${expectedTotal > 0 ? "esperas recibir" : "te ha entrado"}. En el plan del próximo mes te digo qué pagar primero.`}
        </p>
      )}

      </>
      )}

      {open && (
        <div className="hf-outlook-edit">
          <p className="hf-label">Lo que sé que me va a entrar</p>
          {listItems.length > 0 && (
            <ul className="hf-outlook-list">
              {listItems.map((e) => (
                <li key={e.id} className={e.month === nextKey ? "hf-outlook-next" : ""}>
                  <span>{e.name} <span className="hf-outlook-sub">· {!e.month ? "cada mes" : e.month === nextKey ? "próximo mes" : "este mes"}</span></span>
                  <strong>{money.format(e.amount)}</strong>
                  <button type="button" className="hf-del" onClick={() => remove(e.id)} aria-label={`Quitar ${e.name}`}>×</button>
                </li>
              ))}
            </ul>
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
            <button type="submit" className="hf-btn hf-btn--green" disabled={!form.name.trim() || !Number(form.amount)}>Agregar</button>
          </form>
          <p className="hf-outlook-sub">Es tu plan: no se suma a lo que ya te entró. Lo del próximo mes empieza a contar cuando llegue ese mes.</p>
        </div>
      )}
    </div>
  );
}
