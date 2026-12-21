/**
 * Lambda: mamaceo-user-data  (index.mjs — ES module, HTTP API v2)
 * Table: user_states  |  PK: user_id (String)
 *
 * Deploy: subir como .zip con este archivo renombrado a index.mjs +
 * la carpeta _shared/ al lado (ver lambda/README.md).
 */
import { DynamoDBClient, GetItemCommand, UpdateItemCommand, DeleteItemCommand, PutItemCommand } from "@aws-sdk/client-dynamodb";
import { marshall, unmarshall } from "@aws-sdk/util-dynamodb";
import { respond } from "./_shared/respond.mjs";
import { getMethod, getUserId } from "./_shared/auth.mjs";
import { getAccess, hasAccess, sdkStore, identityFromClaims, EXPIRED_BODY } from "./_shared/access.mjs";

// Espejo de USAGE_LIMITS en src/lib/planGating.js — el candado real de
// "cuántas clientas/movimientos caben en tu plan" vive aquí, no en la app.
// La app solo avisa antes de guardar; esto es lo que de verdad lo impide.
const PLAN_ITEM_LIMITS = {
  free:         { clients: 15,       movements: 30 },
  mama:         { clients: 15,       movements: 30 },
  emprendedora: { clients: 50,       movements: 100 },
  ceo:          { clients: Infinity, movements: Infinity },
  premium:      { clients: Infinity, movements: Infinity },
};
function itemLimitsFor(plan) {
  return PLAN_ITEM_LIMITS[plan] || PLAN_ITEM_LIMITS.free;
}

const dynamo = new DynamoDBClient({ region: "us-east-1" });
const TABLE = process.env.TABLE_NAME || "user_states";
const METHODS = "GET,POST,DELETE,OPTIONS";
const accessStore = sdkStore(dynamo, { GetItemCommand, UpdateItemCommand, PutItemCommand }, TABLE);

// Las secciones que más le duelen a una usuaria si desaparecen de golpe
// (finanzas, clientes, tareas, contenido, metas). Si TODAS estas quedan en
// cero de un guardado a otro, habiendo tenido contenido real antes, es casi
// seguro un bug del cliente (ej. un reset de estado accidental) y no una
// acción real de la usuaria — nadie borra finanzas+clientes+tareas+metas
// de un tirón en un solo guardado.
const CORE_ARRAY_KEYS = ["movements", "clients", "tasks", "contentItems", "goals"];
function looksLikeAccidentalWipe(oldData, newData) {
  if (!oldData) return false; // sin estado previo — nada que proteger
  const oldTotal = CORE_ARRAY_KEYS.reduce((t, k) => t + (Array.isArray(oldData[k]) ? oldData[k].length : 0), 0);
  const newTotal = CORE_ARRAY_KEYS.reduce((t, k) => t + (Array.isArray(newData[k]) ? newData[k].length : 0), 0);
  return oldTotal > 3 && newTotal === 0;
}

