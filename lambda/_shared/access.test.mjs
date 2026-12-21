// Pruebas del acceso (prueba de 7 días / pagadas / vencidas). Correr con:
//   node --test lambda/
// No tocan AWS: usan un almacenamiento falso en memoria.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  accessConfig, normalizeEmail, computeAccess, getAccess, isAdminIdentity,
  rawStore, checkTrialAi, TRIAL_EMAIL_PREFIX,
} from "./access.mjs";

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.parse("2027-01-10T12:00:00Z");
const cfg = (over = {}) => accessConfig({ ...over });

/** Tabla falsa que imita las condiciones que usa rawStore. */
function fakeTable() {
  const rows = new Map();
  const fail = () => { const e = new Error("DynamoDB 400: ConditionalCheckFailedException"); throw e; };
  const call = async (action, p) => {
    const id = action === "PutItem" ? p.Item.user_id.S : p.Key.user_id.S;
    const row = rows.get(id);
    const vals = p.ExpressionAttributeValues || {};
    if (action === "GetItem") return row ? { Item: structuredClone(row) } : {};
    if (action === "PutItem") {
      if (row && !(row.trialOwner && row.trialOwner.S === vals[":me"].S)) fail();
      rows.set(id, structuredClone(p.Item));
      return {};
    }
    if (action === "UpdateItem") {
      const r = row ? structuredClone(row) : { user_id: { S: id } };
      const cond = p.ConditionExpression || "";
      if (cond.includes("attribute_not_exists(trialStartedAt)") && r.trialStartedAt) fail();
      if (cond.includes("trialAiCount < :lim") && r.trialAiCount && Number(r.trialAiCount.N) >= Number(vals[":lim"].N)) fail();
      const ex = p.UpdateExpression;
      if (ex.startsWith("ADD trialAiCount")) r.trialAiCount = { N: String((r.trialAiCount ? Number(r.trialAiCount.N) : 0) + 1) };
      if (ex.includes("trialStartedAt = :s")) { r.trialStartedAt = vals[":s"]; r.trialEndsAt = vals[":e"]; }
      if (ex.includes("trialDenied = :r")) r.trialDenied = vals[":r"];
      rows.set(id, r);
      return {};
    }
    throw new Error("acción no soportada " + action);
  };
  return { rows, store: rawStore(call, "user_states") };
}

const who = (email) => ({ email, emailVerified: true, groups: [] });

test("normaliza correos: Gmail sin puntos ni +alias", () => {
  assert.equal(normalizeEmail("Ana.Perez+prueba@Gmail.com"), "anaperez@gmail.com");
  assert.equal(normalizeEmail("ana.perez@googlemail.com"), "anaperez@gmail.com");
  assert.equal(normalizeEmail("ana.perez+x@empresa.co"), "ana.perez@empresa.co");
  assert.equal(normalizeEmail("no-es-correo"), null);
  assert.equal(normalizeEmail(undefined), null);
});

test("primera llamada inicia la prueba de 7 días con el plan de prueba", async () => {
  const { store, rows } = fakeTable();
  const a = await getAccess(store, "u1", { identity: who("ana@gmail.com"), now: T0, config: cfg() });
  assert.equal(a.status, "trial");
  assert.equal(a.plan, "emprendedora");
  assert.equal(a.trialEndsAt, T0 + 7 * DAY);
  assert.equal(a.daysLeft, 7);
  assert.ok(rows.has(TRIAL_EMAIL_PREFIX + "ana@gmail.com"));
});

test("día 6: sigue en prueba; día 8: vencida", async () => {
  const { store } = fakeTable();
  await getAccess(store, "u1", { identity: who("ana@gmail.com"), now: T0, config: cfg() });
  const d6 = await getAccess(store, "u1", { identity: who("ana@gmail.com"), now: T0 + 6 * DAY, config: cfg() });
  assert.equal(d6.status, "trial");
  assert.equal(d6.daysLeft, 1);
  assert.equal(d6.hoursLeft, 24);
  const d8 = await getAccess(store, "u1", { identity: who("ana@gmail.com"), now: T0 + 8 * DAY, config: cfg() });
  assert.equal(d8.status, "expired");
  assert.equal(d8.reason, "trial_ended");
});

