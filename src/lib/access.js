// Acceso a la app según el SERVIDOR (prueba de 7 días / plan pagado / vencido).
// La app nunca decide esto con el reloj del celular: solo muestra lo que
// responde get-access (mamaceo-payments). Ver docs/PATRON-PRUEBA-Y-ACCESO.md.
import { useCallback, useEffect, useRef, useState } from "react";
import { getAwsAuthToken } from "./awsClient";

export const PAYMENTS_URL = "https://p5ftnawyxe.execute-api.us-east-1.amazonaws.com/default/mamaceo-payments";
export const SUPPORT_WHATSAPP = "https://wa.me/573181751966?text=Hola%21+Ya+pagu%C3%A9+Mam%C3%A1+CEO+App+y+mi+plan+no+se+activa";
const REFRESH_MS = 15 * 60 * 1000;

async function paymentsCall(action, extra = {}) {
  const token = await getAwsAuthToken();
  if (!token) throw new Error("Sin sesión");
  const res = await fetch(PAYMENTS_URL, {
    method: "POST",
    mode: "cors",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action, ...extra }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json.error || `Error ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

export async function fetchAccess() {
  const a = await paymentsCall("get-access");
  // Diferencia entre el reloj del servidor y el del celular, solo para que el
  // contador avance en pantalla; el dato de cuánto queda lo da el servidor.
  return { ...a, clockOffset: (a.serverNow || Date.now()) - Date.now(), fetchedAt: Date.now() };
}

export const checkPendingHotmart = () => paymentsCall("check-pending-hotmart");
export const reportOtherEmail = (purchaseEmail, transaction) =>
  paymentsCall("report-other-email", { purchaseEmail, transaction });

/** Plan con el que se pintan los candados del menú. "premium" (códigos beta) = CEO. */
export function planFromAccess(access) {
  if (!access) return null;
  if (access.status === "admin") return "ceo";
  if (access.status === "expired") return "free";
  return access.plan === "premium" ? "ceo" : access.plan || "free";
}

/** Milisegundos que faltan según el servidor (para el contador del banner). */
export function msLeft(access, until) {
  if (!access || !until) return null;
  return Math.max(0, until - (Date.now() + (access.clockOffset || 0)));
}

/**
 * Hook: trae el acceso al iniciar sesión, al volver a la pestaña y cada 15 min.
 * Si la red falla deja el último valor conocido (no bloquea a quien pagó).
 */
export function useServerAccess(userId, enabled) {
  const [access, setAccess] = useState(null);
  const [error, setError] = useState(null);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (!userId || !enabled || busy.current) return null;
    busy.current = true;
    try {
      const a = await fetchAccess();
      setAccess({ ...a, forUser: userId });
      setError(null);
      return a;
    } catch (e) {
      setError(e);
      return null;
    } finally {
      busy.current = false;
    }
  }, [userId, enabled]);

  useEffect(() => {
    if (!userId || !enabled) return undefined;
    const first = setTimeout(refresh, 0);
    const timer = setInterval(refresh, REFRESH_MS);
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId, enabled, refresh]);

  // Al cerrar sesión o cambiar de cuenta, olvidar el acceso anterior.
  const shownAccess = access && access.forUser === userId ? access : null;
  return { access: shownAccess, error, refresh };
}

/**
 * Espera a que el plan se active (después de pagar): pregunta cada 4 s
 * durante 2 minutos. onTick recibe el acceso de cada vuelta.
 */
export async function waitForPaidAccess({ onTick, signal, everyMs = 4000, maxMs = 120000 } = {}) {
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    if (signal?.aborted) return null;
    try {
      await checkPendingHotmart().catch(() => null);
      const a = await fetchAccess();
      onTick?.(a);
      if (a.status === "paid" || a.status === "admin") return a;
    } catch { /* red inestable: seguimos intentando */ }
    await new Promise((r) => setTimeout(r, everyMs));
  }
  return null;
}
