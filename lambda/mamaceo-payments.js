/**
 * Lambda: mamaceo-payments  (ES Module — para index.mjs en Node 22)
 * Acción se pasa en body.action, excepto el webhook de Hotmart que se detecta
 * por el campo `event` en el body.
 *
 * Deploy: subir como .zip con este archivo renombrado a index.mjs +
 * la carpeta _shared/ al lado (ver lambda/README.md y docs/AWS-CAMBIOS.md).
 *
 * Variables de entorno (ver docs/HOTMART-CONFIG.md):
 *   HOTMART_HOTTOK        — OBLIGATORIO. Sin él, el webhook rechaza todo (500, Hotmart reintenta).
 *   HOTMART_OFFER_MAP     — JSON {"codigoOferta":"mama"|"emprendedora"|"ceo", ...}
 *   HOTMART_ANNUAL_OFFERS — códigos de ofertas anuales separados por coma (dan 370 días)
 *   TRIAL_DAYS, TRIAL_PLAN, TRIAL_AI_LIMIT, GRACE_DAYS, MIGRATE_FREE_TRIAL,
 *   TRIAL_LAUNCH_AT, ADMIN_EMAILS — ver docs/PATRON-PRUEBA-Y-ACCESO.md
 *   BETA_CODES, BETA_MAX_USES — códigos de la incubadora/academia
 *   DYNAMODB_TABLE        — nombre de la tabla (user_states)
 *
 * Acciones:
 *   get-access            — ¿qué acceso tengo? (inicia la prueba la primera vez)
 *   check-pending-hotmart — mueve a mi cuenta una compra hecha antes de registrarme
 *   report-other-email    — "pagué con otro correo": queda como solicitud para revisar a mano
 *   activate-beta         — código de la incubadora/academia
 *   save-email            — guarda el correo para emparejar compras de Hotmart
 *   (webhook Hotmart)     — sin action, con body.event
 */

import crypto from "crypto";
import { DynamoDBClient, UpdateItemCommand, ScanCommand, GetItemCommand, PutItemCommand, DeleteItemCommand } from "@aws-sdk/client-dynamodb";
import { respond } from "./_shared/respond.mjs";
import { getMethod } from "./_shared/auth.mjs";
import { verifyIdToken } from "./_shared/verifyJwt.mjs";
import { checkAndIncrUserDailyLimit } from "./_shared/rateLimit.mjs";
import { accessConfig, getAccess, computeAccess, sdkStore, normalizeEmail } from "./_shared/access.mjs";
import {
  verifyHottok, readHottok, isHotmartBody, parseHotmart, classify,
  parseOfferMap, parseList, planForOffer, extendExpiry,
} from "./_shared/hotmart.mjs";

const dynamo = new DynamoDBClient({ region: process.env.AWS_REGION || "us-east-1" });
const TABLE  = process.env.DYNAMODB_TABLE || "user_states";
const METHODS = "POST,OPTIONS";
const DAY = 24 * 60 * 60 * 1000;
const store = sdkStore(dynamo, { GetItemCommand, UpdateItemCommand, PutItemCommand }, TABLE);

// Códigos beta (incubadora / Academia UMP) — viven SOLO aquí, nunca en el bundle del cliente.
// maxUses: cuántas personas en total pueden usar cada código (BETA_MAX_USES por defecto).
let BETA_CODES = [
  { hash: "1df2627e3ac0f8268c070acdbf13b0d354f16f2c38bf873dee2d54b86af13440", days: 90, expiry: new Date("2026-12-31T23:59:59").getTime() },
  { hash: "42f8fdb0a7354c04e994970759b87588906eccb7741c9bc5a7dd52471f7961bf", days: 30, expiry: new Date("2027-12-31T23:59:59").getTime() },
  { hash: "e838734981031ac5ebe63fc160b956a2b17c3e34768c34d73c4f3b2ff20d71d9", days: 30, expiry: new Date("2027-12-31T23:59:59").getTime() },
];
try { if (process.env.BETA_CODES) BETA_CODES = JSON.parse(process.env.BETA_CODES); } catch {}
const BETA_MAX_USES = Number(process.env.BETA_MAX_USES) > 0 ? Number(process.env.BETA_MAX_USES) : 50;
const BETA_PLAN = "premium";

