import { useState } from "react";
import { emailLink } from "./financeHelpers";

/**
 * Movimientos del mes (Hogar): la lista de todo lo que entró y salió, para
 * corregir lo que la IA clasificó mal (categoría o tipo), agregar una nota,
 * ver el correo de donde salió y borrar lo que sobra.
 *
 * rows: movimientos de este mes (homeBudget), budgetCats, money.
 * debts/payments: para decir "este gasto es el abono de una deuda" o "es un pago fijo".
 * onUpdate(id, cambios) · onDelete(fila) · onLink(fila, {debtId}|{paymentId}|null)
 */
const FILTERS = [
  { key: "all", label: "Todo" },
  { key: "out", label: "Gastos" },
  { key: "in", label: "Ingresos" },
  { key: "mail", label: "📧 Del correo" },
];
const EXPENSE_TYPES = [
  { key: "Gasto variable", label: "Gasto" },
  { key: "Gasto fijo", label: "Fijo" },
  { key: "Gasto hormiga", label: "🐜 Hormiga" },
  { key: "Ahorro", label: "🐷 Ahorro" },
];
const PAGE = 8;

// Nota libre ("arriendo", "recibo de la luz"…). Se guarda al salir del campo o con Enter.
function NoteInput({ value, onSave }) {
  const [draft, setDraft] = useState(value || "");
  const commit = () => { const v = draft.trim().slice(0, 140); if (v !== (value || "")) onSave(v); };
  return (
    <input className="hf-movs-note" value={draft} maxLength={140} placeholder="Ej: arriendo de enero, recibo de la luz…"
      aria-label="Nota del movimiento" onChange={(e) => setDraft(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} />
  );
}

export default function MonthMovementsCard({ rows = [], budgetCats = [], money, onUpdate, onDelete, debts = [], payments = [], onLink }) {
  const [filter, setFilter] = useState("all");
  const [openId, setOpenId] = useState(null);
  const [showAll, setShowAll] = useState(false);

  const catOf = (key) => budgetCats.find((c) => c.key === key);
  const sorted = [...rows].sort((a, b) => (b.dueDate || "").localeCompare(a.dueDate || "") || (b.id || 0) - (a.id || 0));
  const filtered = sorted.filter((r) =>
    filter === "in" ? r.type === "Ingreso"
      : filter === "out" ? r.type !== "Ingreso"
        : filter === "mail" ? r.source === "correo"
          : true);
  const visible = showAll ? filtered : filtered.slice(0, PAGE);

  const changeType = (r, type) => onUpdate(r.id, {
    type,
    antKind: type === "Gasto hormiga" ? (r.antKind || "otros") : null,
    catKey: type === "Ahorro" ? null : (r.catKey || "hogar"),
  });
  // Elegir categoría a mano: si era "hormiga" por defecto, se queda hormiga (solo cambia la categoría).
  const changeCat = (r, catKey) => onUpdate(r.id, { catKey });

  return (
    <section className="card hf-card" aria-labelledby="hf-movs-title">
      <header className="hf-card-head">
        <div>
          <h3 id="hf-movs-title" className="hf-card-title">Movimientos del mes</h3>
          <p className="hf-card-sub">Toca uno para cambiar su categoría, ponerle una nota o ver el correo</p>
        </div>
      </header>

      <div className="hf-seg hf-seg--wrap" role="group" aria-label="Filtrar movimientos">
        {FILTERS.map((f) => (
          <button key={f.key} type="button" className={filter === f.key ? "hf-seg-on" : ""} aria-pressed={filter === f.key}
            onClick={() => { setFilter(f.key); setShowAll(false); }}>{f.label}</button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="hf-empty hf-empty--sm">{rows.length === 0 ? "Este mes todavía no hay movimientos. Díctale a Abi o conecta tu correo." : "No hay movimientos con este filtro."}</p>
      ) : (
        <ul className="hf-mov-list hf-movs">
          {visible.map((r) => {
            const isIn = r.type === "Ingreso";
            const cat = catOf(r.catKey);
            const open = openId === r.id;
            const link = r.source === "correo" ? emailLink(r) : null;
            const ico = isIn ? "💰" : r.type === "Ahorro" ? "🐷" : r.type === "Gasto hormiga" ? "🐜" : r.type === "Deuda" ? "📋" : cat?.emoji || "🧾";
            const meta = [
              r.dueDate ? `${r.dueDate.slice(8, 10)}/${r.dueDate.slice(5, 7)}` : "",
              !isIn && r.type !== "Ahorro" && cat ? cat.label : "",
              r.type === "Gasto fijo" ? "fijo" : "",
              r.source === "correo" ? "📧 correo" : r.source === "voz" ? "🎙️ dictado" : "",
            ].filter(Boolean).join(" · ");
            return (
              <li key={r.id} className={`hf-movs-item${open ? " hf-movs-item--open" : ""}`}>
                <button type="button" className="hf-mov hf-movs-row" aria-expanded={open} onClick={() => setOpenId(open ? null : r.id)}>
                  <span className="hf-mov-ico" aria-hidden="true">{ico}</span>
                  <span className="hf-mov-info">
                    <span className="hf-mov-desc">{r.description}</span>
                    {r.note && <span className="hf-mov-note">📝 {r.note}</span>}
                    <span className="hf-mov-meta">{meta}</span>
                  </span>
                  <span className={`hf-mov-amt${isIn ? " hf-text-good" : ""}`}>{isIn ? "+" : "−"}{money.format(r.amount)}</span>
                </button>

                {open && (
                  <div className="hf-movs-edit">
                    {!isIn && onLink && (debts.length > 0 || payments.length > 0) && (
                      <label className="hf-movs-link">
                        <span className="hf-label">¿Este gasto es…?</span>
                        <select className="hf-movs-select"
                          value={r.linkedDebtId ? `d:${r.linkedDebtId}` : r.linkedPaymentId ? `p:${r.linkedPaymentId}` : ""}
                          onChange={(e) => {
                            const [k, id] = e.target.value.split(":");
                            onLink(r, k === "d" ? { debtId: Number(id) || id } : k === "p" ? { paymentId: Number(id) || id } : null);
                          }}>
                          <option value="">Un gasto normal</option>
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
                        {r.linkedDebtId && <span className="hf-mov-meta">Se sumó a lo que llevas pagado de esa deuda.</span>}
                        {r.linkedPaymentId && <span className="hf-mov-meta">Ese pago fijo quedó marcado como pagado.</span>}
                      </label>
                    )}
                    {!isIn && r.type !== "Deuda" && !r.linkedPaymentId && (
                      <>
                        <p className="hf-label">Tipo</p>
                        <div className="hf-seg hf-seg--wrap" role="group" aria-label="Tipo de gasto">
                          {EXPENSE_TYPES.map((t) => (
                            <button key={t.key} type="button" className={r.type === t.key ? "hf-seg-on" : ""} aria-pressed={r.type === t.key}
                              onClick={() => changeType(r, t.key)}>{t.label}</button>
                          ))}
                        </div>
                      </>
                    )}
                    {!isIn && r.type !== "Ahorro" && r.type !== "Deuda" && !r.linkedPaymentId && (
                      <>
                        <p className="hf-label">Categoría</p>
                        <div className="hf-movs-cats" role="group" aria-label="Categoría">
                          {budgetCats.map((c) => (
                            <button key={c.key} type="button" aria-pressed={r.catKey === c.key}
                              className={`hf-movs-cat${r.catKey === c.key ? " hf-movs-cat--on" : ""}`}
                              style={r.catKey === c.key ? { borderColor: c.color, background: `${c.color}14`, color: c.color } : undefined}
                              onClick={() => changeCat(r, c.key)}>
                              <span aria-hidden="true">{c.emoji}</span> {c.label}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                    <label className="hf-review-date">
                      <span>Fecha</span>
                      <input type="date" className="hf-input hf-input--sm" value={r.dueDate || ""}
                        onChange={(e) => e.target.value && onUpdate(r.id, { dueDate: e.target.value, createdAt: new Date(`${e.target.value}T12:00:00`).getTime() })} />
                    </label>
                    <p className="hf-label">Nota</p>
                    <NoteInput key={r.id} value={r.note} onSave={(note) => onUpdate(r.id, { note })} />
                    <div className="hf-movs-actions">
                      {link && <a className="hf-btn hf-btn--outline" href={link} target="_blank" rel="noopener noreferrer">Ver correo ↗</a>}
                      {!link && r.source === "correo" && r.emailSubject && (
                        <span className="hf-mov-meta">Búscalo en tu correo: “{r.emailSubject}”</span>
                      )}
                      {r.bank && <span className="hf-mov-meta">de {r.bank}</span>}
                      <button type="button" className="hf-link hf-movs-del" onClick={() => onDelete(r)}>Eliminar</button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {filtered.length > PAGE && (
        <button type="button" className="hf-link hf-movs-more" onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Ver menos" : `Ver los ${filtered.length} movimientos`}
        </button>
      )}
    </section>
  );
}
