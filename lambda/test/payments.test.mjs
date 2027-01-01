// Pruebas de mamaceo-payments.js (Hotmart, acceso, pendientes, beta, otro correo).
// Correr: npm run test:lambda
// No tocan AWS: DynamoDB (stubs/) y la verificación del token son falsas.
import { test, mock, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createFakeDynamo } from "./fakeDynamo.mjs";

const fake = createFakeDynamo();
globalThis.__fakeDynamo = fake;
mock.module(new URL("../_shared/verifyJwt.mjs", import.meta.url).href, {
  namedExports: { verifyIdToken: async (event) => event.__identity || null },
});

process.env.HOTMART_HOTTOK = "secreto-de-prueba";
process.env.HOTMART_OFFER_MAP = JSON.stringify({ mes1: "mama", mes2: "emprendedora", anual2: "emprendedora", anualceo: "ceo" });
process.env.HOTMART_ANNUAL_OFFERS = "anual2,anualceo";

const { handler } = await import("../mamaceo-payments.js");
const crypto = await import("node:crypto");

const DAY = 24 * 60 * 60 * 1000;
const S = (s) => ({ S: s });
const N = (n) => ({ N: String(n) });
const get = (id) => fake.rows.get(id);

function hotmart(eventName, { email = "clienta@gmail.com", offer = "mes1", txn = "HP0001", hottok = "secreto-de-prueba", shape = "v2" } = {}) {
  const data = shape === "v2"
    ? { buyer: { email }, purchase: { transaction: txn, status: "APPROVED", offer: { code: offer } } }
    : shape === "cancel"
      ? { subscriber: { email, code: "SUB1" }, subscription: { id: 1 } }
      : { buyer: { email }, offer: { code: offer }, purchase: { transaction: txn, status: "APPROVED" } };
  return { headers: { "x-hotmart-hottok": hottok }, body: JSON.stringify({ id: "evt-" + txn + eventName, event: eventName, version: "2.0.0", data }) };
}
const call = async (ev) => {
  const r = await handler(ev);
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
};
const asUser = (action, sub, email, extra = {}) => ({
  headers: { authorization: "Bearer x" },
  __identity: { sub, email, emailVerified: true, groups: [] },
  body: JSON.stringify({ action, ...extra }),
});
function account(id, email, attrs = {}) {
  fake.rows.set(id, { user_id: S(id), userEmail: S(email), ...attrs });
}

beforeEach(() => fake.rows.clear());

// ── hottok ──
test("hottok incorrecto → 401 y no cambia nada", async () => {
  account("u1", "clienta@gmail.com");
  const r = await call(hotmart("PURCHASE_APPROVED", { hottok: "falso" }));
  assert.equal(r.status, 401);
  assert.equal(get("u1").userPlan, undefined);
});

test("sin HOTMART_HOTTOK configurado → 500 (cerrado, Hotmart reintenta)", async () => {
  const saved = process.env.HOTMART_HOTTOK;
  delete process.env.HOTMART_HOTTOK;
  try {
    account("u1", "clienta@gmail.com");
    const r = await call(hotmart("PURCHASE_APPROVED", { hottok: "" }));
    assert.equal(r.status, 500);
    assert.equal(get("u1").userPlan, undefined);
  } finally { process.env.HOTMART_HOTTOK = saved; }
});

// ── compras ──
test("compra mensual aprobada → plan por 35 días", async () => {
  account("u1", "clienta@gmail.com");
  const r = await call(hotmart("PURCHASE_APPROVED"));
  assert.equal(r.status, 200);
  assert.equal(get("u1").userPlan.S, "mama");
  const exp = Number(get("u1").premiumExpiresAt.N);
  assert.ok(Math.abs(exp - (Date.now() + 35 * DAY)) < 5000);
});

// ── La Ruta UMP incluye el plan CEO mientras la alumna esté activa ──
test("pago de la Ruta UMP da plan CEO: mensual 35, semestral 185 y anual 370 días", async () => {
  for (const [offer, days, id] of [["bqn715ih", 35, "r1"], ["eqgkdi2m", 185, "r2"], ["yek1einx", 370, "r3"]]) {
    account(id, `${id}@gmail.com`);
    const r = await call(hotmart("PURCHASE_APPROVED", { email: `${id}@gmail.com`, offer, txn: "HPR" + id }));
    assert.equal(r.status, 200);
    assert.equal(get(id).userPlan.S, "ceo");
    const exp = Number(get(id).premiumExpiresAt.N);
    assert.ok(Math.abs(exp - (Date.now() + days * DAY)) < 5000, `${offer} → ${days} días`);
  }
});

