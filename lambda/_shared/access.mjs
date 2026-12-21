/**
 * Acceso a la app — UNA sola fuente de verdad, en el servidor.
 *
 * Responde: ¿esta persona puede usar la app ahora mismo, y con qué plan?
 *   { status: "paid" | "trial" | "expired" | "admin", plan, trialEndsAt,
 *     daysLeft, hoursLeft, paidUntil, inGrace, reason }
 *
 * Reglas (ver docs/PATRON-PRUEBA-Y-ACCESO.md):
 * - Solo se usa el reloj del servidor (Date.now() aquí), nunca el del celular.
 * - Solo se leen atributos de primer nivel del registro (userPlan,
 *   premiumExpiresAt, trialStartedAt, trialEndsAt). NUNCA el blob "data":
 *   ese lo escribe la usuaria y cualquiera podría poner ahí userPlan:"ceo".
 * - "Pagada" = userPlan pagado + premiumExpiresAt en el futuro (+ días de
 *   gracia). Esos dos atributos solo los escriben el webhook de Hotmart y
 *   las acciones de admin.
 * - La prueba arranca sola en la primera llamada autenticada, una sola vez
 *   (ConditionExpression attribute_not_exists(trialStartedAt)), y una sola
 *   vez por persona: el correo normalizado se reserva en un registro aparte
 *   (trialemail#<correo>) — crear otra cuenta con el mismo Gmail, con puntos
 *   o con +alias, no da otra prueba.
 *
 * Este archivo NO importa nada (ni el SDK de AWS) a propósito: lo usan tanto
 * las Lambdas con SDK (con sdkStore) como las "cero dependencias" de IA
 * (con rawStore, que recibe su propio dynamoCall firmado a mano).
 */

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

export const PAID_PLANS = ["mama", "emprendedora", "ceo", "premium"];
export const TRIAL_EMAIL_PREFIX = "trialemail#";

function intEnv(env, name, def) {
  const raw = env?.[name];
  if (raw === undefined || raw === null || String(raw).trim() === "") return def;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : def;
}

/** Configuración desde variables de entorno (con los valores por defecto acordados). */
export function accessConfig(env = process.env) {
  const migrate = String(env?.MIGRATE_FREE_TRIAL ?? "true").trim().toLowerCase();
  const launch = Date.parse(env?.TRIAL_LAUNCH_AT || "");
  return {
    trialDays: intEnv(env, "TRIAL_DAYS", 7),           // 0 = sin prueba
    trialPlan: (env?.TRIAL_PLAN || "emprendedora").trim(),
    trialAiLimit: intEnv(env, "TRIAL_AI_LIMIT", 20),   // generaciones de IA durante la prueba
    graceDays: intEnv(env, "GRACE_DAYS", 3),           // margen después de premiumExpiresAt
    migrateFreeTrial: !["false", "0", "no"].includes(migrate),
    // Interruptor de emergencia: ACCESS_ENFORCE=false → nadie queda bloqueado
    // (el acceso se sigue calculando y mostrando, pero no se aplica).
    enforce: !["false", "0", "no"].includes(String(env?.ACCESS_ENFORCE ?? "true").trim().toLowerCase()),
    trialLaunchAt: Number.isFinite(launch) ? launch : null,
    adminEmails: String(env?.ADMIN_EMAILS || "")
      .split(",").map((e) => e.trim().toLowerCase()).filter(Boolean),
  };
}

/**
 * Correo "de persona": minúsculas, sin +alias; en Gmail además sin puntos.
 * ana.perez+prueba@Gmail.com → anaperez@gmail.com
 */
export function normalizeEmail(email) {
  if (typeof email !== "string") return null;
  const clean = email.trim().toLowerCase();
  const at = clean.lastIndexOf("@");
  if (at <= 0 || at === clean.length - 1) return null;
  let local = clean.slice(0, at);
  let domain = clean.slice(at + 1);
  local = local.split("+")[0];
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "gmail.com") local = local.replace(/\./g, "");
  if (!local) return null;
  return `${local}@${domain}`;
}