test("es idempotente: llamar muchas veces no reinicia la prueba", async () => {
  const { store } = fakeTable();
  await getAccess(store, "u1", { identity: who("ana@gmail.com"), now: T0, config: cfg() });
  const again = await getAccess(store, "u1", { identity: who("ana@gmail.com"), now: T0 + 3 * DAY, config: cfg() });
  assert.equal(again.trialEndsAt, T0 + 7 * DAY);
});

test("otra cuenta con el mismo correo normalizado NO recibe otra prueba", async () => {
  const { store } = fakeTable();
  await getAccess(store, "u1", { identity: who("ana.perez@gmail.com"), now: T0, config: cfg() });
  const dup = await getAccess(store, "u2", { identity: who("anaperez+2@gmail.com"), now: T0 + DAY, config: cfg() });
  assert.equal(dup.status, "expired");
  assert.equal(dup.reason, "trial_used");
  // y se queda así (no se reintenta a la siguiente llamada)
  const dup2 = await getAccess(store, "u2", { identity: who("anaperez+2@gmail.com"), now: T0 + 2 * DAY, config: cfg() });
  assert.equal(dup2.reason, "trial_used");
});

test("pagada vigente gana sobre la prueba, y no gasta la prueba", async () => {
  const { store, rows } = fakeTable();
  rows.set("u1", { user_id: { S: "u1" }, userPlan: { S: "emprendedora" }, premiumExpiresAt: { N: String(T0 + 300 * DAY) } });
  const a = await getAccess(store, "u1", { identity: who("andrea@gmail.com"), now: T0, config: cfg() });
  assert.equal(a.status, "paid");
  assert.equal(a.plan, "emprendedora");
  assert.ok(!rows.has(TRIAL_EMAIL_PREFIX + "andrea@gmail.com"));
});

test("pagada vencida (más allá de los días de gracia) = vencida", () => {
  const item = { userPlan: "ceo", premiumExpiresAt: T0 - 4 * DAY };
  const a = computeAccess(item, T0, cfg());
  assert.equal(a.status, "expired");
  assert.equal(a.reason, "paid_expired");
});

test("pagada dentro de los días de gracia sigue activa con inGrace", () => {
  const a = computeAccess({ userPlan: "mama", premiumExpiresAt: T0 - 2 * DAY }, T0, cfg());
  assert.equal(a.status, "paid");
  assert.equal(a.inGrace, true);
});

test("pagó durante la prueba: queda pagada aunque la prueba siga", () => {
  const a = computeAccess({ trialStartedAt: T0, trialEndsAt: T0 + 7 * DAY, userPlan: "mama", premiumExpiresAt: T0 + 35 * DAY }, T0 + DAY, cfg());
  assert.equal(a.status, "paid");
  assert.equal(a.plan, "mama");
});

test("pagó después de vencer la prueba: se desbloquea", () => {
  const a = computeAccess({ trialStartedAt: T0, trialEndsAt: T0 + 7 * DAY, userPlan: "mama", premiumExpiresAt: T0 + 40 * DAY }, T0 + 10 * DAY, cfg());
  assert.equal(a.status, "paid");
});

test("ignora el plan escrito dentro del blob data (lo controla la usuaria)", () => {
  const a = computeAccess({ data: { userPlan: "ceo", premiumExpiresAt: T0 + 999 * DAY }, trialStartedAt: T0 - 20 * DAY, trialEndsAt: T0 - 13 * DAY }, T0, cfg());
  assert.equal(a.status, "expired");
});

test("plan con nombre inventado no cuenta como pagado", () => {
  const a = computeAccess({ userPlan: "superplan", premiumExpiresAt: T0 + 10 * DAY, trialStartedAt: T0 - 20 * DAY, trialEndsAt: T0 - 13 * DAY }, T0, cfg());
  assert.equal(a.status, "expired");
});

test("TRIAL_DAYS=0 → sin prueba", async () => {
  const { store } = fakeTable();
  const a = await getAccess(store, "u1", { identity: who("ana@gmail.com"), now: T0, config: cfg({ TRIAL_DAYS: "0" }) });
  assert.equal(a.status, "expired");
  assert.equal(a.reason, "no_trial");
});