test("renovación de la Ruta UMP extiende el plan CEO desde el vencimiento", async () => {
  const future = Date.now() + 10 * DAY;
  account("u1", "clienta@gmail.com", { userPlan: S("ceo"), premiumExpiresAt: N(future) });
  await call(hotmart("PURCHASE_APPROVED", { offer: "bqn715ih", txn: "HPR9" }));
  assert.ok(Math.abs(Number(get("u1").premiumExpiresAt.N) - (future + 35 * DAY)) < 5000);
});

test("compra anual → 370 días; acepta también el payload con offer plano", async () => {
  account("u1", "clienta@gmail.com");
  await call(hotmart("PURCHASE_APPROVED", { offer: "anual2", shape: "v1" }));
  assert.equal(get("u1").userPlan.S, "emprendedora");
  assert.ok(Math.abs(Number(get("u1").premiumExpiresAt.N) - (Date.now() + 370 * DAY)) < 5000);
});

test("APPROVED y luego COMPLETE de la misma transacción no suman dos veces", async () => {
  account("u1", "clienta@gmail.com");
  await call(hotmart("PURCHASE_APPROVED", { txn: "HP9" }));
  const first = Number(get("u1").premiumExpiresAt.N);
  await call(hotmart("PURCHASE_COMPLETE", { txn: "HP9" }));
  await call(hotmart("PURCHASE_APPROVED", { txn: "HP9" })); // reintento de Hotmart
  assert.equal(Number(get("u1").premiumExpiresAt.N), first);
});

test("renovación antes de vencer extiende desde el vencimiento (nunca acorta)", async () => {
  const exp = Date.now() + 10 * DAY;
  account("u1", "clienta@gmail.com", { userPlan: S("mama"), premiumExpiresAt: N(exp) });
  await call(hotmart("PURCHASE_APPROVED", { txn: "HP-RENUEVA" }));
  assert.equal(Number(get("u1").premiumExpiresAt.N), exp + 35 * DAY);
});

test("renovación de una anual con mensual tampoco acorta", async () => {
  const exp = Date.now() + 300 * DAY;
  account("u1", "clienta@gmail.com", { userPlan: S("emprendedora"), premiumExpiresAt: N(exp) });
  await call(hotmart("PURCHASE_APPROVED", { offer: "mes2", txn: "HP-X" }));
  assert.ok(Number(get("u1").premiumExpiresAt.N) >= exp);
});

test("renovación después de vencer cuenta desde hoy", async () => {
  account("u1", "clienta@gmail.com", { userPlan: S("mama"), premiumExpiresAt: N(Date.now() - 20 * DAY) });
  await call(hotmart("PURCHASE_APPROVED", { txn: "HP-TARDE" }));
  assert.ok(Math.abs(Number(get("u1").premiumExpiresAt.N) - (Date.now() + 35 * DAY)) < 5000);
});

test("oferta desconocida → 200 pero NO regala plan (antes daba 'mama')", async () => {
  account("u1", "clienta@gmail.com");
  const r = await call(hotmart("PURCHASE_APPROVED", { offer: "inventada" }));
  assert.equal(r.status, 200);
  assert.equal(get("u1").userPlan, undefined);
  // y sin cuenta tampoco queda pendiente
  await call(hotmart("PURCHASE_APPROVED", { offer: "inventada", email: "nueva@gmail.com", txn: "HP77" }));
  assert.equal(get("pending_nueva@gmail.com"), undefined);
});

// ── cancelación / reembolso / contracargo ──
test("cancelación de suscripción NO corta el acceso ya pagado", async () => {
  const exp = Date.now() + 20 * DAY;
  account("u1", "clienta@gmail.com", { userPlan: S("mama"), premiumExpiresAt: N(exp) });
  const r = await call(hotmart("SUBSCRIPTION_CANCELLATION", { shape: "cancel" }));
  assert.equal(r.status, 200);
  assert.equal(get("u1").userPlan.S, "mama");
  assert.equal(Number(get("u1").premiumExpiresAt.N), exp);
  assert.ok(get("u1").subscriptionCanceledAt);
});

