/**
 * Lambda: mamaceo-inbound-mail  (ES Module, Node 22)
 * Disparada por S3 (ObjectCreated), NO por API Gateway — no tiene JWT, no
 * tiene CORS, nadie desde un navegador la llama. El único "cliente" es SES
 * guardando un correo en el bucket de recepción. Ver lambda/MOVEMENTS-SYNC-DEPLOY.md.
 *
 * Modelo de confianza: cualquiera que conozca la dirección exacta
 * `<token>@mov.mamaceoapp.co` de una usuaria puede mandarle un correo — el
 * token (80 bits, ver _shared/token.mjs) es la única barrera, no hay
 * verificación de remitente por sí solo. Esta Lambda nunca escribe en las
 * finanzas de la usuaria: deja cada movimiento en la tabla de pendientes.
 * La app lo agrega SOLO (autoAccept) únicamente si:
 *   - SES comprobó la firma DKIM del remitente (ver _shared/mailTrust.mjs), y
 *   - ella ya marcó ese dominio como "mi banco".
 * Todo lo demás queda en "por revisar". Un correo falso como mucho ensucia
 * esa bandeja. No relajes estas dos condiciones sin repensar este modelo.
 */
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { DynamoDBClient, GetItemCommand, PutItemCommand } from "@aws-sdk/client-dynamodb";
import { marshall, unmarshall } from "@aws-sdk/util-dynamodb";
import { simpleParser } from "mailparser";
import { checkAndIncrUserDailyLimit } from "./_shared/rateLimit.mjs";
import { isNonEmptyString, isPositiveNumber } from "./_shared/validate.mjs";
import { computeAccess, sdkStore, accessConfig } from "./_shared/access.mjs";
import { dkimPassDomains, senderVerified, domainOfAddress, orgDomain, gmailForwardConfirmation, movementFingerprint, normalizeTrustedList, isPersonalMailDomain, forwardedOriginalSender, normalizeDestinations } from "./_shared/mailTrust.mjs";

const s3 = new S3Client({ region: process.env.AWS_REGION || "us-east-1" });
const dynamo = new DynamoDBClient({ region: process.env.AWS_REGION || "us-east-1" });
const TOKENS_TABLE = process.env.TOKENS_TABLE || "mamaceo_inbound_tokens";
const PENDING_TABLE = process.env.PENDING_TABLE || "mamaceo_pending_movements";
const RATE_LIMIT_TABLE = process.env.RATE_LIMIT_TABLE || PENDING_TABLE;
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY;
const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const CLAUDE_MODEL = "claude-haiku-4-5-20251001";

const EMAILS_PER_USER_PER_DAY = 30; // ninguna mamá real recibe más de 30 correos del banco al día; acota el costo de IA
const MAX_BODY_CHARS = 6000;
const PENDING_TTL_DAYS = 30; // si nunca lo revisa, se autoelimina — no acumulamos contenido de correos bancarios indefinidamente
const SEEN_TTL_DAYS = 90;    // huellas para no duplicar el mismo correo reenviado dos veces
const CONFIRM_TTL_DAYS = 3;  // el código de confirmación de Gmail solo sirve unos días
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const FIN_CATS = ["hogar", "mercado", "familia", "transporte", "salud", "personal", "entretenimiento", "educacion", "ahorro"];
const ANT_KINDS = ["cafe", "domicilios", "transporte", "suscripciones", "compras", "comisiones", "otros"];

async function fetchRawEmail(bucket, key) {
  const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const chunks = [];
  for await (const chunk of res.Body) chunks.push(chunk);
  return Buffer.concat(chunks);
}

// Dominios que la usuaria marcó como "mi banco" (item settings#trusted en la tabla de pendientes).
async function readTrustedBanks(userId) {
  const r = await dynamo.send(new GetItemCommand({ TableName: PENDING_TABLE, Key: marshall({ user_id: userId, item_id: "settings#trusted" }) }));
  if (!r.Item) return { domains: [], dest: {} };
  const item = unmarshall(r.Item);
  const domains = normalizeTrustedList(item.domains);
  return { domains, dest: normalizeDestinations(item.dest, domains) };
}