// Código de alumna de la Ruta UMP, retirado en enero de 2027: el plan CEO de
// alumna llega solo con los pagos de la Ruta en Hotmart (RUTA_UMP_OFFERS en
// _shared/hotmart.mjs), así que vence si la alumna deja de pagar. El código ya
// no da plan aunque siga en BETA_CODES. Quien ya lo usó conserva su tiempo.
const RETIRED_BETA_HASHES = ["2cbab18df451e78c44cb4e4ed8cd5094490268b99f0cea9bf28fc5421c31b3e8"];
const RUTA_CODE_MESSAGE = "Tu plan CEO de alumna de la Ruta UMP ya no necesita código: se activa solo cuando entras a Mamá CEO con el mismo correo con el que pagaste la Ruta.";
const BETA_ATTEMPTS_PER_DAY = 20;

function hashBetaCode(str) {
  return crypto.createHash("sha256").update(str).digest("hex");
}

function maskEmail(email) {
  if (!email || typeof email !== "string" || !email.includes("@")) return "***";
  const [user, domain] = email.split("@");
  return `${user.slice(0, 2)}***@${domain}`;
}

function isConditionalFail(e) {
  return e?.name === "ConditionalCheckFailedException" || /ConditionalCheckFailed/.test(e?.message || "");
}

/**
 * Cuentas que corresponden a un correo de compra (userEmail o hotmartEmail).
 * Recorre TODA la tabla con paginación (antes solo leía la primera página).
 * Puede haber más de una (ej. la misma persona con Google y con contraseña).
 */
async function findUserIdsByEmail(email) {
  const e = email.toLowerCase();
  const ids = [];
  let ExclusiveStartKey;
  do {
    const r = await dynamo.send(new ScanCommand({
      TableName: TABLE,
      FilterExpression: "userEmail = :e OR hotmartEmail = :e",
      ExpressionAttributeValues: { ":e": { S: e } },
      ProjectionExpression: "user_id",
      ExclusiveStartKey,
    }));
    for (const it of r.Items || []) {
      const id = it.user_id?.S;
      if (id && !id.includes("#") && !id.startsWith("pending_")) ids.push(id);
    }
    ExclusiveStartKey = r.LastEvaluatedKey;
  } while (ExclusiveStartKey && ids.length < 5);
  return ids.slice(0, 5);
}

async function readPlanAttrs(userId) {
  const r = await dynamo.send(new GetItemCommand({
    TableName: TABLE,
    Key: { user_id: { S: userId } },
    ProjectionExpression: "userPlan, premiumExpiresAt",
    ConsistentRead: true,
  }));
  return {
    plan: r.Item?.userPlan?.S || "free",
    expiresAt: Number(r.Item?.premiumExpiresAt?.N || 0),
  };
}

// ── Idempotencia: cada transacción de Hotmart se aplica una sola vez por tipo ──
async function claimOnce(key, info) {
  try {
    await dynamo.send(new PutItemCommand({
      TableName: TABLE,
      Item: { user_id: { S: key }, createdAt: { N: String(Date.now()) }, info: { S: info.slice(0, 300) } },
      ConditionExpression: "attribute_not_exists(user_id)",
    }));
    return true;
  } catch (e) {
    if (isConditionalFail(e)) return false;
    throw e;
  }
}
async function releaseClaim(key) {
  try { await dynamo.send(new DeleteItemCommand({ TableName: TABLE, Key: { user_id: { S: key } } })); } catch {}
}

