import { useState, useEffect, useCallback, useRef } from "react";
import { getMyAddress, listPending, resolvePending, trustSender, untrustSender, isMovementsSyncConfigured } from "./api";

const REFRESH_MS = 10 * 60 * 1000;

/**
 * Movimientos que llegan del correo.
 *
 * - Al abrir la app, cada 10 minutos y al volver a la pestaña, revisa la bandeja.
 * - Lo que viene firmado por un banco en el que ella confía (autoAccept del
 *   servidor) se agrega solo con onAutoApply. App decide si es un posible
 *   duplicado de algo que ya dictó o escribió; en ese caso lo deja en la
 *   bandeja para que ella diga "es el mismo" o "agrégalo".
 * - Lo demás queda "por revisar".
 *
 * Cada item automático trae destination: "home" o "business" (según lo que ella
 * eligió para ese banco); App lo guarda en Hogar o en Finanzas del negocio.
 *
 * onAutoApply(items) → { applied: [item_id], duplicates: { [item_id]: filaParecida } }
 */
export function useEmailSync({ enabled, onAutoApply, findDuplicate }) {
  const active = enabled && isMovementsSyncConfigured;
  const [state, setState] = useState({ loaded: false, pending: [], trusted: [], trustedDest: {}, gmailConfirm: null, error: "" });
  const [address, setAddress] = useState("");
  const [lastAuto, setLastAuto] = useState([]); // lo que entró solo en la última revisión (para el aviso y "deshacer")
  const busy = useRef(false);
  const applyRef = useRef(onAutoApply);
  useEffect(() => { applyRef.current = onAutoApply; }, [onAutoApply]);
  // Lo que queda por revisar también se compara con lo ya registrado: si llega el
  // correo de PSE y el del banco por el mismo pago, el segundo pregunta "¿Es el mismo?".
  const dupRef = useRef(findDuplicate);
  useEffect(() => { dupRef.current = findDuplicate; }, [findDuplicate]);

  const refresh = useCallback(async () => {
    if (!active || busy.current) return;
    busy.current = true;
    try {
      const res = await listPending();
      if (res.error) { setState((s) => ({ ...s, loaded: true, error: res.status === 402 ? "" : res.error })); return; }
      let pending = res.pending || [];
      const auto = pending.filter((p) => p.autoAccept && p.kind !== "gmail-confirm");
      let applied = [];
      let duplicates = {};
      if (auto.length && applyRef.current) {
        const out = applyRef.current(auto) || {};
        applied = out.applied || [];
        duplicates = out.duplicates || {};
      }
      // Solo se saca de la bandeja lo que de verdad quedó guardado.
      await Promise.all(applied.map((id) => resolvePending(id, true)));
      const appliedSet = new Set(applied);
      if (applied.length) setLastAuto(auto.filter((p) => appliedSet.has(p.item_id)));
      pending = pending
        .filter((p) => !appliedSet.has(p.item_id))
        .map((p) => {
          if (duplicates[p.item_id]) return { ...p, _dup: duplicates[p.item_id] };
          const dup = !p.autoAccept && dupRef.current ? dupRef.current(p) : null;
          return dup ? { ...p, _dup: dup } : p;
        });
      setState({ loaded: true, pending, trusted: res.trusted || [], trustedDest: res.trustedDest || {}, gmailConfirm: res.gmailConfirm || null, error: "" });
    } finally {
      busy.current = false;
    }
  }, [active]);

  useEffect(() => {
    if (!active) return undefined;
    refresh();
    const t = setInterval(refresh, REFRESH_MS);
    const onVis = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
  }, [active, refresh]);

  const loadAddress = useCallback(async () => {
    if (!active) return { error: "no disponible" };
    const res = await getMyAddress();
    if (!res.error) setAddress(res.address || "");
    return res;
  }, [active]);

  const removeLocal = (ids) => setState((s) => ({ ...s, pending: s.pending.filter((p) => !ids.includes(p.item_id)) }));

  // Quita de la bandeja (después de agregarlo a Hogar/Negocio, o al descartarlo).
  const resolve = useCallback(async (item, confirmed) => {
    const res = await resolvePending(item.item_id, confirmed);
    if (!res.error) removeLocal([item.item_id]);
    return res;
  }, []);

  const trust = useCallback(async (domain, destination = "home") => {
    const res = await trustSender(domain, destination);
    if (!res.error) setState((s) => ({ ...s, trusted: res.trusted || s.trusted, trustedDest: res.trustedDest || s.trustedDest }));
    return res;
  }, []);

  const untrust = useCallback(async (domain) => {
    const res = await untrustSender(domain);
    if (!res.error) setState((s) => ({ ...s, trusted: res.trusted || [], trustedDest: res.trustedDest || {} }));
    return res;
  }, []);

  const dismissGmailConfirm = useCallback(async () => {
    const c = state.gmailConfirm;
    if (!c) return;
    setState((s) => ({ ...s, gmailConfirm: null }));
    await resolvePending(c.item_id, false);
  }, [state.gmailConfirm]);

  return {
    active, ...state, address, loadAddress, refresh, resolve, trust, untrust, dismissGmailConfirm,
    lastAuto, clearLastAuto: () => setLastAuto([]),
    connected: state.trusted.length > 0,
  };
}