test("reembolso quita el acceso de inmediato", async () => {
  account("u1", "clienta@gmail.com", { userPlan: S("mama"), premiumExpiresAt: N(Date.now() + 20 * DAY) });
  await call(hotmart("PURCHASE_REFUNDED", { txn: "HP5" }));
  assert.equal(get("u1").userPlan.S, "free");
  assert.equal(get("u1").premiumExpiresAt.N, "0");
});

test("contracargo quita el acceso de inmediato", async () => {
  account("u1", "clienta@gmail.com", { userPlan: S("ceo"), premiumExpiresAt: N(Date.now() + 200 * DAY) });
  await call(hotmart("PURCHASE_CHARGEBACK", { txn: "HP6" }));
  assert.equal(get("u1").userPlan.S, "free");
});

test("pago atrasado no corta (vence solo) y queda anotado", async () => {
  const exp = Date.now() + 2 * DAY;
  account("u1", "clienta@gmail.com", { userPlan: S("mama"), premiumExpiresAt: N(exp) });
  await call(hotmart("PURCHASE_DELAYED", { txn: "HP8" }));
  assert.equal(get("u1").userPlan.S, "mama");
  assert.ok(get("u1").paymentDelayedAt);
});

test("misma persona con dos cuentas (Google y contraseña): se activan las dos", async () => {
  account("a1", "andrea@gmail.com");
  account("a2", "andrea@gmail.com");
  await call(hotmart("PURCHASE_APPROVED", { email: "andrea@gmail.com", offer: "anual2", txn: "HPA" }));
  assert.equal(get("a1").userPlan.S, "emprendedora");
  assert.equal(get("a2").userPlan.S, "emprendedora");
});

// ── pendientes ──
test("compra sin cuenta queda pendiente y se aplica al iniciar sesión (con prueba vencida)", async () => {
  await call(hotmart("PURCHASE_APPROVED", { email: "nueva@gmail.com", txn: "HP10" }));
  assert.equal(get("pending_nueva@gmail.com").pendingPlan.S, "mama");
  fake.rows.set("n1", { user_id: S("n1"), trialStartedAt: N(Date.now() - 20 * DAY), trialEndsAt: N(Date.now() - 13 * DAY) });
  const r = await call(asUser("check-pending-hotmart", "n1", "nueva@gmail.com"));
  assert.equal(r.body.pending, true);
  assert.equal(get("n1").userPlan.S, "mama");
  const access = await call(asUser("get-access", "n1", "nueva@gmail.com"));
  assert.equal(access.body.status, "paid");
  // no se aplica dos veces
  const again = await call(asUser("check-pending-hotmart", "n1", "nueva@gmail.com"));
  assert.equal(again.body.pending, false);
});

test("pendiente que otra persona intenta reclamar con otro correo no se aplica", async () => {
  await call(hotmart("PURCHASE_APPROVED", { email: "nueva@gmail.com", txn: "HP11" }));
  const r = await call(asUser("check-pending-hotmart", "intrusa", "intrusa@gmail.com", { email: "nueva@gmail.com" }));
  assert.equal(r.body.pending, false);
  assert.equal(get("intrusa"), undefined);
});

test("reembolso de una compra pendiente la anula", async () => {
  await call(hotmart("PURCHASE_APPROVED", { email: "nueva@gmail.com", txn: "HP12" }));
  await call(hotmart("PURCHASE_REFUNDED", { email: "nueva@gmail.com", txn: "HP12" }));
  assert.equal(get("pending_nueva@gmail.com").pendingPlan.S, "free");
});

// ── acceso ──
test("get-access sin token → 401", async () => {
  const r = await call({ headers: {}, body: JSON.stringify({ action: "get-access" }) });
  assert.equal(r.status, 401);
});

test("get-access inicia la prueba y devuelve la hora del servidor", async () => {
  const r = await call(asUser("get-access", "t1", "nueva@gmail.com"));
  assert.equal(r.body.status, "trial");
  assert.equal(r.body.daysLeft, 7);
  assert.ok(r.body.serverNow);
});

