import { callToolApi } from "../../lib/apiClient";

// TODO: reemplazar con la URL real una vez creada la ruta — ver
// lambda/MOVEMENTS-SYNC-DEPLOY.md.
const MOVEMENTS_SYNC_URL = "https://p5ftnawyxe.execute-api.us-east-1.amazonaws.com/default/mamaceo-movements-sync";

// Mientras la URL siga siendo el marcador, la app no muestra la conexión
// con el correo (evita el "Failed to fetch" antes de desplegar el backend).
export const isMovementsSyncConfigured = !MOVEMENTS_SYNC_URL.includes("REEMPLAZAR");

export const getMyAddress = () =>
  callToolApi(MOVEMENTS_SYNC_URL, { action: "get-my-address" });

// Devuelve { pending, trusted, gmailConfirm }.
export const listPending = () =>
  callToolApi(MOVEMENTS_SYNC_URL, { action: "list-pending" });

export const resolvePending = (itemId, confirmed) =>
  callToolApi(MOVEMENTS_SYNC_URL, { action: confirmed ? "confirm" : "discard", itemId });

// "Este es mi banco": desde ahora sus correos firmados entran solos.
// destination: "home" (personal → Hogar), "business" (negocio) o "both" (lo revisa ella).
export const trustSender = (domain, destination = "home") =>
  callToolApi(MOVEMENTS_SYNC_URL, { action: "trust-sender", domain, destination });

export const untrustSender = (domain) =>
  callToolApi(MOVEMENTS_SYNC_URL, { action: "untrust-sender", domain });
