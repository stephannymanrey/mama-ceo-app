import { useState, useRef, useEffect } from "react";
import { ANT_KINDS, ANT_KIND_KEYS, parseMoneyTextLocal, guessCatKey, SOURCE_LABEL } from "./financeHelpers";

/**
 * Dictado de ingresos, gastos y deudas: "Me pagaron 350 mil en efectivo,
 * gasté 20 mil en el mercado y aboné 200 mil a la tarjeta". Abi (Claude)
 * separa cada movimiento, detecta gastos hormiga, deudas nuevas y abonos;
 * si la IA no responde se usa el parser local. Nunca guarda nada sin que la
 * usuaria lo revise (mismo principio que WeeklyDump).
 *
 * findDuplicate(item) → fila ya registrada que se parece (p. ej. llegó del
 * correo). Esos quedan desmarcados para no contarlos dos veces.
 */
const TYPES = [
  { key: "income", label: "Entró" },
  { key: "expense", label: "Salió" },
  { key: "debt_new", label: "Deuda nueva" },
  { key: "debt_payment", label: "Abono" },
];
const METHOD_LABEL = { efectivo: "💵 efectivo", transferencia: "🔁 transferencia", tarjeta: "💳 tarjeta", "otro banco": "🏦 otro banco" };

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function VoiceMoneyModal({ onClose, callAi, budgetCats, onConfirm, debts = [], findDuplicate }) {
  const [step, setStep] = useState("talk"); // "talk" | "review"
  const [text, setText] = useState("");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [listening, setListening] = useState(false);
  const [usedFallback, setUsedFallback] = useState(false);
  const recognitionRef = useRef(null);

  useEffect(() => () => recognitionRef.current?.stop(), []);

  const toggleVoice = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { setError("Tu navegador no permite dictado por voz — escríbelo aquí abajo."); return; }
    if (listening) { recognitionRef.current?.stop(); return; }
    const rec = new SR();
    rec.lang = "es-CO";
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (e) => {
      let finalText = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript + " ";
      }
      if (finalText) setText((prev) => (prev ? prev.trim() + ", " : "") + finalText.trim());
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setError("");
    try { rec.start(); setListening(true); } catch { setError("No se pudo iniciar el micrófono."); }
  };

  const validCat = (k) => budgetCats.some((c) => c.key === k);

  const analyze = async () => {
    if (!text.trim()) return;
    recognitionRef.current?.stop();
    setLoading(true);
    setError("");
    const today = localToday();
    let parsed = null;
    const debtRefs = debts.map((d) => ({ id: d.id, name: d.name }));
    const res = callAi ? await callAi("parseFinance", { text: text.trim(), today, debts: debtRefs }) : { error: "sin IA" };
    if (!res.error && Array.isArray(res.items)) parsed = res.items;
    let fallback = false;
    if (!parsed || parsed.length === 0) {
      const local = parseMoneyTextLocal(text);
      if (local.length) { parsed = local; fallback = true; }
    }
    setLoading(false);
    if (!parsed || parsed.length === 0) {
      setError("No encontré montos en lo que dijiste. Prueba así: \"me pagaron 300 mil de la clienta Ana\".");
      return;
    }
    setUsedFallback(fallback);
    setItems(parsed.map((it, i) => {
      const type = TYPES.some((t) => t.key === it.type) ? it.type : "expense";
      const isExpense = type === "expense";
      const catKey = isExpense ? (validCat(it.catKey) ? it.catKey : guessCatKey(it.description)) : null;
      const antKind = isExpense && it.isAnt ? (ANT_KIND_KEYS.includes(it.antKind) ? it.antKind : "otros") : null;
      const debtId = type === "debt_payment" && debts.some((d) => String(d.id) === String(it.debtId)) ? String(it.debtId) : "";
      const base = { _id: i, type, amount: Number(it.amount) || 0, description: it.description || "", date: it.date || today,
        catKey, antKind, method: it.method || null, debtId, debtName: it.debtName || "",
        monthlyPayment: it.monthlyPayment || "", installments: it.installments || "" };
      const dup = (type === "income" || type === "expense") && findDuplicate ? findDuplicate(base) : null;
      return { ...base, dup, include: !dup };
    }));
    setStep("review");
  };

  const update = (id, patch) => setItems((cur) => cur.map((it) => (it._id === id ? { ...it, ...patch } : it)));
  const selected = items.filter((it) => it.include && it.amount > 0 && (it.type !== "debt_new" || (it.debtName || it.description).trim()));
  const setType = (it, type) => update(it._id, {
    type,
    catKey: type === "expense" ? (it.catKey || guessCatKey(it.description)) : null,
    antKind: type === "expense" ? it.antKind : null,
    debtName: it.debtName || (type === "debt_new" ? it.description : ""),
  });

  const confirm = () => {
    onConfirm(selected);
    onClose();
  };

  return (
    <div className="hf-overlay" onClick={onClose}>
      <div className="hf-modal" role="dialog" aria-modal="true" aria-labelledby="hf-voice-title" onClick={(e) => e.stopPropagation()}>
        <div className="hf-modal-head">
          <div>
            <p className="hf-modal-kicker">Dictar a Abi</p>
            <p id="hf-voice-title" className="hf-modal-title">{step === "talk" ? "Cuéntame qué entró y qué salió" : "Revisa antes de guardar"}</p>
          </div>
          <button type="button" className="hf-modal-close" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>

        {step === "talk" ? (
          <div className="hf-modal-body">
            <button type="button" className={`hf-mic${listening ? " hf-mic--on" : ""}`} onClick={toggleVoice}
              aria-pressed={listening} aria-label={listening ? "Detener dictado" : "Empezar a dictar"}>
              <span className="hf-mic-ico" aria-hidden="true">🎙️</span>
              <span>{listening ? "Te escucho… toca para terminar" : "Toca para hablar"}</span>
            </button>
            <textarea className="hf-textarea" rows={4} value={text} onChange={(e) => setText(e.target.value)}
              placeholder="Ej: Me pagaron 350 mil en efectivo, gasté 20 mil en el mercado y aboné 200 mil a la tarjeta" />
            <p className="hf-hint">
              Úsalo para lo que no te llega al correo: efectivo, otro banco, una deuda nueva o un abono.
              Puedes decir varias cosas seguidas.
            </p>
            {error && <p className="hf-error">{error}</p>}
            <button type="button" className="hf-btn hf-btn--primary hf-btn--block" disabled={!text.trim() || loading} onClick={analyze}>
              {loading ? "Abi está organizando…" : "Organizar movimientos"}
            </button>
          </div>
        ) : (
          <div className="hf-modal-body">
            {usedFallback && <p className="hf-hint">Abi no estuvo disponible, así que lo interpreté yo — revisa bien los montos.</p>}
            <div className="hf-review-list">
              {items.map((it) => (
                <div key={it._id} className={`hf-review-item${it.include ? "" : " hf-review-item--off"}`}>
                  <div className="hf-review-row">
                    <label className="hf-check">
                      <input type="checkbox" checked={it.include} onChange={(e) => update(it._id, { include: e.target.checked })} />
                      <span className="hf-sr-only">Incluir</span>
                    </label>
                    <div className="hf-seg hf-seg--wrap" role="group" aria-label="Tipo de movimiento">
                      {TYPES.map((t) => (
                        <button key={t.key} type="button" aria-pressed={it.type === t.key}
                          className={it.type === t.key ? `hf-seg-on${t.key === "income" ? " hf-seg-on--in" : ""}` : ""}
                          onClick={() => setType(it, t.key)}>{t.label}</button>
                      ))}
                    </div>
                    <input className="hf-input hf-input--amt" inputMode="decimal" aria-label="Monto"
                      value={it.amount ? Number(it.amount).toLocaleString("en-US") : ""}
                      onChange={(e) => update(it._id, { amount: Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 })} />
                  </div>
                  {it.dup && (
                    <p className="hf-dup-note">
                      Ya está registrado: "{it.dup.description}"{it.dup.source ? ` (${SOURCE_LABEL[it.dup.source] || ""})` : ""}.
                      Márcalo solo si es otro distinto.
                    </p>
                  )}
                  {it.type === "debt_new" ? (
                    <>
                      <input className="hf-input" aria-label="Nombre de la deuda" placeholder="Nombre, ej. Tarjeta Falabella"
                        value={it.debtName} onChange={(e) => update(it._id, { debtName: e.target.value })} />
                      <div className="hf-review-row hf-review-row--wrap">
                        <input className="hf-input hf-input--sm" inputMode="decimal" aria-label="Cuota mensual" placeholder="Cuota al mes (opcional)"
                          value={it.monthlyPayment ? Number(it.monthlyPayment).toLocaleString("en-US") : ""}
                          onChange={(e) => update(it._id, { monthlyPayment: Number(e.target.value.replace(/[^0-9.]/g, "")) || "" })} />
                        <input className="hf-input hf-input--sm" inputMode="numeric" aria-label="Número de cuotas" placeholder="N.º de cuotas (opcional)"
                          value={it.installments || ""} onChange={(e) => update(it._id, { installments: Number(e.target.value.replace(/\D/g, "")) || "" })} />
                      </div>
                      <p className="hf-hint">Se agrega a tus deudas. No cuenta como gasto: el gasto son los abonos.</p>
                    </>
                  ) : (
                    <input className="hf-input" aria-label="Descripción" value={it.description}
                      onChange={(e) => update(it._id, { description: e.target.value })} />
                  )}
                  {it.type === "debt_payment" && (
                    <select className="hf-input hf-input--sm" aria-label="¿A qué deuda?" value={it.debtId}
                      onChange={(e) => update(it._id, { debtId: e.target.value })}>
                      <option value="">{debts.length ? "¿A qué deuda? (si no está, se guarda como gasto)" : "No tienes deudas registradas: se guarda como gasto"}</option>
                      {debts.map((d) => <option key={d.id} value={String(d.id)}>{d.name}</option>)}
                    </select>
                  )}
                  <label className="hf-review-date">
                    <span>Fecha</span>
                    <input type="date" className="hf-input hf-input--sm" value={it.date || ""} max={localToday()}
                      onChange={(e) => update(it._id, { date: e.target.value })} />
                  </label>
                  {it.method && <span className="hf-chip">{METHOD_LABEL[it.method] || it.method}</span>}
                  {it.type === "expense" && (
                    <div className="hf-review-row hf-review-row--wrap">
                      <select className="hf-input hf-input--sm" aria-label="Categoría" value={it.catKey || "hogar"}
                        onChange={(e) => update(it._id, { catKey: e.target.value })}>
                        {budgetCats.map((c) => <option key={c.key} value={c.key}>{c.emoji} {c.label}</option>)}
                      </select>
                      <select className="hf-input hf-input--sm" aria-label="¿Gasto hormiga?" value={it.antKind || ""}
                        onChange={(e) => update(it._id, { antKind: e.target.value || null })}>
                        <option value="">No es hormiga</option>
                        {ANT_KINDS.map((k) => <option key={k.key} value={k.key}>🐜 {k.label}</option>)}
                      </select>
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="hf-modal-actions">
              <button type="button" className="hf-btn hf-btn--ghost" onClick={() => setStep("talk")}>← Volver</button>
              <button type="button" className="hf-btn hf-btn--primary" disabled={selected.length === 0} onClick={confirm}>
                Guardar {selected.length} {selected.length === 1 ? "movimiento" : "movimientos"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
