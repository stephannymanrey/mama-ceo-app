// Bandeja de correos (mamaceo-movements-sync.js): bancos de confianza y código de Gmail.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createFakeDynamo } from "./fakeDynamo.mjs";

const fake = createFakeDynamo();
globalThis.__fakeDynamo = fake;
const { handler } = await import("../mamaceo-movements-sync.js");

const S = (s) => ({ S: s });
const N = (n) => ({ N: String(n) });
const ev = (sub, body) => ({
  requestContext: { http: { method: "POST" }, authorizer: { jwt: { claims: { sub, email: `${sub}@gmail.com`, email_verified: "true" } } } },
  headers: { origin: "https://www.mamaceoapp.co" },
  body: JSON.stringify(body),
});
const call = async (e) => { const r = await handler(e); return { status: r.statusCode, body: JSON.parse(r.body || "null") }; };
const put = (o) => fake.rows.set(o.user_id.S + (o.item_id ? "|" + o.item_id.S : ""), o);

beforeEach(() => fake.rows.clear());

test("la bandeja solo devuelve movimientos; aparte el código de Gmail y los bancos de confianza", async () => {
  put({ user_id: S("u1"), item_id: S("pend#1"), type: S("expense"), amount: N(1000), createdAt: N(1) });
  put({ user_id: S("u1"), item_id: S("pend#2"), type: S("income"), amount: N(5000), createdAt: N(2) });
  put({ user_id: S("u1"), item_id: S("seen#abc") });
  put({ user_id: S("u1"), item_id: S("settings#trusted"), domains: { L: [S("bancolombia.com.co")] } });
  put({ user_id: S("u1"), item_id: S("gmailconfirm#5"), kind: S("gmail-confirm"), code: S("123456789"), createdAt: N(5) });
  put({ user_id: S("otra"), item_id: S("pend#9"), type: S("expense"), amount: N(1), createdAt: N(9) });

  const r = await call(ev("u1", { action: "list-pending" }));
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.pending.map((p) => p.item_id), ["pend#2", "pend#1"]);
  assert.deepEqual(r.body.trusted, ["bancolombia.com.co"]);
  assert.equal(r.body.gmailConfirm.code, "123456789");
});

test('"este es mi banco": guarda el dominio de la organización y se puede quitar', async () => {
  let r = await call(ev("u1", { action: "trust-sender", domain: "notificaciones.bancolombia.com.co" }));
  assert.deepEqual(r.body.trusted, ["bancolombia.com.co"]);
  r = await call(ev("u1", { action: "trust-sender", domain: "alertas.bbva.mx" }));
  assert.deepEqual(r.body.trusted.sort(), ["bancolombia.com.co", "bbva.mx"]);
  r = await call(ev("u1", { action: "untrust-sender", domain: "bbva.mx" }));
  assert.deepEqual(r.body.trusted, ["bancolombia.com.co"]);
  r = await call(ev("u1", { action: "trust-sender", domain: "nada" }));
  assert.equal(r.status, 400);
  r = await call(ev("u1", { action: "trust-sender", domain: "gmail.com" }));
  assert.equal(r.status, 400);
  // Otra usuaria no ve los bancos de u1.
  r = await call(ev("u2", { action: "list-pending" }));
  assert.deepEqual(r.body.trusted, []);
});

test("descartar: solo movimientos o códigos, nunca los ajustes", async () => {
  put({ user_id: S("u1"), item_id: S("settings#trusted"), domains: { L: [S("nu.com.co")] } });
  put({ user_id: S("u1"), item_id: S("pend#1"), type: S("expense"), amount: N(1), createdAt: N(1) });
  assert.equal((await call(ev("u1", { action: "discard", itemId: "settings#trusted" }))).status, 400);
  assert.equal((await call(ev("u1", { action: "discard", itemId: "pend#1" }))).status, 200);
  assert.ok(fake.rows.has("u1|settings#trusted"));
  assert.ok(!fake.rows.has("u1|pend#1"));
});

test("cada banco guarda a dónde van sus movimientos: personal, negocio o los dos", async () => {
  let r = await call(ev("u1", { action: "trust-sender", domain: "davivienda.com", destination: "business" }));
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.trustedDest, { "davivienda.com": "business" });
  r = await call(ev("u1", { action: "trust-sender", domain: "alertas.bancolombia.com.co" }));
  assert.deepEqual(r.body.trustedDest, { "davivienda.com": "business", "bancolombia.com.co": "home" });
  r = await call(ev("u1", { action: "trust-sender", domain: "davivienda.com", destination: "both" }));
  assert.equal(r.body.trustedDest["davivienda.com"], "both");
  r = await call(ev("u1", { action: "trust-sender", domain: "davivienda.com", destination: "cualquiera" }));
  assert.equal(r.status, 400);
  r = await call(ev("u1", { action: "list-pending" }));
  assert.deepEqual(r.body.trustedDest, { "davivienda.com": "both", "bancolombia.com.co": "home" });
  r = await call(ev("u1", { action: "untrust-sender", domain: "davivienda.com" }));
  assert.deepEqual(r.body.trusted, ["bancolombia.com.co"]);
  assert.deepEqual(r.body.trustedDest, { "bancolombia.com.co": "home" });
});