// true si es la primera vez que vemos esta huella (y la deja anotada).
async function claimFingerprint(userId, fp) {
  try {
    await dynamo.send(new PutItemCommand({
      TableName: PENDING_TABLE,
      Item: marshall({ user_id: userId, item_id: `seen#${fp}`, ttl: Math.floor(Date.now() / 1000) + SEEN_TTL_DAYS * 86400 }),
      ConditionExpression: "attribute_not_exists(item_id)",
    }));
    return true;
  } catch (e) {
    if (e?.name === "ConditionalCheckFailedException" || /ConditionalCheckFailed/.test(e?.message || "")) return false;
    throw e;
  }
}

async function resolveOwner(token) {
  const result = await dynamo.send(new GetItemCommand({ TableName: TOKENS_TABLE, Key: marshall({ token }) }));
  if (!result.Item) return null;
  const item = unmarshall(result.Item);
  // adminAccess lo escribe mamaceo-movements-sync desde el token verificado de la usuaria.
  return item.user_id ? { userId: item.user_id, admin: item.adminAccess === true } : null;
}

export function extractToken(toAddress) {
  // toAddress viene como "token@mov.mamaceoapp.co" (posiblemente con nombre, "Nombre <token@dominio>")
  const match = /([a-z0-9]+)@/i.exec(toAddress || "");
  return match ? match[1].toLowerCase() : null;
}

async function extractTransaction(bodyText) {
  const prompt = `Eres un extractor de datos de notificaciones bancarias. Analiza el siguiente correo y determina si es una notificación real de un movimiento bancario (ingreso o egreso de dinero).

Correo:
"""
${bodyText.slice(0, MAX_BODY_CHARS)}
"""

Si NO es una notificación de movimiento bancario real (publicidad, spam, un correo cualquiera, un resumen no transaccional), responde exactamente: {"is_transaction": false}

Si SÍ es una notificación de movimiento bancario real, responde con este JSON exacto (sin texto adicional, sin markdown):
{"is_transaction": true, "type": "income" o "expense", "amount": número positivo sin símbolos ni separadores de miles, "currency": código de 3 letras (COP, USD, MXN, etc. — el que mejor infieras), "date": "YYYY-MM-DD" o null si no la puedes determinar, "description": "descripción corta, máx 15 palabras, ej: comercio o persona involucrada", "category": solo si es egreso, uno de "hogar" (arriendo, servicios, internet), "mercado" (supermercado, comida para la casa), "familia" (hijos, colegio, pañales), "transporte" (gasolina, bus, taxi, apps), "salud" (droguería, médico), "personal" (café, antojos, ropa, cuidado personal), "entretenimiento" (salidas, restaurantes, plataformas), "educacion" (cursos, libros), "ahorro" (si es ingreso: null), "is_ant": solo egresos — true si es un gasto hormiga (pequeño, frecuente, no planeado: café, snacks, domicilios, Uber, suscripciones, comisiones bancarias, compras impulsivas pequeñas); arriendo, mercado grande, colegio o cuotas de crédito NO lo son, "ant_kind": si is_ant es true uno de "cafe" (café, tinto, snacks, antojos), "domicilios" (Rappi, domicilios), "transporte" (Uber, DiDi, taxis), "suscripciones" (Netflix, Spotify, apps), "compras" (compras pequeñas impulsivas: Shein, Temu, tiendas), "comisiones" (cuota de manejo, 4x1000, comisiones bancarias), "otros", si no null}

Responde SOLO el JSON, nada más.`;

  const res = await fetch(ANTHROPIC_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": ANTHROPIC_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: CLAUDE_MODEL,
      max_tokens: 400,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`Claude ${res.status}`);
  const data = await res.json();
  const rawText = data.content?.[0]?.text || "";
  const start = rawText.indexOf("{");
  const end = rawText.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("Sin JSON en la respuesta");
  return JSON.parse(rawText.slice(start, end + 1));
}