async function grantToUser(userId, plan, days, email, transaction) {
  const now = Date.now();
  const cur = await readPlanAttrs(userId);
  const premiumExpiresAt = extendExpiry(cur.expiresAt, now, days);
  await dynamo.send(new UpdateItemCommand({
    TableName: TABLE,
    Key: { user_id: { S: userId } },
    UpdateExpression: "SET userPlan = :p, premiumExpiresAt = :e, hotmartEmail = :he, lastHotmartTxn = :t, paidAt = :now REMOVE subscriptionCanceledAt, paymentDelayedAt",
    ExpressionAttributeValues: {
      ":p": { S: plan }, ":e": { N: String(premiumExpiresAt) },
      ":he": { S: email }, ":t": { S: transaction || "-" }, ":now": { N: String(now) },
    },
  }));
  return premiumExpiresAt;
}

async function revokeUser(userId, reason) {
  await dynamo.send(new UpdateItemCommand({
    TableName: TABLE,
    Key: { user_id: { S: userId } },
    UpdateExpression: "SET userPlan = :f, premiumExpiresAt = :z, revokedReason = :r, revokedAt = :now",
    ExpressionAttributeValues: { ":f": { S: "free" }, ":z": { N: "0" }, ":r": { S: reason }, ":now": { N: String(Date.now()) } },
  }));
}

async function noteUser(userId, eventName) {
  const attr = eventName === "SUBSCRIPTION_CANCELLATION" ? "subscriptionCanceledAt"
    : eventName === "PURCHASE_DELAYED" ? "paymentDelayedAt" : "lastHotmartNote";
  const val = attr === "lastHotmartNote" ? { S: `${eventName}@${new Date().toISOString()}` } : { N: String(Date.now()) };
  await dynamo.send(new UpdateItemCommand({
    TableName: TABLE,
    Key: { user_id: { S: userId } },
    UpdateExpression: `SET ${attr} = :v`,
    ExpressionAttributeValues: { ":v": val },
  }));
}

