// Pruebas de mamaceo-user-data.js con la prueba vencida / vigente.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createFakeDynamo } from "./fakeDynamo.mjs";

const fake = createFakeDynamo();
globalThis.__fakeDynamo = fake;
const { handler } = await import("../mamaceo-user-data.js");
const DAY = 24 * 60 * 60 * 1000;
const S = (s) => ({ S: s });
const N = (n) => ({ N: String(n) });
const ev = (method, sub, body) => ({
  requestContext: { http: { method }, authorizer: { jwt: { claims: { sub, email: sub + "@gmail.com", email_verified: "true" } } } },
  headers: {},
  body: body ? JSON.stringify(body) : undefined,
});
const expiredRow = (id) => fake.rows.set(id, {
  user_id: S(id), data: { M: { tasks: { L: [] } } },
  trialStartedAt: N(Date.now() - 9 * DAY), trialEndsAt: N(Date.now() - 2 * DAY),
});

beforeEach(() => fake.rows.clear());

test("vencida: guardar → 402; leer y borrar la cuenta siguen permitidos", async () => {
  expiredRow("v1");
  const save = await handler(ev("POST", "v1", { data: { tasks: [1] } }));
  assert.equal(save.statusCode, 402);
  assert.equal(JSON.parse(save.body).error, "trial_expirado");
  assert.equal((await handler(ev("GET", "v1"))).statusCode, 200);
  assert.equal((await handler(ev("DELETE", "v1"))).statusCode, 200);
  assert.equal(fake.rows.get("v1"), undefined);
});

test("nueva: el primer guardado inicia la prueba y guarda", async () => {
  const r = await handler(ev("POST", "n1", { data: { tasks: [1] } }));
  assert.equal(r.statusCode, 200);
  assert.ok(fake.rows.get("n1").trialEndsAt);
});

test("campos de plan/prueba mandados por la app se descartan", async () => {
  await handler(ev("POST", "n2", { data: { tasks: [1], userPlan: "ceo", premiumExpiresAt: 9e15, trialEndsAt: 9e15 } }));
  const row = fake.rows.get("n2");
  assert.equal(row.userPlan, undefined);
  assert.equal(row.data.M.userPlan, undefined);
  assert.equal(row.data.M.trialEndsAt, undefined);
  assert.ok(Number(row.trialEndsAt.N) < Date.now() + 8 * DAY);
});
