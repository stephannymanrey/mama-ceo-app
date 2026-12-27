// Utilidades puras para Mis Finanzas (Hogar): sin estado, sin React.
// Las usan los componentes de esta carpeta y App.jsx (al confirmar
// movimientos dictados por voz o detectados por correo).

// Tipos de gasto hormiga. La IA (correo y voz) devuelve una de estas claves;
// para movimientos viejos o escritos a mano se infiere por palabras clave.
export const ANT_KINDS = [
  { key: "cafe",          emoji: "☕", label: "Café y antojos" },
  { key: "domicilios",    emoji: "🛵", label: "Domicilios" },
  { key: "transporte",    emoji: "🚕", label: "Taxis y apps" },
  { key: "suscripciones", emoji: "📱", label: "Suscripciones" },
  { key: "compras",       emoji: "🛍️", label: "Compras impulsivas" },
  { key: "comisiones",    emoji: "🏦", label: "Comisiones bancarias" },
  { key: "otros",         emoji: "🐜", label: "Otros" },
];
export const ANT_KIND_KEYS = ANT_KINDS.map((k) => k.key);

const ANT_KEYWORDS = {
  cafe: /caf[eé]|tinto|capuchino|starbucks|juan valdez|oma\b|antojo|snack|paquete|dulce|chocolat|gaseosa|coca|empanada|pan(ader)?|helado|galleta|chicle|onces|algo de comer|mecato/i,
  domicilios: /rappi|domicilio|ifood|didi food|uber eats|pedidos ya|pedidosya|delivery|a domicilio/i,
  transporte: /uber|didi|cabify|indriver|taxi|beat\b|picap/i,
  suscripciones: /netflix|spotify|disney|hbo|\bmax\b|prime video|amazon prime|youtube premium|apple|icloud|google one|suscripci|chatgpt|canva/i,
  compras: /shein|temu|aliexpress|mercado ?libre|tienda|antojo de compra|ropa|accesorio/i,
  comisiones: /comisi[oó]n|cuota de manejo|4 ?x ?1000|gmf|retiro en cajero|cajero|intereses? de mora/i,
};

export function guessAntKind(description = "") {
  for (const kind of ["comisiones", "suscripciones", "domicilios", "transporte", "cafe", "compras"]) {
    if (ANT_KEYWORDS[kind].test(description)) return kind;
  }
  return null;
}

export function antKindOf(item) {
  if (item.antKind && ANT_KIND_KEYS.includes(item.antKind)) return item.antKind;
  return guessAntKind(item.description) || "otros";
}

const CAT_KEYWORDS = [
  ["mercado", /mercado|supermercado|s[uú]per\b|[eé]xito|d1\b|ara\b|olímpica|olimpica|carulla|jumbo|verdura|fruta|carne|tienda de barrio/i],
  ["transporte", /gasolina|bus\b|transmilenio|metro\b|peaje|parqueadero|uber|didi|taxi|cabify|moto|carro|soat|tecnomec/i],
  ["salud", /droguer|farmacia|m[eé]dic|cita|medicina|eps|odont|dentista|examen|laboratorio/i],
  ["familia", /colegio|pañal|panal|niñ|hij|beb[eé]|guarder|jard[ií]n|pensi[oó]n escolar|uniforme|juguete/i],
  ["educacion", /curso|libro|universidad|clase|matr[ií]cula|diplomado|taller/i],
  ["entretenimiento", /cine|netflix|spotify|disney|salida|restaurante|paseo|fiesta|concierto|bar\b/i],
  ["personal", /caf[eé]|tinto|antojo|snack|rappi|domicilio|uñas|unas\b|peluquer|ropa|maquillaje|spa|gimnasio|gym|cosm[eé]tic|zapato/i],
  ["ahorro", /ahorr|cdt|inversi[oó]n|fondo/i],
  ["hogar", /arriendo|alquiler|renta|luz|agua|gas\b|internet|celular|plan de datos|administraci[oó]n|servicios|aseo|empleada/i],
];
export function guessCatKey(description = "") {
  for (const [key, re] of CAT_KEYWORDS) if (re.test(description)) return key;
  return "hogar";
}

// Mes "YYYY-MM" al que pertenece un movimiento del hogar.
export function monthOf(item) {
  if (item.dueDate) return item.dueDate.slice(0, 7);
  return new Date(item.createdAt || Date.now()).toISOString().slice(0, 7);
}