async function handleHotmart(event, body) {
  if (!process.env.HOTMART_HOTTOK) {
    // Cerrado por seguridad: sin token configurado cualquiera podría regalarse un plan.
    console.error("HOTMART_HOTTOK no está configurado — webhook rechazado. Configúralo en la Lambda.");
    return respond(500, { error: "webhook no configurado" }, event, METHODS);
  }
  if (!verifyHottok(readHottok(event, body), process.env.HOTMART_HOTTOK)) {
    console.error("Hotmart: hottok inválido");
    return respond(401, { error: "Unauthorized" }, event, METHODS);
  }

  const h = parseHotmart(body);
  const kind = classify(h.eventName);
  console.log(JSON.stringify({ hotmart: h.eventName, kind, email: maskEmail(h.email), offer: h.offerCode, txn: h.transaction, status: h.status }));

  if (!h.email) return respond(200, { received: true, note: "sin email" }, event, METHODS);

  const offerMap = parseOfferMap(process.env.HOTMART_OFFER_MAP);
  const annual = parseList(process.env.HOTMART_ANNUAL_OFFERS || "56ccbjyb,03099551,sd3qm0jg");

  let grant = null;
  if (kind === "grant") {
    grant = planForOffer(h.offerCode, offerMap, annual);
    if (!grant) {
      // NO se regala un plan por defecto. 200 para que Hotmart no reintente; queda en el log.
      console.error(`HOTMART OFERTA DESCONOCIDA: "${h.offerCode}" (txn ${h.transaction}, ${maskEmail(h.email)}). Agrégala a HOTMART_OFFER_MAP y actívala a mano con set-plan.`);
      return respond(200, { received: true, note: "oferta no mapeada" }, event, METHODS);
    }
  }

  // Una vez por transacción y tipo (grant/revoke). Sin número de transacción, usar el id del evento.
  const ref = h.transaction || h.eventId;
  const claimKey = kind !== "note" && ref ? `hotmart#${kind}#${ref}` : null;
  if (claimKey && !(await claimOnce(claimKey, `${h.eventName} ${maskEmail(h.email)}`))) {
    console.log(`Hotmart: ${claimKey} ya se aplicó antes — se ignora (reintento o evento repetido)`);
    return respond(200, { received: true, note: "ya aplicado" }, event, METHODS);
  }

  try {
    const userIds = await findUserIdsByEmail(h.email);

    if (!userIds.length) {
      // Aún no tiene cuenta (o usa otro correo): se guarda pendiente para cuando inicie sesión.
      if (kind === "grant") {
        const pKey = { user_id: { S: `pending_${h.email}` } };
        const prev = await dynamo.send(new GetItemCommand({ TableName: TABLE, Key: pKey, ConsistentRead: true }));
        const prevActive = prev.Item?.pendingPlan?.S && !["free", "applied"].includes(prev.Item.pendingPlan.S);
        const base = prevActive ? Number(prev.Item.pendingExpiresAt?.N || 0) : 0;
        await dynamo.send(new UpdateItemCommand({
          TableName: TABLE, Key: pKey,
          UpdateExpression: "SET userEmail = :e, pendingPlan = :p, pendingExpiresAt = :x, updatedAt = :u, pendingTxn = :t",
          ExpressionAttributeValues: {
            ":e": { S: h.email }, ":p": { S: grant.plan },
            ":x": { N: String(extendExpiry(base, Date.now(), grant.days)) },
            ":u": { N: String(Date.now()) }, ":t": { S: ref || "-" },
          },
        }));
        console.log(`Hotmart: activación pendiente guardada para ${maskEmail(h.email)} (${grant.plan})`);
      } else if (kind === "revoke") {
        await dynamo.send(new UpdateItemCommand({
          TableName: TABLE, Key: { user_id: { S: `pending_${h.email}` } },
          UpdateExpression: "SET pendingPlan = :f, pendingExpiresAt = :z, updatedAt = :u",
          ExpressionAttributeValues: { ":f": { S: "free" }, ":z": { N: "0" }, ":u": { N: String(Date.now()) } },
        }));
      }
      return respond(200, { received: true, note: "pendiente" }, event, METHODS);
    }

    for (const id of userIds) {
      if (kind === "grant") {
        const exp = await grantToUser(id, grant.plan, grant.days, h.email, ref);
        console.log(`Hotmart: plan ${grant.plan} hasta ${new Date(exp).toISOString()} para ${id}`);
      } else if (kind === "revoke") {
        await revokeUser(id, h.eventName);
        console.log(`Hotmart: acceso quitado (${h.eventName}) a ${id}`);
      } else {
        await noteUser(id, h.eventName);
      }
    }
    return respond(200, { received: true }, event, METHODS);
  } catch (e) {
    console.error("Hotmart: error aplicando el evento:", e.message);
    if (claimKey) await releaseClaim(claimKey); // para que el reintento de Hotmart sí se aplique
    return respond(500, { received: false, error: "No se pudo aplicar, reintentar" }, event, METHODS);
  }
}