// La IA puede alucinar o (si alguien manda un correo a propósito) intentar
// devolver algo fuera de forma — nunca se guarda nada que no pase esto,
// sin importar lo que haya respondido el modelo.
export function validateExtraction(parsed) {
  if (!parsed || typeof parsed !== "object") return null;
  if (!parsed.is_transaction) return null;
  if (!["income", "expense"].includes(parsed.type)) return null;
  const amount = Number(parsed.amount);
  if (!isPositiveNumber(amount) || amount > 1_000_000_000) return null;
  if (!isNonEmptyString(parsed.currency, 10)) return null;
  const date = DATE_RE.test(parsed.date || "") ? parsed.date : null;
  const description = isNonEmptyString(parsed.description, 300) ? parsed.description.slice(0, 300) : "Movimiento detectado";
  // Clasificación para Mis Finanzas (Hogar): solo valores de las listas cerradas.
  const isExpense = parsed.type === "expense";
  const category = isExpense && FIN_CATS.includes(parsed.category) ? parsed.category : null;
  const isAnt = isExpense && parsed.is_ant === true;
  const antKind = isAnt ? (ANT_KINDS.includes(parsed.ant_kind) ? parsed.ant_kind : "otros") : null;
  return { type: parsed.type, amount, currency: parsed.currency.slice(0, 10), date, description, category, isAnt, antKind };
}