export function prevMonthKey(monthKey) {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

// ─── Parser local de dictados ("me pagaron 350 mil de Andrea") ─────────────
// Respaldo cuando la IA no está disponible: entiende los formatos que suele
// producir el dictado del navegador ("350 mil", "1.200.000", "1,5 millones",
// "un millón 200 mil", "$45.000"). La usuaria siempre revisa el resultado
// antes de guardarlo, así que un error aquí nunca toca sus finanzas solo.
const WORD_NUMS = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, quince: 15, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60,
  setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, trescientos: 300,
  cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900,
  medio: 0.5,
};

function toNumber(raw) {
  if (raw in WORD_NUMS) return WORD_NUMS[raw];
  if (/^\d{1,3}([.,]\d{3})+$/.test(raw)) return Number(raw.replace(/[.,]/g, ""));
  return Number(raw.replace(",", "."));
}

const NUM = "(\\d+(?:[.,]\\d+)*|" + Object.keys(WORD_NUMS).join("|") + ")";
const UNIT = "(millones|mill[oó]n|mil|k|lucas?|barras?)";
const AMOUNT_RE = new RegExp(`\\$?\\s*${NUM}\\s*${UNIT}?(?:\\s*(?:y\\s+)?${NUM}\\s*(mil)?)?(?:\\s*(?:pesos|cop|d[oó]lares|usd))?`, "i");

const UNIT_MULT = (u = "") => {
  u = u.toLowerCase();
  if (u.startsWith("mill")) return 1_000_000;
  if (u === "mil" || u === "k" || u.startsWith("luca") || u.startsWith("barra")) return 1000;
  return 1;
};

export function extractAmount(text) {
  const m = AMOUNT_RE.exec(text);
  if (!m) return null;
  let amount = toNumber(m[1].toLowerCase()) * UNIT_MULT(m[2]);
  // "un millón 200 mil": la segunda parte solo suma si la primera era millones
  if (m[3] && m[2] && UNIT_MULT(m[2]) === 1_000_000) {
    amount += toNumber(m[3].toLowerCase()) * (m[4] ? 1000 : 1);
  }
  if (!amount || !Number.isFinite(amount) || amount <= 0) return null;
  return { amount: Math.round(amount), match: m[0] };
}

const INCOME_RE = /recib|me pag|me consign|me transfi|me lleg|me entr|cobr[eé]|ingres|vend[ií]|salario|sueldo|quincena|honorarios|me abonaron|me depositaron/i;
const FILLER_RE = /^(y\s+|tambi[eé]n\s+|luego\s+|adem[aá]s\s+|hoy\s+|ayer\s+)+/i;

const VERBS_RE = /(?<!\p{L})(me gast[eé]|gast[eé]|pagu[eé]|compr[eé]|recib[ií]|me pagaron|me consignaron|me transfirieron|me depositaron|me abonaron|cobr[eé]|vend[ií]|ingres[oó]|me lleg[oó]|me entraron)(?!\p{L})/giu;

