// Lo que se promete en los planes (src/data/planBenefits.js) tiene que ser
// lo mismo que el servidor deja hacer. Si alguien cambia un límite en un
// lado y no en el otro, esta prueba falla.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { USAGE_LIMITS } from "../../src/lib/planGating.js";
import { AI_MONTHLY_LIMITS, PLAN_BENEFITS } from "../../src/data/planBenefits.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("límite de IA al mes: planBenefits = PLAN_LIMITS de lambda/index.mjs", () => {
  const m = read("../index.mjs").match(/const PLAN_LIMITS = \{([^}]*)\}/);
  const server = Object.fromEntries(m[1].split(",").map((p) => p.split(":").map((x) => x.trim())).filter((p) => p[0]).map(([k, v]) => [k, Number(v)]));
  assert.equal(server.emprendedora, AI_MONTHLY_LIMITS.emprendedora);
  assert.equal(server.ceo, AI_MONTHLY_LIMITS.ceo);
});

test("clientas y movimientos: USAGE_LIMITS (app) = PLAN_ITEM_LIMITS (mamaceo-user-data)", () => {
  const src = read("../mamaceo-user-data.js");
  for (const plan of ["mama", "emprendedora"]) {
    const m = src.match(new RegExp(`${plan}:\\s*\\{\\s*clients:\\s*(\\w+),\\s*movements:\\s*(\\w+)`));
    assert.equal(Number(m[1]), USAGE_LIMITS[plan].clients, `${plan} clients`);
    assert.equal(Number(m[2]), USAGE_LIMITS[plan].movements, `${plan} movements`);
  }
});

test("los planes no prometen cosas retiradas", () => {
  const all = Object.values(PLAN_BENEFITS).flatMap((p) => p.features).join(" | ");
  assert.doesNotMatch(all, /Equipo de trabajo inteligente/i);
  assert.doesNotMatch(all, /Excel/i);
});