/** ¿Es admin? Solo por el token verificado: grupo "admin" de Cognito o correo verificado en ADMIN_EMAILS. */
export function isAdminIdentity(identity, config = accessConfig()) {
  if (!identity) return false;
  const groups = Array.isArray(identity.groups) ? identity.groups : [];
  if (groups.includes("admin")) return true;
  const email = typeof identity.email === "string" ? identity.email.trim().toLowerCase() : "";
  return !!email && identity.emailVerified === true && config.adminEmails.includes(email);
}

/**
 * Identidad desde los claims que ya validó el authorizer JWT de API Gateway
 * (Lambdas con ruta protegida). Para mamaceo-payments, que verifica el token
 * a mano, usar verifyIdToken() de verifyJwt.mjs, que devuelve lo mismo.
 */
export function identityFromClaims(event) {
  const c = event?.requestContext?.authorizer?.jwt?.claims || event?.requestContext?.authorizer?.claims || {};
  let groups = c["cognito:groups"];
  if (typeof groups === "string") groups = groups.replace(/^\[|\]$/g, "").split(/[ ,]+/).filter(Boolean);
  return {
    sub: c.sub || null,
    email: typeof c.email === "string" ? c.email : null,
    emailVerified: c.email_verified === true || c.email_verified === "true",
    groups: Array.isArray(groups) ? groups : [],
  };
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Cálculo puro (sin escribir nada): dado el registro top-level y la hora del
 * servidor, ¿qué acceso tiene? Si no hay prueba iniciada devuelve
 * status "expired" con reason "no_trial_yet" — getAccess decide si la inicia.
 */
export function computeAccess(item, now, config = accessConfig()) {
  const it = item || {};
  const plan = typeof it.userPlan === "string" ? it.userPlan : "free";
  const paidUntil = num(it.premiumExpiresAt);
  const graceMs = config.graceDays * DAY;

  if (PAID_PLANS.includes(plan) && paidUntil > 0 && now < paidUntil + graceMs) {
    return {
      status: "paid",
      plan,
      paidUntil,
      inGrace: now >= paidUntil,
      trialEndsAt: num(it.trialEndsAt) || null,
      daysLeft: null,
      hoursLeft: null,
      reason: null,
    };
  }

  const trialEndsAt = num(it.trialEndsAt);
  if (num(it.trialStartedAt) > 0 && trialEndsAt > 0) {
    if (now < trialEndsAt) {
      const msLeft = trialEndsAt - now;
      return {
        status: "trial",
        plan: config.trialPlan,
        trialEndsAt,
        daysLeft: Math.ceil(msLeft / DAY),
        hoursLeft: Math.ceil(msLeft / HOUR),
        paidUntil: paidUntil || null,
        inGrace: false,
        reason: null,
      };
    }
    return expired(it, paidUntil, PAID_PLANS.includes(plan) ? "paid_expired" : "trial_ended");
  }

  if (PAID_PLANS.includes(plan) && paidUntil > 0) return expired(it, paidUntil, "paid_expired");
  if (it.trialDenied) return expired(it, paidUntil, it.trialDenied);
  return expired(it, paidUntil, "no_trial_yet");
}

function expired(it, paidUntil, reason) {
  return {
    status: "expired",
    plan: "free",
    trialEndsAt: num(it.trialEndsAt) || null,
    daysLeft: 0,
    hoursLeft: 0,
    paidUntil: paidUntil || null,
    inGrace: false,
    reason,
  };
}

const ADMIN_ACCESS = Object.freeze({
  status: "admin", plan: "ceo", trialEndsAt: null, daysLeft: null,
  hoursLeft: null, paidUntil: null, inGrace: false, reason: null,
});

/**
 * Acceso real, iniciando la prueba si corresponde (idempotente).
 *
 * @param store  { getItem(userId), startTrial(userId, startedAt, endsAt),
 *                 claimTrialEmail(normEmail, userId, now), markTrialDenied(userId, reason) }
 * @param userId el `sub` del JWT verificado (nunca uno del body)
 * @param opts   { identity: {email, emailVerified, groups}, now, config }
 */
export async function getAccess(store, userId, opts = {}) {
  const config = opts.config || accessConfig();
  const result = await resolveAccess(store, userId, opts, config);
  return { ...result, enforced: config.enforce };
}

async function resolveAccess(store, userId, opts, config) {
  const now = opts.now ?? Date.now();
  if (!userId) return expired({}, 0, "no_user");
  if (isAdminIdentity(opts.identity, config)) return { ...ADMIN_ACCESS };

  const item = await store.getItem(userId);
  const current = computeAccess(item, now, config);
  if (current.status !== "expired" || current.reason !== "no_trial_yet") return current;

  // ── No tiene prueba todavía: ¿le toca una? ──
  if (config.trialDays <= 0) return { ...current, reason: "no_trial" };

  // Cuentas que ya existían antes del lanzamiento: con MIGRATE_FREE_TRIAL=false no reciben prueba.
  if (!config.migrateFreeTrial && config.trialLaunchAt && item) {
    const seen = Date.parse(item.updatedAt || "") || num(item.updatedAt);
    if (seen && seen < config.trialLaunchAt) {
      await safe(() => store.markTrialDenied(userId, "no_trial"));
      return { ...current, reason: "no_trial" };
    }
  }

  // Una prueba por persona (por correo normalizado). Sin correo en el token
  // (no debería pasar con el ID token de Cognito) se cae a "una por cuenta".
  const norm = normalizeEmail(opts.identity?.email);
  if (norm) {
    const claimed = await store.claimTrialEmail(norm, userId, now);
    if (!claimed) {
      await safe(() => store.markTrialDenied(userId, "trial_used"));
      return { ...current, reason: "trial_used" };
    }
  }

  const endsAt = now + config.trialDays * DAY;
  const started = await store.startTrial(userId, now, endsAt);
  if (!started) {
    // Otra llamada al mismo tiempo ya la inició — releer y usar esa.
    return computeAccess(await store.getItem(userId), now, config);
  }
  return computeAccess({ ...(item || {}), trialStartedAt: now, trialEndsAt: endsAt }, now, config);
}

async function safe(fn) {
  try { await fn(); } catch (e) { console.warn("[access] escritura opcional falló:", e?.message); }
}

/** Respuesta estándar cuando el acceso venció — la app la reconoce y muestra la pantalla de planes. */
export const EXPIRED_BODY = Object.freeze({
  error: "trial_expirado",
  message: "Tu prueba gratis terminó. Activa tu plan para seguir usando Mamá CEO.",
});

export function hasAccess(access) {
  if (!access) return false;
  if (access.enforced === false) return true; // interruptor de emergencia
  return access.status !== "expired";
}

// ─── Adaptadores de almacenamiento ────────────────────────────────────────

/**
 * Para Lambdas con @aws-sdk: sdkStore(dynamo, { GetItemCommand, UpdateItemCommand,
 * PutItemCommand }, table). Se pasan los comandos para que este archivo no
 * dependa del SDK.
 */
export function sdkStore(dynamo, cmds, table = "user_states") {
  return rawStore((action, payload) => {
    const Cmd = cmds[`${action}Command`];
    if (!Cmd) throw new Error(`Comando ${action} no disponible`);
    return dynamo.send(new Cmd(payload));
  }, table);
}

const PLAN_ATTRS = ["userPlan", "premiumExpiresAt", "trialStartedAt", "trialEndsAt", "trialDenied", "trialAiCount", "updatedAt"];

function plain(v) {
  if (!v) return undefined;
  if (v.S !== undefined) return v.S;
  if (v.N !== undefined) return Number(v.N);
  if (v.BOOL !== undefined) return v.BOOL;
  return undefined;
}

function isConditionalFail(e) {
  return /ConditionalCheckFailed/i.test(`${e?.name || ""} ${e?.__type || ""} ${e?.message || ""}`);
}

/** Para Lambdas sin dependencias: rawStore(dynamoCall, table), con dynamoCall(action, payloadJSON). */
export function rawStore(call, table = "user_states") {
  return {
    async getItem(userId) {
      const r = await call("GetItem", {
        TableName: table,
        Key: { user_id: { S: userId } },
        ProjectionExpression: PLAN_ATTRS.map((_, i) => `#a${i}`).join(", "),
        ExpressionAttributeNames: Object.fromEntries(PLAN_ATTRS.map((a, i) => [`#a${i}`, a])),
        ConsistentRead: true,
      });
      if (!r?.Item) return null;
      return Object.fromEntries(Object.entries(r.Item).map(([k, v]) => [k, plain(v)]));
    },
    async startTrial(userId, startedAt, endsAt) {
      try {
        await call("UpdateItem", {
          TableName: table,
          Key: { user_id: { S: userId } },
          UpdateExpression: "SET trialStartedAt = :s, trialEndsAt = :e",
          ConditionExpression: "attribute_not_exists(trialStartedAt)",
          ExpressionAttributeValues: { ":s": { N: String(startedAt) }, ":e": { N: String(endsAt) } },
        });
        return true;
      } catch (e) {
        if (isConditionalFail(e)) return false;
        throw e;
      }
    },
    async claimTrialEmail(normEmail, userId, now) {
      try {
        await call("PutItem", {
          TableName: table,
          Item: {
            user_id: { S: TRIAL_EMAIL_PREFIX + normEmail },
            trialOwner: { S: userId },
            createdAt: { N: String(now) },
          },
          // La misma cuenta puede volver a "reclamarlo" (idempotente); otra no.
          ConditionExpression: "attribute_not_exists(user_id) OR trialOwner = :me",
          ExpressionAttributeValues: { ":me": { S: userId } },
        });
        return true;
      } catch (e) {
        if (isConditionalFail(e)) return false;
        throw e;
      }
    },
    async markTrialDenied(userId, reason) {
      await call("UpdateItem", {
        TableName: table,
        Key: { user_id: { S: userId } },
        UpdateExpression: "SET trialDenied = :r",
        ConditionExpression: "attribute_not_exists(trialStartedAt)",
        ExpressionAttributeValues: { ":r": { S: reason } },
      }).catch((e) => { if (!isConditionalFail(e)) throw e; });
    },
    /** Cuenta 1 generación de IA de la prueba; false si ya llegó al tope. */
    async consumeTrialAi(userId, limit) {
      try {
        await call("UpdateItem", {
          TableName: table,
          Key: { user_id: { S: userId } },
          UpdateExpression: "ADD trialAiCount :one",
          ConditionExpression: "attribute_not_exists(trialAiCount) OR trialAiCount < :lim",
          ExpressionAttributeValues: { ":one": { N: "1" }, ":lim": { N: String(limit) } },
        });
        return true;
      } catch (e) {
        if (isConditionalFail(e)) return false;
        throw e;
      }
    },
  };
}

/** Llamar antes de una generación de IA: en prueba, aplica TRIAL_AI_LIMIT. */
export async function checkTrialAi(store, userId, access, config = accessConfig()) {
  if (access?.status !== "trial") return true;
  if (config.trialAiLimit <= 0) return false;
  return store.consumeTrialAi(userId, config.trialAiLimit);
}

export const TRIAL_AI_BODY = Object.freeze({
  error: "limite_prueba",
  message: "Llegaste al tope de generaciones con IA de la prueba gratis. Activa tu plan para seguir creando sin límite de prueba.",
});
