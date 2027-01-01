/**
 * Reglas de los avisos (webhooks) de Hotmart — lógica pura, sin AWS, para
 * poder probarla. La usa mamaceo-payments.js. Ver docs/HOTMART-CONFIG.md.
 *
 * Qué hace cada evento con el acceso:
 *   PURCHASE_APPROVED / PURCHASE_COMPLETE → da o EXTIENDE el plan (mensual +35
 *        días, anual +370), contando desde hoy o desde el vencimiento actual
 *        si todavía no ha vencido. Nunca acorta. Una vez por transacción
 *        (COMPLETE llega después de APPROVED para la misma compra y no suma).
 *   PURCHASE_REFUNDED / PURCHASE_CHARGEBACK → quita el acceso de inmediato.
 *   SUBSCRIPTION_CANCELLATION → NO corta: sigue con acceso hasta su
 *        premiumExpiresAt ya pagado; solo se anota.
 *   PURCHASE_DELAYED (pago atrasado) / PURCHASE_PROTEST (reclamo abierto) /
 *   PURCHASE_CANCELED / PURCHASE_EXPIRED / otros → no cambian el acceso; se anotan.
 *        Si la renovación no llega, el plan vence solo (más GRACE_DAYS).
 */
import crypto from "crypto";

const DAY = 24 * 60 * 60 * 1000;

export const GRANT_EVENTS = ["PURCHASE_APPROVED", "PURCHASE_COMPLETE"];
export const REVOKE_EVENTS = ["PURCHASE_REFUNDED", "PURCHASE_CHARGEBACK"];
export const NOTE_EVENTS = [
  "SUBSCRIPTION_CANCELLATION", "PURCHASE_DELAYED", "PURCHASE_PROTEST",
  "PURCHASE_CANCELED", "PURCHASE_EXPIRED", "PURCHASE_BILLET_PRINTED",
  "PURCHASE_OUT_OF_SHOPPING_CART", "SWITCH_PLAN", "UPDATE_SUBSCRIPTION_CHARGE_DATE",
];

export const MONTHLY_DAYS = 35;  // un mes + margen para que la renovación llegue
export const ANNUAL_DAYS = 370;  // un año + margen
export const SEMESTER_DAYS = 185; // seis meses + margen

/**
 * La Ruta UMP incluye Mamá CEO en el plan CEO mientras la alumna esté activa.
 * Estas son las ofertas de la Ruta en Hotmart (producto G96336279V) y cuántos
 * días da cada pago. Cada renovación extiende el acceso; si la alumna deja de
 * pagar, el plan CEO vence solo, igual que cualquier suscripción.
 * HOTMART_OFFER_MAP, si trae el mismo código, manda sobre esta lista.
 */
export const RUTA_UMP_OFFERS = {
  bqn715ih: MONTHLY_DAYS,  // Ruta mensual
  eqgkdi2m: SEMESTER_DAYS, // Ruta semestral
  yek1einx: ANNUAL_DAYS,   // Ruta anual
};

/** Compara el hottok sin filtrar tiempos. Sin HOTMART_HOTTOK configurado → siempre falso (cerrado). */
export function verifyHottok(received, expected) {
  if (!expected || typeof received !== "string" || !received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function readHottok(event, body) {
  const h = event?.headers || {};
  const lower = Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v]));
  return lower["x-hotmart-hottok"] || lower["x-hotmart-webhook-token"] ||
    body?.hottok || event?.queryStringParameters?.hottok || null;
}

/** ¿Este body es un aviso de Hotmart? (compras traen data.buyer; cancelación de suscripción trae data.subscriber) */
export function isHotmartBody(body) {
  return !!(body && typeof body.event === "string" && body.data &&
    (body.data.buyer || body.data.subscriber || body.data.purchase || body.data.subscription));
}

/** Saca los datos que usamos, aceptando las dos formas conocidas del payload (v1 plano y v2 anidado). */
export function parseHotmart(body) {
  const d = body?.data || {};
  const p = d.purchase || {};
  const email = d.buyer?.email || d.subscriber?.email || d.subscription?.subscriber?.email || null;
  return {
    eventName: String(body?.event || "").toUpperCase(),
    eventId: body?.id ? String(body.id) : null,
    email: typeof email === "string" ? email.trim().toLowerCase() : null,
    offerCode: p.offer?.code || d.offer?.code || null,
    transaction: p.transaction || d.transaction || null,
    status: String(p.status || d.status || "").toUpperCase(),
    subscriberCode: d.subscription?.subscriber?.code || d.subscriber?.code || null,
  };
}

/** grant | revoke | note */
export function classify(eventName) {
  if (GRANT_EVENTS.includes(eventName)) return "grant";
  if (REVOKE_EVENTS.includes(eventName)) return "revoke";
  return "note";
}

export function parseOfferMap(json) {
  try {
    const m = JSON.parse(json || "{}");
    return m && typeof m === "object" && !Array.isArray(m) ? m : {};
  } catch {
    return {};
  }
}

export function parseList(str) {
  return String(str || "").split(",").map((x) => x.trim()).filter(Boolean);
}

const VALID_PLANS = ["mama", "emprendedora", "ceo"];

/**
 * Plan y días de una oferta. Oferta desconocida → null (NO se regala ningún
 * plan por defecto; el webhook lo anota en el log para que lo agregues al mapa).
 */
export function planForOffer(offerCode, offerMap, annualOffers) {
  if (!offerCode) return null;
  const plan = offerMap[offerCode];
  if (VALID_PLANS.includes(plan)) {
    return { plan, days: annualOffers.includes(offerCode) ? ANNUAL_DAYS : MONTHLY_DAYS };
  }
  if (plan === undefined && Object.prototype.hasOwnProperty.call(RUTA_UMP_OFFERS, offerCode)) {
    return { plan: "ceo", days: RUTA_UMP_OFFERS[offerCode] };
  }
  return null;
}

/** Nuevo vencimiento: desde hoy, o desde el vencimiento actual si todavía no vence. Nunca acorta. */
export function extendExpiry(currentExpiresAt, now, days) {
  const current = Number(currentExpiresAt) || 0;
  return Math.max(current, now) + days * DAY;
}