function cleanDescription(clause, amountText) {
  let d = clause.replace(amountText, " ")
    .replace(VERBS_RE, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(FILLER_RE, "")
    .replace(/^(en|de|por|del|para|a)\s+/i, "")
    .replace(/\s+(en|de|por|del|la|el|un|una|pesos)$/i, "")
    .trim();
  if (!d) return "";
  return d.charAt(0).toUpperCase() + d.slice(1);
}

export function parseMoneyTextLocal(text = "") {
  const clauses = text
    .split(/[;\n]|,\s+|\.\s+|\s+y\s+(?=(?:me|gast|pagu|compr|recib|cobr|vend|tambi|luego|otro|otra|\$?\d))/i)
    .map((c) => c.trim())
    .filter(Boolean);
  const items = [];
  for (const clause of clauses) {
    const found = extractAmount(clause);
    if (!found) continue;
    const isIncome = INCOME_RE.test(clause);
    const description = cleanDescription(clause, found.match) || (isIncome ? "Ingreso" : "Gasto");
    const antKind = isIncome ? null : guessAntKind(clause) || (/hormiga/i.test(clause) ? "otros" : null);
    items.push({
      type: isIncome ? "income" : "expense",
      amount: found.amount,
      description: description.slice(0, 120),
      catKey: isIncome ? null : guessCatKey(clause),
      isAnt: !!antKind,
      antKind,
    });
  }
  return items;
}

// ─── Deudas ───────────────────────────────────────────────────────────────
// Meses para saldar con cuota fija y tasa mensual (%). null si la cuota no
// alcanza ni para cubrir los intereses (la deuda nunca baja).
export function monthsToPayoff(remaining, monthlyPayment, monthlyRatePct = 0) {
  if (!remaining || remaining <= 0) return 0;
  if (!monthlyPayment || monthlyPayment <= 0) return null;
  const r = (Number(monthlyRatePct) || 0) / 100;
  if (r <= 0) return Math.ceil(remaining / monthlyPayment);
  if (monthlyPayment <= remaining * r) return null;
  return Math.ceil(-Math.log(1 - (r * remaining) / monthlyPayment) / Math.log(1 + r));
}

export function addMonthsLabel(months) {
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  return d.toLocaleDateString("es-CO", { month: "long", year: "numeric" });
}

// ─── Correo + voz sin duplicados ─────────────────────────────────────────
// Un movimiento del hogar "parecido" a otro: mismo sentido (entra / sale),
// mismo monto (±1 %) y fechas a 2 días o menos. Sirve para no contar dos
// veces lo que llegó del correo y lo que ella dictó o escribió.
const DAY_MS = 24 * 60 * 60 * 1000;
const isIncomeRow = (row) => row.type === "Ingreso" || row.type === "income";
const dayOf = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || "") ? Date.parse(iso + "T12:00:00") : NaN);

export function findSimilarMovement(rows, candidate, { days = 2, exceptSource = null } = {}) {
  const amount = Number(candidate.amount) || 0;
  if (amount <= 0) return null;
  const when = dayOf(candidate.date || candidate.dueDate);
  const wantIncome = isIncomeRow(candidate);
  for (const row of rows || []) {
    if (!row || row.type === "Ahorro") continue;
    if (exceptSource && row.source === exceptSource) continue;
    if (isIncomeRow(row) !== wantIncome) continue;
    const a = Number(row.amount) || 0;
    if (Math.abs(a - amount) > Math.max(1, amount * 0.01)) continue;
    const rw = dayOf(row.dueDate);
    if (Number.isFinite(when) && Number.isFinite(rw) && Math.abs(when - rw) > days * DAY_MS) continue;
    return row;
  }
  return null;
}

// ─── "Ver correo": abre el correo exacto de donde salió un movimiento ──────
// Gmail lo encuentra por su Message-ID (si ella lo reenvió a mano, abre el reenvío,
// que trae el original adentro). Outlook/Hotmail no tienen un enlace así: se muestra el asunto.
const NO_GMAIL_LINK = /^(outlook|hotmail|live|msn|yahoo|ymail|icloud|me|mac|aol)\./i;
export function emailLink(row) {
  const messageId = row?.emailMsgId || row?.messageId;
  if (!messageId) return null;
  const box = String(row.emailBox || row.mailbox || "").toLowerCase();
  const domain = box.split("@")[1] || "";
  if (domain && NO_GMAIL_LINK.test(domain)) return null;
  const who = box ? `?authuser=${encodeURIComponent(box)}` : "";
  return `https://mail.google.com/mail/${who}#search/rfc822msgid%3A${encodeURIComponent(messageId)}`;
}

export const SOURCE_LABEL = { correo: "📧 desde tu correo", voz: "🎙️ dictado", manual: "✍️ a mano" };

// ─── Filtro para Gmail (se importa en Configuración → Filtros) ────────────
// Sirve para bancos de cualquier país: busca palabras de movimientos de
// dinero en español e inglés y deja fuera promociones y redes sociales.
// Abi descarta después lo que no sea un movimiento real.
export const GMAIL_FILTER_QUERY = '{transacción transaccion transferencia "transferiste" "te transfirieron" "compra aprobada" "compra realizada" "realizaste una compra" "pago aprobado" "pago exitoso" "pago recibido" "pago realizado" PSE "comprobante de pago" "transacción aprobada" "recibiste" "te enviaron" "enviaste" consignación consignacion retiro abono débito debito "cargo a tu" "purchase" "payment received" "you sent" "you received" "transfer" deposit withdrawal} -category:promotions -category:social -category:forums';