test("MIGRATE_FREE_TRIAL=true: cuenta gratis existente recibe UNA prueba desde el despliegue", async () => {
  const { store, rows } = fakeTable();
  rows.set("old", { user_id: { S: "old" }, userPlan: { S: "free" }, updatedAt: { S: "2026-09-01T00:00:00Z" } });
  const a = await getAccess(store, "old", { identity: who("vieja@gmail.com"), now: T0, config: cfg({ TRIAL_LAUNCH_AT: "2027-01-01" }) });
  assert.equal(a.status, "trial");
  assert.equal(a.trialEndsAt, T0 + 7 * DAY);
});

test("MIGRATE_FREE_TRIAL=false: cuenta anterior al lanzamiento no recibe prueba", async () => {
  const { store, rows } = fakeTable();
  rows.set("old", { user_id: { S: "old" }, updatedAt: { S: "2026-09-01T00:00:00Z" } });
  const a = await getAccess(store, "old", { identity: who("vieja@gmail.com"), now: T0, config: cfg({ MIGRATE_FREE_TRIAL: "false", TRIAL_LAUNCH_AT: "2027-01-01" }) });
  assert.equal(a.status, "expired");
  assert.equal(a.reason, "no_trial");
});

test("admin solo por token verificado (grupo o correo verificado en ADMIN_EMAILS)", async () => {
  const c = cfg({ ADMIN_EMAILS: "Jefa@Ejemplo.com" });
  assert.equal(isAdminIdentity({ email: "jefa@ejemplo.com", emailVerified: true }, c), true);
  assert.equal(isAdminIdentity({ email: "jefa@ejemplo.com", emailVerified: false }, c), false);
  assert.equal(isAdminIdentity({ email: "otra@ejemplo.com", emailVerified: true, groups: ["admin"] }, c), true);
  assert.equal(isAdminIdentity(null, c), false);
  const { store } = fakeTable();
  const a = await getAccess(store, "u1", { identity: { email: "jefa@ejemplo.com", emailVerified: true }, now: T0, config: c });
  assert.equal(a.status, "admin");
});

test("sin userId → vencida (nunca se adivina la cuenta)", async () => {
  const { store } = fakeTable();
  const a = await getAccess(store, null, { identity: who("ana@gmail.com"), now: T0, config: cfg() });
  assert.equal(a.status, "expired");
});

test("TRIAL_AI_LIMIT: en prueba se corta al llegar al tope; pagada no cuenta", async () => {
  const { store } = fakeTable();
  const c = cfg({ TRIAL_AI_LIMIT: "3" });
  const trial = await getAccess(store, "u1", { identity: who("ana@gmail.com"), now: T0, config: c });
  const results = [];
  for (let i = 0; i < 5; i++) results.push(await checkTrialAi(store, "u1", trial, c));
  assert.deepEqual(results, [true, true, true, false, false]);
  assert.equal(await checkTrialAi(store, "u1", { status: "paid" }, c), true);
});

test("identityFromClaims lee correo verificado y grupos del authorizer", async () => {
  const { identityFromClaims } = await import("./access.mjs");
  const id = identityFromClaims({ requestContext: { authorizer: { jwt: { claims: {
    sub: "abc", email: "a@b.co", email_verified: "true", "cognito:groups": "[admin otro]" } } } } });
  assert.deepEqual(id, { sub: "abc", email: "a@b.co", emailVerified: true, groups: ["admin", "otro"] });
  const none = identityFromClaims({});
  assert.equal(none.sub, null);
  assert.equal(none.emailVerified, false);
});

test("interruptor ACCESS_ENFORCE=false: vencida sigue vencida pero no se bloquea", async () => {
  const { hasAccess } = await import("./access.mjs");
  const { store, rows } = fakeTable();
  rows.set("v", { user_id: { S: "v" }, trialStartedAt: { N: String(T0 - 20 * DAY) }, trialEndsAt: { N: String(T0 - 13 * DAY) } });
  const off = await getAccess(store, "v", { identity: who("v@gmail.com"), now: T0, config: cfg({ ACCESS_ENFORCE: "false" }) });
  assert.equal(off.status, "expired");
  assert.equal(off.enforced, false);
  assert.equal(hasAccess(off), true);
  const on = await getAccess(store, "v", { identity: who("v@gmail.com"), now: T0, config: cfg() });
  assert.equal(on.enforced, true);
  assert.equal(hasAccess(on), false);
});