test("get-access ignora userPlan mandado en el body", async () => {
  const r = await call(asUser("get-access", "t2", "otra@gmail.com", { userPlan: "ceo", premiumExpiresAt: Date.now() + 1e10 }));
  assert.equal(r.body.status, "trial");
  assert.equal(get("t2").userPlan, undefined);
});

// ── pagué con otro correo ──
test("'pagué con otro correo' queda como solicitud y NO activa nada", async () => {
  const r = await call(asUser("report-other-email", "u9", "yo@gmail.com", { purchaseEmail: "Mama.Pago@gmail.com", transaction: "hp123456789" }));
  assert.equal(r.status, 200);
  const claim = get("payclaim#u9");
  assert.equal(claim.purchaseEmail.S, "mama.pago@gmail.com");
  assert.equal(claim.transaction.S, "HP123456789");
  assert.equal(claim.status.S, "pendiente");
  assert.equal(get("u9")?.userPlan, undefined);
});

test("'pagué con otro correo' valida los datos", async () => {
  const r = await call(asUser("report-other-email", "u9", "yo@gmail.com", { purchaseEmail: "no-es-correo", transaction: "HP1234567" }));
  assert.equal(r.status, 400);
});

// ── beta ──
function betaSetup(code, extra = {}) {
  const hash = crypto.createHash("sha256").update(code).digest("hex");
  process.env.BETA_CODES = JSON.stringify([{ hash, days: 30, expiry: Date.now() + 1e10, ...extra }]);
}

test("código beta: no pisa un plan pagado", async () => {
  betaSetup("INCUBA");
  const { handler: h } = await import("../mamaceo-payments.js?beta1");
  account("p1", "paga@gmail.com", { userPlan: S("emprendedora"), premiumExpiresAt: N(Date.now() + 100 * DAY) });
  const r = await h(asUser("activate-beta", "p1", "paga@gmail.com", { code: "incuba" }));
  assert.equal(r.statusCode, 400);
  assert.equal(get("p1").userPlan.S, "emprendedora");
});

test("código beta: una vez por persona y con tope total de usos", async () => {
  betaSetup("INCUBA", { maxUses: 2 });
  const { handler: h } = await import("../mamaceo-payments.js?beta2");
  const ok1 = await h(asUser("activate-beta", "b1", "una@gmail.com", { code: "INCUBA" }));
  assert.equal(ok1.statusCode, 200);
  assert.equal(get("b1").userPlan.S, "premium");
  // la misma persona con otra cuenta y su Gmail con puntos → no
  const dup = await h(asUser("activate-beta", "b1b", "u.na@gmail.com", { code: "INCUBA" }));
  assert.equal(dup.statusCode, 400);
  const ok2 = await h(asUser("activate-beta", "b2", "dos@gmail.com", { code: "INCUBA" }));
  assert.equal(ok2.statusCode, 200);
  const full = await h(asUser("activate-beta", "b3", "tres@gmail.com", { code: "INCUBA" }));
  assert.equal(full.statusCode, 400);
  assert.match(JSON.parse(full.body).error, /máximo/);
  assert.equal(get("b3")?.userPlan, undefined);
});

test("código de alumna ESTUDIANTEINCUB ya no da plan, aunque esté en BETA_CODES", async () => {
  account("u9", "alumna@gmail.com");
  const r = await call(asUser("activate-beta", "u9", "alumna@gmail.com", { code: "ESTUDIANTEINCUB" }));
  assert.equal(r.status, 400);
  assert.match(r.body.error, /mismo correo/);
  assert.equal(get("u9").userPlan, undefined);
});

test("alumna que pagó la Ruta antes de tener cuenta recibe el plan CEO al entrar", async () => {
  await call(hotmart("PURCHASE_APPROVED", { email: "nueva@gmail.com", offer: "yek1einx", txn: "HPRN" }));
  account("u10", "nueva@gmail.com");
  const r = await call(asUser("check-pending-hotmart", "u10", "nueva@gmail.com"));
  assert.equal(r.status, 200);
  assert.equal(get("u10").userPlan.S, "ceo");
});
