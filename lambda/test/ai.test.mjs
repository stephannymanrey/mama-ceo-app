// Pruebas del candado de acceso en index.mjs (IA). fetch se simula: DynamoDB
// va a la tabla falsa y Claude responde un JSON fijo. No gasta nada real.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createFakeDynamo } from "./fakeDynamo.mjs";

const fake = createFakeDynamo();
let claudeCalls = 0;
globalThis.fetch = async (url, opts = {}) => {
  if (String(url).includes("dynamodb")) {
    const action = opts.headers["x-amz-target"].split(".")[1];
    try {
      const out = await fake.send({ constructor: { __fakeType: action }, input: JSON.parse(opts.body) });
      return new Response(JSON.stringify(out), { status: 200 });
    } catch (e) {
      return new Response(JSON.stringify({ __type: "com.amazonaws.dynamodb.v20120810#" + e.name, message: e.message }), { status: 400 });
    }
  }
  if (String(url).includes("anthropic")) {
    claudeCalls++;
    return new Response(JSON.stringify({ content: [{ text: '{"mensaje":"hola"}' }], usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
  }
  throw new Error("fetch inesperado " + url);
};
process.env.ANTHROPIC_API_KEY = "test";
process.env.AWS_ACCESS_KEY_ID = "x";
process.env.AWS_SECRET_ACCESS_KEY = "y";
process.env.TRIAL_AI_LIMIT = "2";

const { handler } = await import("../index.mjs");
const DAY = 24 * 60 * 60 * 1000;
const S = (s) => ({ S: s });
const N = (n) => ({ N: String(n) });

const ev = (sub, email, body) => ({
  requestContext: { http: { method: "POST" }, authorizer: { jwt: { claims: { sub, email, email_verified: "true" } } } },
  headers: { origin: "https://www.mamaceoapp.co" },
  body: JSON.stringify(body),
});
const followup = { type: "followup", context: { nombre: "Ana", etapa: "Lead tibio" } };
const call = async (e) => { const r = await handler(e); return { status: r.statusCode, body: JSON.parse(r.body || "null") }; };

beforeEach(() => { fake.rows.clear(); claudeCalls = 0; });

test("prueba vencida → 402 trial_expirado y no llama a Claude", async () => {
  fake.rows.set("v1", { user_id: S("v1"), trialStartedAt: N(Date.now() - 9 * DAY), trialEndsAt: N(Date.now() - 2 * DAY) });
  const r = await call(ev("v1", "v@gmail.com", followup));
  assert.equal(r.status, 402);
  assert.equal(r.body.error, "trial_expirado");
  assert.equal(claudeCalls, 0);
});

test("plan 'ceo' escrito en el blob data NO da acceso (antes sí)", async () => {
  fake.rows.set("h1", { user_id: S("h1"), data: { M: { userPlan: S("ceo") } }, trialStartedAt: N(Date.now() - 9 * DAY), trialEndsAt: N(Date.now() - 2 * DAY) });
  const r = await call(ev("h1", "h@gmail.com", followup));
  assert.equal(r.status, 402);
});

test("en prueba: Studio funciona hasta TRIAL_AI_LIMIT y luego 429 limite_prueba", async () => {
  const a = await call(ev("t1", "t@gmail.com", followup));
  const b = await call(ev("t1", "t@gmail.com", followup));
  const c = await call(ev("t1", "t@gmail.com", followup));
  assert.equal(a.status, 200);
  assert.equal(a.body.result.mensaje, "hola");
  assert.equal(b.status, 200);
  assert.equal(c.status, 429);
  assert.equal(c.body.error, "limite_prueba");
  assert.equal(claudeCalls, 2);
});

test("pagada: no cuenta contra el tope de prueba", async () => {
  fake.rows.set("p1", { user_id: S("p1"), userPlan: S("emprendedora"), premiumExpiresAt: N(Date.now() + 30 * DAY) });
  for (let i = 0; i < 3; i++) assert.equal((await call(ev("p1", "p@gmail.com", followup))).status, 200);
});

test("plan Mamá pagado no entra a Studio (403), como antes", async () => {
  fake.rows.set("m1", { user_id: S("m1"), userPlan: S("mama"), premiumExpiresAt: N(Date.now() + 30 * DAY) });
  const r = await call(ev("m1", "m@gmail.com", followup));
  assert.equal(r.status, 403);
});

test("Vision Board (mini app) sigue disponible con la prueba vencida", async () => {
  fake.rows.set("v2", { user_id: S("v2"), trialStartedAt: N(Date.now() - 9 * DAY), trialEndsAt: N(Date.now() - 2 * DAY) });
  const r = await call(ev("v2", "v2@gmail.com", { type: "visionIllustration", context: {} }));
  assert.notEqual(r.status, 402);
});

test("sin sesión → 401", async () => {
  const r = await call({ requestContext: { http: { method: "POST" } }, headers: {}, body: JSON.stringify(followup) });
  assert.equal(r.status, 401);
});

test("la sesión de una usuaria nunca lee ni escribe la cuenta de otra", async () => {
  fake.rows.set("otra", { user_id: S("otra"), userPlan: S("ceo"), premiumExpiresAt: N(Date.now() + 99 * DAY) });
  const r = await call(ev("yo", "yo@gmail.com", { ...followup, userId: "otra" }));
  assert.equal(r.status, 200); // yo recibo MI prueba
  assert.ok(fake.rows.get("yo").trialStartedAt);
  assert.equal(fake.rows.get("otra").trialAiCount, undefined);
});