export const handler = async (event) => {
  for (const record of event.Records || []) {
    try {
      const bucket = record.s3.bucket.name;
      const key = decodeURIComponent(record.s3.object.key.replace(/\+/g, " "));
      const raw = await fetchRawEmail(bucket, key);
      const parsedMail = await simpleParser(raw);

      const toAddress = parsedMail.to?.value?.[0]?.address || "";
      const token = extractToken(toAddress);
      if (!token) { console.warn("Correo sin token reconocible en To:", toAddress); continue; }

      const owner = token.startsWith("by_user") ? null : await resolveOwner(token);
      const userId = owner?.userId;
      if (!userId) { console.warn("Token no asociado a ninguna usuaria:", token); continue; }

      // Sin prueba ni plan vigente no se procesa (cada correo cuesta una llamada a la IA).
      // Aquí no hay token de la usuaria, así que solo se LEE el acceso (nunca se inicia una prueba).
      const accessStore = sdkStore(dynamo, { GetItemCommand, PutItemCommand }, process.env.USER_STATES_TABLE || "user_states");
      const access = computeAccess(await accessStore.getItem(userId), Date.now(), accessConfig());
      if (access.status === "expired" && accessConfig().enforce && !owner.admin) { console.log("Acceso vencido, correo no procesado para", userId); continue; }

      const fromAddress = parsedMail.from?.value?.[0]?.address || "";

      // Confirmación de reenvío de Gmail: no es un movimiento. Se guarda el
      // código para mostrárselo en la app (así no tiene que buscarlo en ningún lado).
      const gconf = gmailForwardConfirmation({ fromAddress, subject: parsedMail.subject, text: parsedMail.text || "" });
      if (gconf) {
        const now = Date.now();
        await dynamo.send(new PutItemCommand({
          TableName: PENDING_TABLE,
          Item: marshall({
            user_id: userId, item_id: `gmailconfirm#${now}`, kind: "gmail-confirm",
            code: gconf.code || null, link: gconf.link || null, createdAt: now,
            ttl: Math.floor(now / 1000) + CONFIRM_TTL_DAYS * 86400,
          }, { removeUndefinedValues: true }),
        }));
        console.log("Código de confirmación de Gmail guardado para", userId);
        continue;
      }

      const withinLimit = await checkAndIncrUserDailyLimit(dynamo, RATE_LIMIT_TABLE, userId, "inbound-mail", EMAILS_PER_USER_PER_DAY);
      if (!withinLimit) { console.warn("Límite diario de correos alcanzado para", userId); continue; }

      const bodyText = [parsedMail.subject ? `Asunto: ${parsedMail.subject}` : "", (parsedMail.text || parsedMail.html || "").trim()].filter(Boolean).join("\n").trim();
      if (!bodyText) { console.warn("Correo sin contenido de texto legible"); continue; }
      if (!ANTHROPIC_KEY) { console.error("ANTHROPIC_API_KEY no configurada"); continue; }

      let extraction;
      try {
        extraction = validateExtraction(await extractTransaction(bodyText));
      } catch (err) {
        console.error("Error extrayendo con IA:", err.message);
        continue;
      }
      if (!extraction) { console.log("No es un movimiento bancario reconocible, se descarta."); continue; }

      // ¿Viene de verdad del banco? (firma DKIM comprobada por SES) ¿y ella ya confía en ese banco?
      // Reenvío manual (llega "desde" Gmail/Outlook...): la firma es del proveedor, no del banco.
      // Nunca entra solo; se muestra el banco original solo como referencia, sin verificar.
      const senderDomain = orgDomain(domainOfAddress(fromAddress));
      const manualForward = isPersonalMailDomain(senderDomain);
      const bankDomain = manualForward
        ? (orgDomain(domainOfAddress(forwardedOriginalSender(parsedMail.text || ""))) || null)
        : senderDomain;
      const verified = !manualForward && senderVerified(fromAddress, dkimPassDomains(raw.toString("utf8", 0, Math.min(raw.length, 64 * 1024))));
      const banks = verified && bankDomain ? await readTrustedBanks(userId) : { domains: [], dest: {} };
      const trusted = banks.domains.includes(bankDomain);
      // Banco que usa para las dos cosas: no entra solo, ella elige Hogar o Negocio.
      const destination = trusted ? banks.dest[bankDomain] : null;
      const autoAccept = verified && trusted && destination !== "both";

      const fp = movementFingerprint({ fromDomain: bankDomain, ...extraction });
      if (!(await claimFingerprint(userId, fp))) { console.log("Movimiento repetido (mismo correo), se ignora."); continue; }

      // Para el botón "Ver correo": el Message-ID permite abrir ese correo exacto en Gmail
      // (en un reenvío manual, abre el reenvío, que trae el original adentro). mailbox es
      // la bandeja que reenvió (cabecera X-Forwarded-For de Gmail, o ella misma si lo reenvió a mano).
      const messageId = typeof parsedMail.messageId === "string" ? parsedMail.messageId.replace(/^<|>$/g, "").slice(0, 300) : null;
      const fwdFor = String(parsedMail.headers?.get?.("x-forwarded-for") || "").match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
      const mailbox = (fwdFor ? fwdFor[0] : manualForward ? fromAddress : "").toLowerCase().slice(0, 200) || null;
      const emailSubject = typeof parsedMail.subject === "string" ? parsedMail.subject.slice(0, 200) : null;

      const now = Date.now();
      await dynamo.send(new PutItemCommand({
        TableName: PENDING_TABLE,
        Item: marshall({
          user_id: userId,
          item_id: `pend#${now}-${fp.slice(0, 8)}`,
          messageId,
          mailbox,
          emailSubject,
          kind: "movement",
          ...extraction,
          fromAddress,
          bankDomain: bankDomain || null,
          verified,
          manualForward,
          autoAccept,
          destination: autoAccept ? destination : null,
          fingerprint: fp,
          snippet: bodyText.slice(0, 300),
          status: "pending",
          createdAt: now,
          ttl: Math.floor(now / 1000) + PENDING_TTL_DAYS * 24 * 60 * 60,
        }, { removeUndefinedValues: true }),
      }));
      console.log("Movimiento creado para", userId, autoAccept ? `(entra solo → ${destination})` : "(por revisar)", bankDomain || "");
    } catch (err) {
      // Un correo mal formado no debe tumbar el procesamiento de los demás
      // registros del batch ni generar reintentos infinitos de S3.
      console.error("Error procesando registro:", err.message);
    }
  }
  return { statusCode: 200 };
};
