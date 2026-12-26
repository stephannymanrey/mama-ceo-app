import { useState, useEffect } from "react";
import { GMAIL_FILTER_QUERY, gmailFilterXml } from "../home-finance/financeHelpers";

/**
 * Paso a paso para que los correos del banco lleguen solos a Mamá CEO.
 * Usa el reenvío del propio correo: Mamá CEO nunca entra a su bandeja,
 * solo recibe lo que su correo reenvía.
 */
const PROVIDERS = [
  { key: "gmail", label: "Gmail" },
  { key: "outlook", label: "Outlook / Hotmail" },
  { key: "otro", label: "Otro" },
];

function CopyButton({ text, label = "Copiar" }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2000); }
    catch { /* sin portapapeles: el texto queda visible para copiarlo a mano */ }
  };
  return <button type="button" className="pms-copy" onClick={copy}>{done ? "✓ Copiado" : label}</button>;
}

export default function ConnectEmailWizard({ sync, onClose }) {
  const [provider, setProvider] = useState("gmail");
  const [error, setError] = useState("");
  const { address, loadAddress, gmailConfirm, refresh, dismissGmailConfirm } = sync;

  useEffect(() => {
    if (address) return;
    loadAddress().then((r) => { if (r?.error) setError(r.status === 402 ? "Tu prueba terminó: activa tu plan para conectar tu correo." : "No pudimos crear tu dirección. Intenta de nuevo en un momento."); });
  }, [address, loadAddress]);

  // Mientras está abierto, revisar seguido por si ya llegó el código de Gmail.
  useEffect(() => {
    if (provider !== "gmail") return undefined;
    const t = setInterval(refresh, 15000);
    return () => clearInterval(t);
  }, [provider, refresh]);

  const downloadFilter = () => {
    const blob = new Blob([gmailFilterXml(address)], { type: "application/xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "filtro-mama-ceo.xml";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="hf-overlay" onClick={onClose}>
      <div className="hf-modal pms-wizard" role="dialog" aria-modal="true" aria-labelledby="pms-wiz-title" onClick={(e) => e.stopPropagation()}>
        <div className="hf-modal-head">
          <div>
            <p className="hf-modal-kicker">Conectar mi correo</p>
            <p id="pms-wiz-title" className="hf-modal-title">Que tus movimientos se registren solos</p>
          </div>
          <button type="button" className="hf-modal-close" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>

        <div className="hf-modal-body">
          <p className="pms-wiz-intro">
            Tu correo le reenvía a Mamá CEO <strong>solo</strong> las notificaciones de tu banco. Nunca entramos a tu bandeja
            ni vemos tus otros correos. Lo haces una sola vez.
          </p>

          <div className="hf-seg pms-wiz-seg" role="tablist" aria-label="Tu correo">
            {PROVIDERS.map((p) => (
              <button key={p.key} type="button" role="tab" aria-selected={provider === p.key}
                className={provider === p.key ? "hf-seg-on" : ""} onClick={() => setProvider(p.key)}>{p.label}</button>
            ))}
          </div>

          <ol className="pms-steps">
            <li>
              <p className="pms-step-title">Esta es tu dirección privada de Mamá CEO</p>
              {error ? <p className="pms-error">{error}</p> : (
                <div className="pms-address-row">
                  <code className="pms-address">{address || "Creando tu dirección…"}</code>
                  {address && <CopyButton text={address} />}
                </div>
              )}
              <p className="pms-step-hint">No la compartas: todo lo que llegue a esta dirección se lee como tuyo.</p>
            </li>

            {provider === "gmail" && (
              <>
                <li>
                  <p className="pms-step-title">Agrégala como dirección de reenvío</p>
                  <p className="pms-step-hint">
                    Hazlo desde un computador (la app de Gmail del celular no tiene esta opción). En Gmail: ⚙️ → <em>Ver todos los ajustes</em> →
                    pestaña <em>Reenvío y correo POP/IMAP</em> → <em>Agregar una dirección de reenvío</em> → pega tu dirección → <em>Siguiente</em> → <em>Continuar</em>.
                  </p>
                  <a className="pms-link" href="https://mail.google.com/mail/u/0/#settings/fwdandpop" target="_blank" rel="noopener noreferrer">Abrir esa pantalla de Gmail ↗</a>
                </li>
                <li>
                  <p className="pms-step-title">Confirma con el código que te manda Gmail</p>
                  {gmailConfirm ? (
                    <div className="pms-code-box">
                      {gmailConfirm.code && (
                        <div className="pms-address-row">
                          <code className="pms-code">{gmailConfirm.code}</code>
                          <CopyButton text={gmailConfirm.code} label="Copiar código" />
                        </div>
                      )}
                      {gmailConfirm.link && (
                        <a className="hf-btn hf-btn--green" href={gmailConfirm.link} target="_blank" rel="noopener noreferrer">Confirmar en Gmail ↗</a>
                      )}
                      <p className="pms-step-hint">Pega el código en Gmail, en la misma pestaña de Reenvío. Deja marcado <em>Inhabilitar reenvío</em>: solo queremos reenviar los correos del banco, no todos.</p>
                      <button type="button" className="pms-text-btn" onClick={dismissGmailConfirm}>Ya lo confirmé</button>
                    </div>
                  ) : (
                    <p className="pms-step-hint pms-waiting">⏳ Cuando Gmail lo mande, el código aparece aquí solo.</p>
                  )}
                </li>
                <li>
                  <p className="pms-step-title">Crea el filtro que reenvía solo lo del banco</p>
                  <p className="pms-step-hint">
                    Descarga este filtro. En Gmail: ⚙️ → <em>Ver todos los ajustes</em> → <em>Filtros y direcciones bloqueadas</em> →
                    <em> Importar filtros</em> → elige el archivo → <em>Abrir archivo</em> → <em>Crear filtros</em>.
                    Sirve para bancos de cualquier país.
                  </p>
                  <button type="button" className="hf-btn hf-btn--accent" disabled={!address} onClick={downloadFilter}>⬇️ Descargar filtro</button>
                  <details className="pms-details">
                    <summary>Prefiero crearlo a mano</summary>
                    <p className="pms-step-hint">
                      En Gmail, toca la flecha de la barra de búsqueda → en <em>Contiene las palabras</em> pega esto → <em>Crear filtro</em> →
                      marca <em>Reenviarlo a</em> y elige tu dirección de Mamá CEO → <em>Crear filtro</em>.
                    </p>
                    <div className="pms-address-row">
                      <code className="pms-address">{GMAIL_FILTER_QUERY}</code>
                      <CopyButton text={GMAIL_FILTER_QUERY} />
                    </div>
                    <p className="pms-step-hint">¿Solo quieres un banco? Abre un correo de tu banco → ⋮ → <em>Filtrar mensajes como este</em> → <em>Crear filtro</em> → <em>Reenviarlo a</em>.</p>
                  </details>
                </li>
              </>
            )}

            {provider === "outlook" && (
              <li>
                <p className="pms-step-title">Crea una regla de reenvío</p>
                <p className="pms-step-hint">
                  En Outlook.com: ⚙️ → <em>Correo</em> → <em>Reglas</em> → <em>Agregar nueva regla</em>. Ponle de nombre "Mamá CEO".
                  Condición: <em>El remitente</em> es el correo de tu banco (o <em>El asunto incluye</em>: compra, transferencia, pago, retiro).
                  Acción: <em>Reenviar a</em> → pega tu dirección → <em>Guardar</em>. Repite la condición por cada banco.
                </p>
                <a className="pms-link" href="https://outlook.live.com/mail/0/options/mail/rules" target="_blank" rel="noopener noreferrer">Abrir reglas de Outlook ↗</a>
              </li>
            )}

            {provider === "otro" && (
              <li>
                <p className="pms-step-title">Busca "reenvío" o "reglas" en la configuración de tu correo</p>
                <p className="pms-step-hint">Crea una regla para que los correos de tu banco se reenvíen a tu dirección de Mamá CEO. Si tu banco te deja elegir a qué correo mandar las notificaciones, también puedes poner directamente tu dirección de Mamá CEO.</p>
              </li>
            )}

            <li>
              <p className="pms-step-title">¡Listo!</p>
              <p className="pms-step-hint">
                Cuando llegue el primer correo de tu banco, te preguntamos una sola vez: <em>"¿Este es tu banco?"</em>. Desde ahí,
                todo lo de ese banco entra solo a tus finanzas. Lo que pagues en efectivo o te paguen en mano, díctaselo a Abi con el 🎙️.
              </p>
            </li>
          </ol>
          <button type="button" className="hf-btn hf-btn--primary hf-btn--block" onClick={onClose}>Entendido</button>
        </div>
      </div>
    </div>
  );
}
