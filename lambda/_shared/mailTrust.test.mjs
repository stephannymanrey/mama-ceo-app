// Pruebas de la confianza en correos reenviados (sin AWS ni IA).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  orgDomain, domainOfAddress, dkimPassDomains, senderVerified,
  gmailForwardConfirmation, movementFingerprint, normalizeTrustedList,
  isPersonalMailDomain, forwardedOriginalSender,
} from "./mailTrust.mjs";

const raw = (headers) => headers.join("\r\n") + "\r\n\r\nCuerpo del correo";

test("dominio de la organización: sirve para bancos de varios países", () => {
  assert.equal(orgDomain("notificaciones.bancolombia.com.co"), "bancolombia.com.co");
  assert.equal(orgDomain("alertas.bbva.mx"), "bbva.mx");
  assert.equal(orgDomain("mail.santander.com.mx"), "santander.com.mx");
  assert.equal(orgDomain("info.chase.com"), "chase.com");
  assert.equal(orgDomain("nu.com.co"), "nu.com.co");
  assert.equal(orgDomain("bancosantander.es"), "bancosantander.es");
  assert.equal(orgDomain(""), null);
  assert.equal(domainOfAddress("Bancolombia <alertas@notificaciones.bancolombia.com.co>"), "notificaciones.bancolombia.com.co");
});

test("firma DKIM: solo cuenta la cabecera que agregó SES (la primera)", () => {
  const ok = raw([
    "Authentication-Results: amazonses.com; spf=fail smtp.mailfrom=gmail.com; dkim=pass header.i=@notificaciones.bancolombia.com.co; dkim=pass header.i=@gmail.com",
    "From: Bancolombia <alertas@notificaciones.bancolombia.com.co>",
  ]);
  assert.deepEqual(dkimPassDomains(ok).sort(), ["gmail.com", "notificaciones.bancolombia.com.co"]);
  assert.equal(senderVerified("alertas@notificaciones.bancolombia.com.co", dkimPassDomains(ok)), true);

  // Un atacante escribe su propia cabecera "dkim=pass" más abajo: no cuenta.
  const forged = raw([
    "Authentication-Results: amazonses.com; spf=pass; dkim=pass header.d=atacante.com",
    "Authentication-Results: amazonses.com; dkim=pass header.d=bancolombia.com.co",
    "From: alertas@bancolombia.com.co",
  ]);
  assert.equal(senderVerified("alertas@bancolombia.com.co", dkimPassDomains(forged)), false);

  // Sin cabecera de SES, o de otro servidor: nada verificado.
  assert.deepEqual(dkimPassDomains(raw(["Authentication-Results: otro.com; dkim=pass header.d=bancolombia.com.co"])), []);
  assert.deepEqual(dkimPassDomains(raw(["From: x@y.com"])), []);

  // Firma que falló.
  const fail = raw(["Authentication-Results: amazonses.com; dkim=fail header.d=bancolombia.com.co"]);
  assert.equal(senderVerified("a@bancolombia.com.co", dkimPassDomains(fail)), false);

  // Cabecera partida en varias líneas.
  const folded = raw(["Authentication-Results: amazonses.com;", "\tdkim=pass header.d=bbva.mx", "From: a@alertas.bbva.mx"]);
  assert.equal(senderVerified("a@alertas.bbva.mx", dkimPassDomains(folded)), true);
});

test("la firma de Gmail (reenvío) no hace pasar a un remitente falso", () => {
  const r = raw(["Authentication-Results: amazonses.com; dkim=pass header.d=gmail.com"]);
  assert.equal(senderVerified("alertas@bancolombia.com.co", dkimPassDomains(r)), false);
});

test("código de confirmación de reenvío de Gmail", () => {
  const c = gmailForwardConfirmation({
    fromAddress: "forwarding-noreply@google.com",
    subject: "(#123456789) Confirmación de reenvío de Gmail: recibir correo de ana@gmail.com",
    text: "Para confirmar haz clic: https://mail-settings.google.com/mail/vf-%5BABC%5D-xyz\nGracias",
  });
  assert.equal(c.code, "123456789");
  assert.ok(c.link.startsWith("https://mail-settings.google.com/mail/vf-"));
  assert.equal(gmailForwardConfirmation({ fromAddress: "otro@google.com", subject: "(#123456789)", text: "" }), null);
  assert.equal(gmailForwardConfirmation({ fromAddress: "forwarding-noreply@google.com", subject: "Hola", text: "nada" }), null);
});

test("huella: el mismo movimiento da la misma huella; uno distinto, otra", () => {
  const a = movementFingerprint({ fromDomain: "alertas.bancolombia.com.co", type: "expense", amount: 25000, date: "2026-12-24", description: "Compra en Éxito" });
  const b = movementFingerprint({ fromDomain: "bancolombia.com.co", type: "expense", amount: 25000.2, date: "2026-12-24", description: "compra en éxito" });
  const c = movementFingerprint({ fromDomain: "bancolombia.com.co", type: "expense", amount: 26000, date: "2026-12-24", description: "Compra en Éxito" });
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test("lista de bancos de confianza: limpia, sin repetidos y con tope", () => {
  assert.deepEqual(normalizeTrustedList(["Alertas.Bancolombia.com.co", "bancolombia.com.co", "", null, "nu.com.co"]), ["bancolombia.com.co", "nu.com.co"]);
  assert.equal(normalizeTrustedList(Array.from({ length: 50 }, (_, i) => `b${i}.com`)).length, 30);
  assert.deepEqual(normalizeTrustedList("x"), []);
});

test("reenvío manual: Gmail/Outlook nunca son el banco, y se reconoce el banco original", () => {
  for (const d of ["gmail.com", "hotmail.es", "outlook.com.co", "yahoo.com.mx", "icloud.com"]) assert.equal(isPersonalMailDomain(d), true, d);
  for (const d of ["bancolombia.com.co", "bbva.mx", "nequi.com.co", ""]) assert.equal(isPersonalMailDomain(d), false, d);
  const gmail = "---------- Forwarded message ---------\nDe: Bancolombia <alertasynotificaciones@an.notificacionesbancolombia.com>\nDate: lun, 1 dic 2026\nSubject: Compra";
  assert.equal(forwardedOriginalSender(gmail), "alertasynotificaciones@an.notificacionesbancolombia.com");
  assert.equal(forwardedOriginalSender("*From:* BBVA <avisos@bbva.mx>"), "avisos@bbva.mx");
  assert.equal(forwardedOriginalSender("sin cabeceras"), null);
});
