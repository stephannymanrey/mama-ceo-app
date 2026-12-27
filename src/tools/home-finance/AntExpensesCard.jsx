import { useState } from "react";
import { ANT_KINDS, antKindOf } from "./financeHelpers";

/**
 * Gastos hormiga del mes: cuánto suman, en qué se van (clasificados por la IA
 * cuando llegan por correo o voz, o por palabras clave si se escribieron a
 * mano) y cuánto representan al año si siguen al mismo ritmo.
 *
 * Cada gasto se puede corregir: cambiar el tipo de hormiga o decir "no es
 * hormiga" y elegir su categoría (onUpdate(id, cambios)).
 */
export default function AntExpensesCard({ items, prevMonthTotal, money, onAdd, onDictate, onDelete, onUpdate, budgetCats = [] }) {
  const [openId, setOpenId] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const total = items.reduce((s, i) => s + i.amount, 0);
  const today = new Date();
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const projectedMonth = today.getDate() > 0 ? Math.round((total / today.getDate()) * daysInMonth) : total;
  const delta = prevMonthTotal > 0 ? Math.round(((total - prevMonthTotal) / prevMonthTotal) * 100) : null;

  const byKind = ANT_KINDS.map((k) => {
    const list = items.filter((i) => antKindOf(i) === k.key);
    return { ...k, total: list.reduce((s, i) => s + i.amount, 0), count: list.length };
  }).filter((k) => k.total > 0).sort((a, b) => b.total - a.total);
  const top = byKind[0];
  const sortedItems = [...items].sort((a, b) => (b.dueDate || "").localeCompare(a.dueDate || "") || b.id - a.id);
  const recent = showAll ? sortedItems : sortedItems.slice(0, 6);
  // "No es hormiga": pasa a gasto normal en la categoría elegida (sale de esta tarjeta).
  const notAnt = (i, catKey) => { onUpdate?.(i.id, { type: "Gasto variable", antKind: null, catKey }); setOpenId(null); };

  return (
    <section className="card hf-card" aria-labelledby="hf-ant-title">
      <header className="hf-card-head">
        <div>
          <h3 id="hf-ant-title" className="hf-card-title">🐜 Gastos hormiga</h3>
          <p className="hf-card-sub">Lo pequeño que se suma sin darte cuenta</p>
        </div>
        <div className="hf-head-actions">
          <button type="button" className="hf-icon-btn" onClick={onDictate} aria-label="Dictar gasto por voz" title="Dictar por voz">🎙️</button>
          <button type="button" className="hf-btn hf-btn--accent" onClick={onAdd}>+ Hormiga</button>
        </div>
      </header>

      {items.length === 0 ? (
        <p className="hf-empty">Registra aquí el café, los domicilios, el Uber o la suscripción que casi no usas. Los que lleguen de tu correo bancario se clasifican solos.</p>
      ) : (
        <>
          <div className="hf-stat-row">
            <div className="hf-stat">
              <span className="hf-stat-label">Este mes</span>
              <span className="hf-stat-val">{money.format(total)}</span>
              <span className="hf-stat-sub">
                {items.length} {items.length === 1 ? "gasto" : "gastos"}
                {delta !== null && <> · <span className={delta > 0 ? "hf-text-bad" : "hf-text-good"}>{delta > 0 ? "↑" : "↓"} {Math.abs(delta)}% vs mes pasado</span></>}
              </span>
            </div>
            <div className="hf-stat">
              <span className="hf-stat-label">A este ritmo</span>
              <span className="hf-stat-val">{money.format(projectedMonth)}</span>
              <span className="hf-stat-sub">≈ {money.format(projectedMonth * 12)} al año</span>
            </div>
          </div>

          <ul className="hf-kind-list" aria-label="En qué se va la plata">
            {byKind.map((k) => (
              <li key={k.key} className="hf-kind-row">
                <span className="hf-kind-name"><span aria-hidden="true">{k.emoji}</span> {k.label} <span className="hf-muted">({k.count})</span></span>
                <div className="hf-bar hf-bar--sm"><div className="hf-bar-fill hf-bar-fill--ant" style={{ width: `${Math.round((k.total / byKind[0].total) * 100)}%` }} /></div>
                <span className="hf-kind-amt">{money.format(k.total)}</span>
              </li>
            ))}
          </ul>

          {top && top.total > 0 && (
            <p className="hf-tip">💡 Lo que más pesa es <strong>{top.label.toLowerCase()}</strong>. Si lo recortas a la mitad, ahorras unos <strong>{money.format(Math.round((top.total / Math.max(1, today.getDate())) * 30 * 12 / 2))}</strong> al año.</p>
          )}

          <div className="hf-subsection">
            <p className="hf-label">Últimos{onUpdate ? " · toca uno para corregirlo" : ""}</p>
            <ul className="hf-mov-list">
              {recent.map((i) => {
                const kind = ANT_KINDS.find((k) => k.key === antKindOf(i));
                const open = openId === i.id;
                return (
                  <li key={i.id} className={`hf-movs-item${open ? " hf-movs-item--open" : ""}`}>
                    <div className="hf-mov">
                      <button type="button" className="hf-movs-row hf-ant-row" aria-expanded={open} disabled={!onUpdate}
                        onClick={() => setOpenId(open ? null : i.id)}>
                        <span className="hf-mov-ico" aria-hidden="true">{kind?.emoji || "🐜"}</span>
                        <span className="hf-mov-info">
                          <span className="hf-mov-desc">{i.description}</span>
                          {i.note && <span className="hf-mov-note">📝 {i.note}</span>}
                          <span className="hf-mov-meta">{i.dueDate ? i.dueDate.slice(8, 10) + "/" + i.dueDate.slice(5, 7) : ""}{i.source === "correo" ? " · desde tu correo" : ""}</span>
                        </span>
                        <span className="hf-mov-amt">−{money.format(i.amount)}</span>
                      </button>
                      <button type="button" className="hf-del" onClick={() => onDelete(i)} aria-label={`Eliminar ${i.description}`}>×</button>
                    </div>
                    {open && onUpdate && (
                      <div className="hf-movs-edit">
                        <p className="hf-label">¿Qué tipo de hormiga es?</p>
                        <div className="hf-movs-cats" role="group" aria-label="Tipo de gasto hormiga">
                          {ANT_KINDS.map((k) => (
                            <button key={k.key} type="button" aria-pressed={antKindOf(i) === k.key}
                              className={`hf-movs-cat${antKindOf(i) === k.key ? " hf-movs-cat--on" : ""}`}
                              onClick={() => { onUpdate(i.id, { antKind: k.key }); setOpenId(null); }}>
                              <span aria-hidden="true">{k.emoji}</span> {k.label}
                            </button>
                          ))}
                        </div>
                        {budgetCats.length > 0 && (
                          <>
                            <p className="hf-label">No es hormiga, es de…</p>
                            <div className="hf-movs-cats" role="group" aria-label="Categoría">
                              {budgetCats.map((c) => (
                                <button key={c.key} type="button" className="hf-movs-cat" onClick={() => notAnt(i, c.key)}>
                                  <span aria-hidden="true">{c.emoji}</span> {c.label}
                                </button>
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {sortedItems.length > 6 && (
              <button type="button" className="hf-link hf-movs-more" onClick={() => setShowAll((v) => !v)}>
                {showAll ? "Ver menos" : `Ver los ${sortedItems.length}`}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