export const handler = async (event) => {
  const method = getMethod(event);
  if (method === "OPTIONS") return respond(200, "", event, METHODS);

  let body = {};
  try { body = JSON.parse(event.body || "{}"); } catch {}

  // ── Webhook de Hotmart (no trae token de usuaria; se valida con hottok) ──
  if (!body.action && isHotmartBody(body)) return handleHotmart(event, body);

  const action = body.action;
  // Esta ruta no tiene authorizer JWT (también la llama Hotmart), así que el
  // token se verifica a mano. Nunca usar un userId/email suelto del body.
  const identity = await verifyIdToken(event);
  const userId = identity?.sub || null;
  const verifiedEmail = identity?.email ? identity.email.toLowerCase() : null;
  if (!userId) return respond(401, { error: "No autorizada. Inicia sesión de nuevo." }, event, METHODS);

  // ── Acceso (lo consulta la app al entrar, al volver a la pestaña y cada 15 min) ──
  if (action === "get-access") {
    try {
      const access = await getAccess(store, userId, { identity });
      return respond(200, { ...access, serverNow: Date.now() }, event, METHODS);
    } catch (e) {
      console.error("get-access error:", e.message);
      return respond(500, { error: "No pudimos revisar tu acceso. Intenta de nuevo." }, event, METHODS);
    }
  }

  if (action === "save-email") {
    // Solo el correo verificado del token (antes se aceptaba cualquiera del body).
    if (!verifiedEmail) return respond(400, { error: "Sin correo verificado" }, event, METHODS);
    try {
      await dynamo.send(new UpdateItemCommand({
        TableName: TABLE,
        Key: { user_id: { S: userId } },
        UpdateExpression: "SET userEmail = :e",
        ExpressionAttributeValues: { ":e": { S: verifiedEmail } },
      }));
      return respond(200, { ok: true }, event, METHODS);
    } catch (e) {
      console.error("save-email error:", e.message);
      return respond(500, { error: "No se pudo guardar" }, event, METHODS);
    }
  }

  // ── Compra hecha antes de tener cuenta (funciona con prueba activa o vencida) ──
  if (action === "check-pending-hotmart") {
    if (!verifiedEmail) return respond(200, { pending: false }, event, METHODS);
    try {
      const pKey = { user_id: { S: `pending_${verifiedEmail}` } };
      const result = await dynamo.send(new GetItemCommand({ TableName: TABLE, Key: pKey, ConsistentRead: true }));
      const planType = result.Item?.pendingPlan?.S;
      const pendingExpiresAt = Number(result.Item?.pendingExpiresAt?.N || 0);
      if (!planType || ["free", "applied"].includes(planType) || pendingExpiresAt < Date.now())
        return respond(200, { pending: false }, event, METHODS);

      // Marcar como aplicada ANTES de dar el plan, con condición: dos pestañas a la vez no la aplican dos veces.
      try {
        await dynamo.send(new UpdateItemCommand({
          TableName: TABLE, Key: pKey,
          UpdateExpression: "SET pendingPlan = :a, appliedTo = :u, appliedAt = :now",
          ConditionExpression: "pendingPlan = :p",
          ExpressionAttributeValues: { ":a": { S: "applied" }, ":u": { S: userId }, ":now": { N: String(Date.now()) }, ":p": { S: planType } },
        }));
      } catch (e) {
        if (isConditionalFail(e)) return respond(200, { pending: false }, event, METHODS);
        throw e;
      }

      const cur = await readPlanAttrs(userId);
      const premiumExpiresAt = Math.max(cur.expiresAt, pendingExpiresAt); // nunca acorta
      await dynamo.send(new UpdateItemCommand({
        TableName: TABLE,
        Key: { user_id: { S: userId } },
        UpdateExpression: "SET userPlan = :p, premiumExpiresAt = :e, userEmail = :em, hotmartEmail = :em, paidAt = :now",
        ExpressionAttributeValues: {
          ":p": { S: planType }, ":e": { N: String(premiumExpiresAt) },
          ":em": { S: verifiedEmail }, ":now": { N: String(Date.now()) },
        },
      }));
      return respond(200, { pending: true, planType, premiumExpiresAt }, event, METHODS);
    } catch (e) {
      console.error("check-pending error:", e.message);
      return respond(500, { error: "No pudimos revisar tu compra. Intenta de nuevo." }, event, METHODS);
    }
  }

  // ── "Pagué con otro correo": NO se activa solo; queda como solicitud para revisar ──
  if (action === "report-other-email") {
    const purchaseEmail = String(body.purchaseEmail || "").trim().toLowerCase();
    const transaction = String(body.transaction || "").trim().toUpperCase().slice(0, 40);
    if (!normalizeEmail(purchaseEmail) || purchaseEmail.length > 120)
      return respond(400, { error: "Escribe el correo con el que pagaste en Hotmart." }, event, METHODS);
    if (!/^[A-Z0-9-]{6,40}$/.test(transaction))
      return respond(400, { error: "Escribe el número de transacción de Hotmart (empieza por HP)." }, event, METHODS);
    if (!(await checkAndIncrUserDailyLimit(dynamo, TABLE, userId, "report-other-email", 5)))
      return respond(429, { error: "Ya recibimos tu solicitud. Te escribimos pronto." }, event, METHODS);
    try {
      await dynamo.send(new PutItemCommand({
        TableName: TABLE,
        Item: {
          user_id: { S: `payclaim#${userId}` },
          requesterId: { S: userId },
          requesterEmail: { S: verifiedEmail || "-" },
          purchaseEmail: { S: purchaseEmail },
          transaction: { S: transaction },
          status: { S: "pendiente" },
          createdAt: { N: String(Date.now()) },
        },
      }));
      console.log(`Solicitud "pagué con otro correo": ${userId} → ${maskEmail(purchaseEmail)} txn ${transaction}`);
      return respond(200, { ok: true }, event, METHODS);
    } catch (e) {
      console.error("report-other-email error:", e.message);
      return respond(500, { error: "No se pudo enviar. Escríbenos por WhatsApp." }, event, METHODS);
    }
  }

  // ── Código beta (incubadora / Academia UMP) ──
  if (action === "activate-beta") {
    if (!(await checkAndIncrUserDailyLimit(dynamo, TABLE, userId, "activate-beta", BETA_ATTEMPTS_PER_DAY)))
      return respond(429, { error: "Demasiados intentos. Intenta de nuevo mañana o escríbenos a soporte." }, event, METHODS);

    const code = String(body.code || "").trim().toUpperCase();
    if (!code) return respond(400, { error: "Falta el código" }, event, METHODS);
    const entered = hashBetaCode(code);
    if (RETIRED_BETA_HASHES.includes(entered))
      return respond(400, { error: RUTA_CODE_MESSAGE }, event, METHODS);
    const match = BETA_CODES.find((c) => c.hash === entered);
    if (!match)
      return respond(400, { error: "Código incorrecto. Verifica que lo escribiste exactamente como te lo enviaron." }, event, METHODS);
    if (Date.now() > match.expiry) return respond(400, { error: "Este código ya expiró." }, event, METHODS);

    // Nunca pisa un plan pagado vigente (antes lo reemplazaba).
    const current = computeAccess(await store.getItem(userId), Date.now(), accessConfig());
    if (current.status === "paid")
      return respond(400, { error: "Ya tienes un plan activo, no necesitas el código." }, event, METHODS);

    // Una vez por persona y código (por correo normalizado y por cuenta).
    const who = normalizeEmail(verifiedEmail) || userId;
    const short = entered.slice(0, 16);
    const useKey = `betause#${short}#${who}`;
    if (!(await claimOnce(useKey, userId)))
      return respond(400, { error: "Ya usaste este código." }, event, METHODS);

    // Tope total de usos del código.
    const maxUses = Number(match.maxUses) > 0 ? Number(match.maxUses) : BETA_MAX_USES;
    try {
      await dynamo.send(new UpdateItemCommand({
        TableName: TABLE,
        Key: { user_id: { S: `betacount#${short}` } },
        UpdateExpression: "ADD uses :one",
        ConditionExpression: "attribute_not_exists(uses) OR uses < :max",
        ExpressionAttributeValues: { ":one": { N: "1" }, ":max": { N: String(maxUses) } },
      }));
    } catch (e) {
      await releaseClaim(useKey);
      if (isConditionalFail(e)) return respond(400, { error: "Este código ya alcanzó su número máximo de usos." }, event, METHODS);
      console.error("activate-beta count error:", e.message);
      return respond(500, { error: "No se pudo activar. Intenta de nuevo." }, event, METHODS);
    }

    const premiumExpiresAt = Date.now() + match.days * DAY;
    try {
      await dynamo.send(new UpdateItemCommand({
        TableName: TABLE,
        Key: { user_id: { S: userId } },
        UpdateExpression: "SET userPlan = :p, premiumExpiresAt = :e, betaUsedAt = :now",
        ExpressionAttributeValues: { ":p": { S: BETA_PLAN }, ":e": { N: String(premiumExpiresAt) }, ":now": { N: String(Date.now()) } },
      }));
    } catch (e) {
      console.error("activate-beta error:", e.message);
      return respond(500, { error: "No se pudo activar. Intenta de nuevo." }, event, METHODS);
    }
    return respond(200, { success: true, userPlan: BETA_PLAN, premiumExpiresAt }, event, METHODS);
  }

  return respond(404, { error: "Acción no reconocida" }, event, METHODS);
};
