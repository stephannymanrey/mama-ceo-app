import { useState, useRef, useEffect } from "react";
import { ANT_KINDS, ANT_KIND_KEYS, parseMoneyTextLocal, guessCatKey } from "./financeHelpers";

/**
 * Dictado de ingresos y gastos: "Me pagaron 350 mil de Andrea, gasté 12 mil en
 * café y 25 mil en Rappi". Abi (Claude) separa cada movimiento y detecta los
 * gastos hormiga; si la IA no responde se usa el parser local. Nunca guarda
 * nada sin que la usuaria lo revise (mismo principio que WeeklyDump).
 */
export default function VoiceMoneyModal({ onClose, callAi, budgetCats, onConfirm }) {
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
    const today = new Date().toISOString().slice(0, 10);
    let parsed = null;
    const res = callAi ? await callAi("parseFinance", { text: text.trim(), today }) : { error: "sin IA" };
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
      const isIncome = it.type === "income";
      const catKey = isIncome ? null : (validCat(it.catKey) ? it.catKey : guessCatKey(it.description));
      const antKind = !isIncome && it.isAnt ? (ANT_KIND_KEYS.includes(it.antKind) ? it.antKind : "otros") : null;
      return { _id: i, include: true, type: isIncome ? "income" : "expense", amount: Number(it.amount) || 0,
        description: it.description || "", date: it.date || today, catKey, antKind };
    }));
    setStep("review");
  };

  const update = (id, patch) => setItems((cur) => cur.map((it) => (it._id === id ? { ...it, ...patch } : it)));
  const selected = items.filter((it) => it.include && it.amount > 0);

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
              placeholder="Ej: Me pagaron 350 mil de Andrea, gasté 12 mil en café y 25 mil en Rappi" />
            <p className="hf-hint">Puedes decir varios movimientos seguidos. Abi separa ingresos, gastos y gastos hormiga.</p>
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
                    <div className="hf-seg" role="group" aria-label="Tipo de movimiento">
                      <button type="button" className={it.type === "income" ? "hf-seg-on hf-seg-on--in" : ""}
                        onClick={() => update(it._id, { type: "income", catKey: null, antKind: null })}>Ingreso</button>
                      <button type="button" className={it.type === "expense" ? "hf-seg-on" : ""}
                        onClick={() => update(it._id, { type: "expense", catKey: it.catKey || guessCatKey(it.description) })}>Gasto</button>
                    </div>
                    <input className="hf-input hf-input--amt" inputMode="decimal" aria-label="Monto"
                      value={it.amount ? Number(it.amount).toLocaleString("en-US") : ""}
                      onChange={(e) => update(it._id, { amount: Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 })} />
                  </div>
                  <input className="hf-input" aria-label="Descripción" value={it.description}
                    onChange={(e) => update(it._id, { description: e.target.value })} />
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
