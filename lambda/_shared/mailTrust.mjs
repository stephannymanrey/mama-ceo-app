/**
 * Confianza en los correos reenviados a <token>@mov.mamaceoapp.co.
 * Sin dependencias (lo usa mamaceo-inbound-mail y se prueba aparte).
 *
 * Idea: el banco firma sus correos (DKIM). El reenvío automático de Gmail u
 * Outlook conserva esa firma, y SES anota el resultado en la cabecera
 * Authentication-Results que agrega ARRIBA de todas al recibir el correo.
 * Un movimiento entra solo a las finanzas de la usuaria únicamente si:
 *   1. la firma DKIM del remitente pasó (lo dijo SES, no el remitente), y
 *   2. ella ya marcó ese dominio como "mi banco" una vez.
 * Si falta cualquiera de las dos, queda en "por revisar". Así nadie que
 * conozca su dirección puede meterle movimientos falsos.
 */
import crypto from "crypto";

// Sufijos de dos niveles comunes en Latinoamérica, España y EE. UU. para
// sacar el dominio "de la organización" (bancolombia.com.co, no com.co).
const SECOND_LEVEL = new Set(["com", "co", "net", "org", "gob", "gov", "edu", "ac", "mil", "nom", "info", "biz"]);

export function orgDomain(domain) {
  const d = String(domain || "").trim().toLowerCase().replace(/^@/, "").replace(/\.$/, "");
  if (!d || !d.includes(".")) return null;
  const parts = d.split(".").filter(Boolean);
  if (parts.length < 2) return null;
  const tld = parts[parts.length - 1];
  const sld = parts[parts.length - 2];
  if (parts.length >= 3 && tld.length === 2 && SECOND_LEVEL.has(sld)) return parts.slice(-3).join(".");
  return parts.slice(-2).join(".");
}

// Proveedores de correo personal: un correo que llega "desde" aquí es un reenvío manual
// (o alguien escribiendo), nunca el banco. No pueden quedar como "banco de confianza".
const PERSONAL_MAIL = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com",
  "yahoo.com", "ymail.com", "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com",
  "gmx.com", "zoho.com", "yandex.com", "mail.com",
]);
export function isPersonalMailDomain(domain) {
  const d = String(domain || "").toLowerCase();
  if (!d) return false;
  if (PERSONAL_MAIL.has(d)) return true;
  // hotmail.es, outlook.com.co, yahoo.com.mx, live.cl...
  return /^(hotmail|outlook|live|yahoo|gmx)\.[a-z.]+$/.test(d);
}

/** En un reenvío manual, busca el remitente original ("De:/From: Banco <x@banco.com>"). */
export function forwardedOriginalSender(text) {
  const m = /(?:^|\n)\s*(?:\*?De|\*?From)\s*:\*?\s*[^\n]*?<?([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})>?/i.exec(String(text || "").slice(0, 8000));
  return m ? m[1].toLowerCase() : null;
}

export function domainOfAddress(address) {
  const m = /@([^\s>@]+)\s*>?\s*$/.exec(String(address || "").trim());
  return m ? m[1].toLowerCase() : null;
}

/**
 * Lee la PRIMERA cabecera Authentication-Results del correo crudo (la que
 * agregó nuestro receptor, SES). Las de más abajo pudo escribirlas cualquiera.
 * Devuelve los dominios cuya firma DKIM pasó, o [] si no hay cabecera de SES.
 */
export function dkimPassDomains(rawHeaderText) {
  const text = String(rawHeaderText || "");
  const headerEnd = text.search(/\r?\n\r?\n/);
  const head = headerEnd === -1 ? text : text.slice(0, headerEnd);
  // Desdoblar cabeceras de varias líneas.
  const unfolded = head.replace(/\r?\n[ \t]+/g, " ");
  const line = unfolded.split(/\r?\n/).find((l) => /^authentication-results\s*:/i.test(l));
  if (!line) return [];
  const value = line.replace(/^authentication-results\s*:/i, "").trim();
  // authserv-id: debe ser el de SES.
  const authserv = value.split(";")[0].trim().toLowerCase();
  if (!/amazonses\.com$/.test(authserv)) return [];
  const out = new Set();
  for (const part of value.split(";").slice(1)) {
    const p = part.trim();
    if (!/^dkim\s*=\s*pass\b/i.test(p)) continue;
    const d = /header\.d\s*=\s*([^\s;]+)/i.exec(p)?.[1] || /header\.i\s*=\s*[^@\s;]*@([^\s;]+)/i.exec(p)?.[1];
    if (d) out.add(d.toLowerCase());
  }
  return [...out];
}

/** ¿La firma DKIM que pasó es del mismo dominio (organización) que el remitente? */
export function senderVerified(fromAddress, passDomains) {
  const from = orgDomain(domainOfAddress(fromAddress));
  if (!from) return false;
  return (passDomains || []).some((d) => orgDomain(d) === from);
}

/**
 * Correo de Gmail para confirmar el reenvío ("(#123456789) Confirmación de
 * reenvío de Gmail…"). Devuelve { code, link } o null.
 */
export function gmailForwardConfirmation({ fromAddress, subject, text }) {
  if (String(fromAddress || "").trim().toLowerCase() !== "forwarding-noreply@google.com") return null;
  const code = /\(#\s*(\d{6,12})\)/.exec(String(subject || ""))?.[1] || /\b(\d{9})\b/.exec(String(text || ""))?.[1] || null;
  const link = /https:\/\/(?:mail-settings\.google\.com|mail\.google\.com)\/mail\/[^\s"'<>)]+/.exec(String(text || ""))?.[0] || null;
  if (!code && !link) return null;
  return { code, link };
}

/** Huella de un movimiento: el mismo correo reenviado dos veces no se duplica. */
export function movementFingerprint({ fromDomain, type, amount, date, description }) {
  const desc = String(description || "").toLowerCase().replace(/[^a-z0-9áéíóúñ]+/g, " ").trim().slice(0, 40);
  const base = [orgDomain(fromDomain) || "", type, Math.round(Number(amount) || 0), date || "", desc].join("|");
  return crypto.createHash("sha256").update(base).digest("hex").slice(0, 20);
}

export function normalizeTrustedList(list) {
  const out = new Set();
  for (const d of Array.isArray(list) ? list : []) {
    const o = orgDomain(d);
    if (o) out.add(o);
  }
  return [...out].slice(0, 30);
}

// A dónde va lo que llega de cada banco de confianza: "home" (cuenta personal → Hogar),
// "business" (cuenta del negocio → Finanzas de la empresa) o "both" (lo revisa ella).
// Los bancos guardados antes de existir esta opción van a Hogar (como funcionaba).
export const BANK_DESTINATIONS = ["home", "business", "both"];
export function normalizeDestinations(dest, domains) {
  const out = {};
  for (const d of domains || []) {
    const v = dest && typeof dest === "object" ? dest[d] : undefined;
    out[d] = BANK_DESTINATIONS.includes(v) ? v : "home";
  }
  return out;
}