export const handler = async (event) => {
  const method = getMethod(event);

  if (method === "OPTIONS") {
    return respond(200, "", event, METHODS);
  }

  const userId = getUserId(event);
  if (!userId) {
    return respond(401, { error: "No autorizado" }, event, METHODS);
  }

  try {
    if (method === "GET") {
      const result = await dynamo.send(
        new GetItemCommand({ TableName: TABLE, Key: marshall({ user_id: userId }) })
      );
      if (!result.Item) {
        return respond(404, { data: null }, event, METHODS);
      }
      const item = unmarshall(result.Item);
      const data = item.data ?? null;
      // Mezclar atributos de plan guardados por mamaceo-payments
      const merged = data ? {
        ...data,
        ...(item.userPlan        ? { userPlan: item.userPlan }               : {}),
        ...(item.premiumExpiresAt ? { premiumExpiresAt: item.premiumExpiresAt } : {}),
      } : data;
      return respond(200, { data: merged }, event, METHODS);
    }

    if (method === "POST") {
      const body = JSON.parse(event.body || "{}");

      // ── Push subscription ─────────────────────────────────────────────────
      if (body.action === "save-push") {
        const sub = body.subscription;
        if (!sub?.endpoint) return respond(400, { error: "subscription inválida" }, event, METHODS);
        await dynamo.send(new UpdateItemCommand({
          TableName: TABLE,
          Key: marshall({ user_id: userId }),
          UpdateExpression: "SET push_sub = :sub",
          ExpressionAttributeValues: marshall({ ":sub": sub }, { removeUndefinedValues: true }),
        }));
        return respond(200, { ok: true }, event, METHODS);
      }
      if (body.action === "delete-push") {
        await dynamo.send(new UpdateItemCommand({
          TableName: TABLE,
          Key: marshall({ user_id: userId }),
          UpdateExpression: "REMOVE push_sub",
        }));
        return respond(200, { ok: true }, event, METHODS);
      }

      if (body.action === "save-utms") {
        const { utm_source, utm_medium, utm_campaign, utm_content } = body;
        const vals = { utm_source, utm_medium, utm_campaign, utm_content };
        const sets = Object.entries(vals).filter(([, v]) => v).map(([k]) => `${k} = :${k}`).join(", ");
        if (!sets) return respond(200, { ok: true }, event, METHODS);
        const exprVals = Object.fromEntries(Object.entries(vals).filter(([, v]) => v).map(([k, v]) => [`:${k}`, v]));
        await dynamo.send(new UpdateItemCommand({
          TableName: TABLE,
          Key: marshall({ user_id: userId }),
          UpdateExpression: `SET ${sets}`,
          ExpressionAttributeValues: marshall(exprVals),
        }));
        return respond(200, { ok: true }, event, METHODS);
      }

      // Con la prueba vencida (y sin plan) no se guardan datos nuevos. Leer,
      // exportar (GET) y borrar la cuenta (DELETE) siguen permitidos siempre.
      const access = await getAccess(accessStore, userId, { identity: identityFromClaims(event) });
      if (!hasAccess(access)) {
        return respond(402, { ...EXPIRED_BODY, access }, event, METHODS);
      }

      if (!body.data || typeof body.data !== "object" || Array.isArray(body.data) || Object.keys(body.data).length === 0) {
        return respond(400, { error: "data inválido o vacío" }, event, METHODS);
      }
      // userPlan/premiumExpiresAt son atributos de solo lectura para el cliente:
      // solo mamaceo-payments / mamaceo-admin-actions pueden escribirlos (tras un pago real).
      // Si el cliente los incluye en su guardado normal de estado, se descartan aquí para
      // que nadie pueda auto-otorgarse premium editando el payload.
      // Lo mismo para los atributos de la prueba: los escribe solo el servidor.
      // eslint-disable-next-line no-unused-vars
      const { userPlan, premiumExpiresAt, trialStartedAt, trialEndsAt, trialDenied, ...safeData } = body.data;

      // Traer el estado actual SOLO para comparar (nunca se vuelve a escribir
      // una copia de esto — el respaldo real ya lo da Point-in-Time Recovery
      // de DynamoDB, activado en la tabla). Esta lectura nunca hace crecer el
      // registro ni cambia lo que se guarda; si falla, seguimos sin bloquear
      // el guardado (mejor guardar sin la validación que no guardar nada).
      let previousData = null;
      // Plan efectivo según el servidor (en prueba: el plan de prueba).
      const currentPlan = access.plan || "free";
      try {
        const existing = await dynamo.send(
          new GetItemCommand({ TableName: TABLE, Key: marshall({ user_id: userId }) })
        );
        if (existing.Item) {
          const item = unmarshall(existing.Item);
          previousData = item.data ?? null;
        }
      } catch (err) {
        console.warn("[mamaceo-user-data] No se pudo leer el estado anterior:", err.message);
      }

      if (looksLikeAccidentalWipe(previousData, safeData)) {
        console.error(JSON.stringify({ metric: "suspicious_wipe_blocked", userId }));
        return respond(409, {
          error: "guardado_sospechoso",
          message: "Este guardado borraría de golpe datos existentes (finanzas, clientes, tareas). Por seguridad no se guardó — recarga la página e intenta de nuevo. Si de verdad quieres borrar todo, contáctanos.",
        }, event, METHODS);
      }

      // Tope real de clientas/movimientos según el plan pagado. Solo bloquea
      // si la usuaria está AUMENTANDO la lista más allá de su plan — si ya
      // tenía más (ej. bajó de plan), puede seguir editando/borrando sin
      // quedar bloqueada de golpe.
      const limits = itemLimitsFor(currentPlan);
      for (const [key, limit] of Object.entries(limits)) {
        const newLen = Array.isArray(safeData[key]) ? safeData[key].length : 0;
        const oldLen = Array.isArray(previousData?.[key]) ? previousData[key].length : 0;
        if (newLen > limit && newLen > oldLen) {
          return respond(403, {
            error: "limite_plan",
            message: `Tu plan permite hasta ${limit} ${key === "clients" ? "clientas" : "movimientos financieros al mes"}. Mejora tu plan para agregar más.`,
            field: key,
            limit,
            plan: currentPlan,
          }, event, METHODS);
        }
      }

      await dynamo.send(
        new UpdateItemCommand({
          TableName: TABLE,
          Key: marshall({ user_id: userId }),
          UpdateExpression: "SET #d = :data, updatedAt = :ts",
          ExpressionAttributeNames: { "#d": "data" },
          // removeUndefinedValues: sin esto, marshall() LANZA una excepción
          // si cualquier campo anidado del estado de la usuaria llega en
          // undefined (algo normal en JS, ej. un campo opcional nunca
          // seteado) — eso tumbaba el guardado entero por un solo campo.
          ExpressionAttributeValues: marshall({
            ":data": safeData,
            ":ts": new Date().toISOString(),
          }, { removeUndefinedValues: true }),
        })
      );
      return respond(200, { ok: true }, event, METHODS);
    }

    if (method === "DELETE") {
      await dynamo.send(
        new DeleteItemCommand({ TableName: TABLE, Key: marshall({ user_id: userId }) })
      );
      return respond(200, { ok: true }, event, METHODS);
    }

    return respond(405, { error: "Método no permitido" }, event, METHODS);
  } catch (err) {
    console.error("Lambda error:", err);
    return respond(500, { error: err.message }, event, METHODS);
  }
};
