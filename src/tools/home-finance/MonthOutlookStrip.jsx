import { useState } from "react";

/**
 * Fila pequeña debajo de "Mi mes": lo que espero que entre, lo fijo del mes y
 * cuánto voy a gastar en total (lo gastado + lo fijo que falta por pagar).
 *
 * expected: [{ id, name, amount, month }] — month null = cada mes; "2026-12" = solo ese mes.
 * Los ingresos esperados son un plan: no cuentan como dinero recibido.
 */
export default function MonthOutlookStrip({ expected = [], monthKey, money, fixedTotal = 0, fixedPending = 0, spent = 0, realIncome = 0, onChangeExpected }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", amount: "", onlyThisMonth: true });

  const monthItems = expected.filter((e) => !e.month || e.month === monthKey);
  const expectedTotal = monthItems.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const projected = spent + fixedPending;
  const base = expectedTotal > 0 ? expectedTotal : realIncome;
  const left = base - projected;

  const add = (e) => {
    e.preventDefault();
    const amount = Number(String(form.amount).replace(/[^\d.]/g, ""));
    if (!form.name.trim() || !amount) return;
    onChangeExpected([...expected, { id: Date.now(), name: form.name.trim().slice(0, 60), amount, month: form.onlyThisMonth ? monthKey : null }]);
    setForm({ name: "", amount: "", onlyThisMonth: form.onlyThisMonth });
  };
  const remove = (id) => onChangeExpected(expected.filter((x) => x.id !== id));

  return (
    <div className="hf-outlook">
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
        <p className={`hf-outlook-note${left < 0 ? " hf-text-bad" : ""}`}>
          {left >= 0
            ? `Si todo sale así, te quedan ${money.format(left)} este mes.`
            : `Ojo: vas a gastar ${money.format(-left)} más de lo que ${expectedTotal > 0 ? "esperas recibir" : "te ha entrado"}.`}
        </p>
      )}

      {open && (
        <div className="hf-outlook-edit">
          <p className="hf-label">Lo que sé que me va a entrar</p>
          {monthItems.length > 0 && (
            <ul className="hf-outlook-list">
              {monthItems.map((e) => (
                <li key={e.id}>
                  <span>{e.name} <span className="hf-outlook-sub">· {e.month ? "solo este mes" : "cada mes"}</span></span>
                  <strong>{money.format(e.amount)}</strong>
                  <button type="button" className="hf-del" onClick={() => remove(e.id)} aria-label={`Quitar ${e.name}`}>×</button>
                </li>
              ))}
            </ul>
          )}
          <form className="hf-newcat" onSubmit={add}>
            <input className="hf-newcat-name" value={form.name} maxLength={60} placeholder="Ej: Sueldo, Cliente Laura, Ventas"
              aria-label="Nombre del ingreso" onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
            <input className="hf-outlook-amt" inputMode="numeric" value={form.amount} placeholder="$ 0" aria-label="Monto"
              onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value.replace(/[^\d]/g, "") }))} />
            <label className="hf-outlook-check">
              <input type="checkbox" checked={form.onlyThisMonth} onChange={(e) => setForm((f) => ({ ...f, onlyThisMonth: e.target.checked }))} />
              Solo este mes
            </label>
            <button type="submit" className="hf-btn hf-btn--green" disabled={!form.name.trim() || !Number(form.amount)}>Agregar</button>
          </form>
          <p className="hf-outlook-sub">Es tu plan: no se suma a lo que ya te entró. Cuando llegue, regístralo como ingreso.</p>
        </div>
      )}
    </div>
  );
}
