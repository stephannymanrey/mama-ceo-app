/**
 * "Presupuesto del mes": el presupuesto planeado (suma de categorías) se va
 * llenando con cada ingreso registrado — manual, dictado o por correo.
 * El llenado es en cascada en el orden de las categorías (primero Hogar,
 * Mercado, Familia… lo esencial), para que la usuaria vea qué ya está
 * cubierto y qué todavía depende de ingresos que no han llegado.
 */
const SOURCE_ICON = { voz: "🎙️", correo: "📧" };

export default function BudgetFundingCard({ budgetCats, incomes, money, onAddIncome, onDictate, onDeleteIncome }) {
  const totalIncome = incomes.reduce((s, i) => s + i.amount, 0);
  const planned = budgetCats.filter((c) => c.budget > 0);
  const totalBudget = planned.reduce((s, c) => s + c.budget, 0);
  const pct = totalBudget > 0 ? Math.min(100, Math.round((totalIncome / totalBudget) * 100)) : 0;
  const missing = Math.max(0, totalBudget - totalIncome);
  const surplus = Math.max(0, totalIncome - totalBudget);

  // Cascada: cada categoría recibe lo que quede después de cubrir las anteriores.
  const rows = planned.map((c, i) => {
    const before = planned.slice(0, i).reduce((s, x) => s + x.budget, 0);
    const covered = Math.min(c.budget, Math.max(0, totalIncome - before));
    return { ...c, covered, full: covered >= c.budget };
  });

  const sorted = [...incomes].sort((a, b) => (b.dueDate || "").localeCompare(a.dueDate || "") || b.id - a.id);

  return (
    <section className="card hf-card" aria-labelledby="hf-funding-title">
      <header className="hf-card-head">
        <div>
          <h3 id="hf-funding-title" className="hf-card-title">Presupuesto del mes</h3>
          <p className="hf-card-sub">Se va llenando con cada ingreso que registras</p>
        </div>
        <div className="hf-head-actions">
          <button type="button" className="hf-icon-btn" onClick={onDictate} aria-label="Dictar ingreso por voz" title="Dictar por voz">🎙️</button>
          <button type="button" className="hf-btn hf-btn--green" onClick={onAddIncome}>+ Ingreso</button>
        </div>
      </header>

      {totalBudget > 0 ? (
        <>
          <div className="hf-tank" role="img" aria-label={`Presupuesto cubierto al ${pct}%`}>
            <div className="hf-tank-fill" style={{ width: `${pct}%` }} />
            <span className="hf-tank-label">{pct}% cubierto</span>
          </div>
          <div className="hf-tank-legend">
            <span><strong>{money.format(Math.min(totalIncome, totalBudget))}</strong> de {money.format(totalBudget)}</span>
            {missing > 0
              ? <span className="hf-text-warn">Faltan {money.format(missing)}</span>
              : <span className="hf-text-good">¡Cubierto! {surplus > 0 && `Sobran ${money.format(surplus)}`}</span>}
          </div>

          <ul className="hf-fund-list">
            {rows.map((c) => {
              const p = Math.round((c.covered / c.budget) * 100);
              return (
                <li key={c.key} className="hf-fund-row">
                  <span className="hf-fund-name"><span aria-hidden="true">{c.emoji}</span> {c.label}</span>
                  <div className="hf-bar hf-bar--sm"><div className="hf-bar-fill" style={{ width: `${p}%`, background: c.color }} /></div>
                  <span className={`hf-fund-state${c.full ? " hf-text-good" : ""}`}>
                    {c.full ? "✓ Cubierto" : `${money.format(c.covered)} / ${money.format(c.budget)}`}
                  </span>
                </li>
              );
            })}
          </ul>
          {surplus > 0 && <p className="hf-tip">💡 Te sobran {money.format(surplus)} sobre tu presupuesto: muévelos a Ahorro o a abonar una deuda.</p>}
        </>
      ) : (
        <p className="hf-empty">Toca una categoría arriba y fija cuánto quieres gastar en ella. Aquí verás cómo tus ingresos van cubriendo ese presupuesto.</p>
      )}

      <div className="hf-subsection">
        <div className="hf-subsection-head">
          <p className="hf-label">Ingresos de este mes</p>
          <span className="hf-subsection-total hf-text-good">{money.format(totalIncome)}</span>
        </div>
        {sorted.length === 0 ? (
          <p className="hf-empty hf-empty--sm">Aún no registras ingresos este mes. Díctaselos a Abi con 🎙️ o agrégalos con "+ Ingreso".</p>
        ) : (
          <ul className="hf-mov-list">
            {sorted.map((i) => (
              <li key={i.id} className="hf-mov">
                <span className="hf-mov-ico" aria-hidden="true">{SOURCE_ICON[i.source] || "💰"}</span>
                <div className="hf-mov-info">
                  <span className="hf-mov-desc">{i.description}</span>
                  <span className="hf-mov-meta">{i.dueDate ? i.dueDate.slice(8, 10) + "/" + i.dueDate.slice(5, 7) : ""}{i.source === "correo" ? " · desde tu correo" : i.source === "voz" ? " · dictado" : ""}</span>
                </div>
                <span className="hf-mov-amt hf-text-good">+{money.format(i.amount)}</span>
                <button type="button" className="hf-del" onClick={() => onDeleteIncome(i)} aria-label={`Eliminar ingreso ${i.description}`}>×</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