export function gmailFilterXml(forwardTo) {
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/'/g, "&apos;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<?xml version='1.0' encoding='UTF-8'?>
<feed xmlns='http://www.w3.org/2005/Atom' xmlns:apps='http://schemas.google.com/apps/2006'>
  <title>Mamá CEO · movimientos del banco</title>
  <entry>
    <category term='filter'></category>
    <title>Mamá CEO · movimientos del banco</title>
    <content></content>
    <apps:property name='hasTheWord' value='${esc(GMAIL_FILTER_QUERY)}'/>
    <apps:property name='forwardTo' value='${esc(forwardTo)}'/>
    <apps:property name='sizeOperator' value='s_sl'/>
    <apps:property name='sizeUnit' value='s_smb'/>
  </entry>
</feed>
`;
}

// ─── Pagos fijos con frecuencia (mensual, quincenal, semanal) ──────────────
// Un pago guarda el monto de CADA vez que se paga. En el mes puede tocar 1, 2 o
// 4-5 veces. Lo pagado de cada vez va en paidOcc { "2026-12": [0, 1] }; los pagos
// mensuales siguen usando lastPaidMonth (así funcionan los que ya existían).
// lastPaidMonth = mes en que quedó TODO pagado (lo usan otras partes de la app).
export const PAY_FREQS = [
  { key: "mensual", label: "Cada mes" },
  { key: "quincenal", label: "Cada 15 días (2 veces al mes)" },
  { key: "semanal", label: "Cada semana" },
];
const lastDayOf = (monthKey) => { const [y, m] = monthKey.split("-").map(Number); return new Date(y, m, 0).getDate(); };
const clampDay = (d, last) => Math.min(last, Math.max(1, Math.round(Number(d) || 1)));
export const payFreq = (p) => (PAY_FREQS.some((f) => f.key === p?.frequency) ? p.frequency : "mensual");

/** Días del mes en que toca ese pago: [{ idx, day }]. */
/** ¿El pago ya empezó en ese mes? Un pago con startMonth "2027-01" no cuenta en diciembre. */
export function paymentStarted(p, monthKey) {
  return !p?.startMonth || String(monthKey) >= String(p.startMonth);
}

export function paymentOccurrences(p, monthKey) {
  if (!paymentStarted(p, monthKey)) return [];
  const last = lastDayOf(monthKey);
  const d1 = clampDay(p.dayOfMonth, last);
  const freq = payFreq(p);
  if (freq === "quincenal") {
    const d2 = p.day2 ? clampDay(p.day2, last) : (d1 <= 15 ? Math.min(last, d1 + 15) : d1 - 15);
    return [...new Set([d1, d2])].sort((a, b) => a - b).map((day, idx) => ({ idx, day }));
  }
  if (freq === "semanal") {
    const out = [];
    for (let day = ((d1 - 1) % 7) + 1; day <= last; day += 7) out.push({ idx: out.length, day });
    return out;
  }
  return [{ idx: 0, day: d1 }];
}

export function isOccurrencePaid(p, monthKey, idx) {
  if (payFreq(p) === "mensual") return p.lastPaidMonth === monthKey;
  return (p.paidOcc?.[monthKey] || []).includes(idx);
}

/** Devuelve el pago con esa vez marcada (o desmarcada) como pagada. */
export function setOccurrencePaid(p, monthKey, idx, paid) {
  if (payFreq(p) === "mensual") return { ...p, lastPaidMonth: paid ? monthKey : (p.lastPaidMonth === monthKey ? null : p.lastPaidMonth) };
  const prev = p.paidOcc?.[monthKey] || [];
  const list = paid ? [...new Set([...prev, idx])].sort((a, b) => a - b) : prev.filter((i) => i !== idx);
  // Solo se guardan los últimos meses para que no crezca para siempre.
  const keep = Object.keys(p.paidOcc || {}).sort().slice(-5).filter((k) => k !== monthKey);
  const paidOcc = Object.fromEntries(keep.map((k) => [k, p.paidOcc[k]]));
  paidOcc[monthKey] = list;
  const all = paymentOccurrences(p, monthKey).every((o) => list.includes(o.idx));
  return { ...p, paidOcc, lastPaidMonth: all ? monthKey : (p.lastPaidMonth === monthKey ? null : p.lastPaidMonth) };
}

/** Cuánto suma el pago en el mes y cuánto ya se pagó. */
export function paymentMonthTotals(p, monthKey) {
  const occ = paymentOccurrences(p, monthKey);
  const amount = Number(p.amount) || 0;
  const paidCount = occ.filter((o) => isOccurrencePaid(p, monthKey, o.idx)).length;
  return { times: occ.length, total: amount * occ.length, paid: amount * paidCount, paidCount };
}

// ─── Pagos esenciales (van primero en el plan del mes) ─────────────────────
// Arriendo, servicios, mercado, salud, colegio y mascotas. Ella puede cambiarlo
// en cada pago (p.essential true/false); si no lo ha tocado, se adivina.
const ESSENTIAL_ORDER = [
  /arriendo|alquiler|renta|hipoteca|administraci[oó]n/i,
  /servicio|luz|agua|gas\b|energ[ií]a|internet|wifi|celular|plan m[oó]vil|tel[eé]fono/i,
  /mercado|supermercado|comida|alimenta/i,
  /salud|medic|eps|droguer|farmacia|terapia|seguro m[eé]dico/i,
  /colegio|\bcole\b|pensi[oó]n|matr[ií]cula|jard[ií]n|escuela|universidad|ruta escolar/i,
  /mascota|perr[oa]s?\b|gat[oa]s?\b|veterinari|concentrado/i,
];
// "Hogar" no cuenta sola: casi todo pago cae ahí por defecto.
const ESSENTIAL_CATS = { mercado: 2, salud: 3 };
/** Posición de prioridad (0 = más importante) o -1 si no es esencial. */
export function essentialRank(p) {
  const name = String(p?.name || "");
  const byName = ESSENTIAL_ORDER.findIndex((re) => re.test(name));
  if (p?.essential === false) return -1;
  if (byName >= 0) return byName;
  if (p?.catKey && ESSENTIAL_CATS[p.catKey] !== undefined) return ESSENTIAL_CATS[p.catKey];
  return p?.essential === true ? ESSENTIAL_ORDER.length : -1;
}
export const isEssentialPayment = (p) => essentialRank(p) >= 0;

// ─── Plan del mes ──────────────────────────────────────────────────────────
/** Reparto puro (sin estado): esenciales en orden, luego cuotas de menor a mayor. */
export function planMonth(income, essentials = [], others = []) {
  let left = income;
  const ess = [];
  for (const e of [...essentials].sort((a, b) => a.rank - b.rank)) {
    const ok = left >= e.amount;
    if (ok) left -= e.amount;
    ess.push({ ...e, ok });
  }
  const pay = [];
  const wait = [];
  // Mientras falte algo esencial, lo que queda va a eso (no a cuotas).
  const firstMissing = ess.find((e) => !e.ok);
  let partial = null;
  if (firstMissing) {
    if (left > 0) partial = { id: firstMissing.id, name: firstMissing.name, have: left, need: firstMissing.amount };
    left = 0;
  }
  // Las prioritarias (⭐) primero: cuota completa si alcanza; si no, se reparte lo que
  // queda entre ellas como abono, en proporción a cada cuota. Luego las demás, de menor a mayor.
  const abonos = [];
  const prio = others.filter((o) => o.priority).sort((a, b) => a.amount - b.amount);
  const rest = others.filter((o) => !o.priority).sort((a, b) => a.amount - b.amount);
  const prioShort = [];
  for (const o of prio) {
    if (o.amount <= left) { pay.push(o); left -= o.amount; } else prioShort.push(o);
  }
  if (prioShort.length) {
    const need = prioShort.reduce((s, o) => s + o.amount, 0);
    const pot = left;
    for (const o of prioShort) {
      const abono = Math.floor((pot * o.amount) / need / 1000) * 1000;
      if (abono > 0) { abonos.push({ ...o, abono }); left -= abono; } else wait.push(o);
    }
    wait.push(...rest);
  } else {
    for (const o of rest) {
      if (o.amount <= left) { pay.push(o); left -= o.amount; } else wait.push(o);
    }
  }
  return {
    ess,
    essTotal: essentials.reduce((s, e) => s + e.amount, 0),
    essPaidTotal: ess.filter((e) => e.ok).reduce((s, e) => s + e.amount, 0),
    essMissing: ess.filter((e) => !e.ok),
    pay, wait, partial, abonos,
    payTotal: pay.reduce((s, o) => s + o.amount, 0) + abonos.reduce((s, o) => s + o.abono, 0),
    dayToDay: Math.max(0, left),
  };
}
