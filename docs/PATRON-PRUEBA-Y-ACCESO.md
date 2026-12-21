# Patrón: prueba gratis y acceso controlados por el servidor

Este documento explica, en términos generales, cómo funciona la prueba gratis de Mamá CEO App. La idea es poder repetir el mismo sistema en otro producto (por ejemplo, academia-app).

## La idea en una frase

**El servidor es el único que decide si una persona puede usar la app.** La app solo pregunta y muestra lo que le responden. Nada de lo que pase en el celular o el navegador (cambiar la hora, editar datos, llamar a la API directo) puede dar acceso.

## Los 4 estados posibles

| Estado | Qué significa | Qué ve la persona |
|---|---|---|
| `trial` | Está dentro de sus 7 días gratis | Un aviso fijo arriba: "Te quedan X días de tu prueba gratis · Activa tu plan" (los últimos 2 días cuenta horas y cambia de color) |
| `paid` | Pagó y su plan no ha vencido (más 3 días de gracia) | La app normal, con lo que incluye su plan |
| `expired` | Se le acabó la prueba, o venció su plan | La pantalla de planes, donde solo puede pagar, decir "ya pagué", exportar sus movimientos, cerrar sesión o eliminar su cuenta |
| `admin` | Es administradora (grupo `admin` en Cognito) | Todo, sin límites |

## Las reglas

1. **El reloj es el del servidor.** El aviso de días también usa la hora del servidor; si alguien adelanta o atrasa la hora del celular, no cambia nada.
2. **Solo cuentan los datos que escribe el servidor.** El plan (`userPlan`, `premiumExpiresAt`) y la prueba (`trialStartedAt`, `trialEndsAt`) son datos aparte. La app no los puede escribir: si los manda, el servidor los ignora. Lo que la usuaria guarda (el "blob" `data`) nunca se usa para decidir el acceso.
3. **La prueba empieza sola** la primera vez que la persona usa la app con su sesión iniciada. Empieza una sola vez: la base de datos rechaza un segundo inicio.
4. **Una prueba por persona, no por cuenta.** El correo se guarda "normalizado", y si alguien crea otra cuenta con el mismo correo, no recibe otra prueba. Normalizar significa:
   - pasarlo a minúsculas;
   - quitarle el `+alias`;
   - en Gmail, quitarle también los puntos.

   Así, `Ana.Perez+2@gmail.com` cuenta como `anaperez@gmail.com`.
5. **Pagar siempre gana sobre la prueba.** Si paga durante la prueba, o después de que venza, queda desbloqueada sin cerrar sesión.
6. **Cada Lambda que se usa revisa el acceso.** Si está vencido, responde `402 trial_expirado` aunque alguien la llame directo, saltándose la app. Siempre se permite:
   - consultar el acceso y revisar una compra pendiente;
   - leer y exportar los propios datos;
   - eliminar la cuenta;
   - usar las mini apps gratis.
7. **Si la consulta falla (por ejemplo, sin internet), la app no bloquea.** Preferimos no dejar por fuera a una clienta que sí pagó. Igual nadie puede usar la app sin acceso, porque cada Lambda vuelve a revisarlo.

## Las piezas

| Pieza | Dónde | Qué hace |
|---|---|---|
| Núcleo del acceso | `lambda/_shared/access.mjs` | Calcula el estado e inicia la prueba. No tiene dependencias, así que lo usan todas las Lambdas |
| Reglas de Hotmart | `lambda/_shared/hotmart.mjs` | Qué hace cada aviso de Hotmart con el acceso (ver `HOTMART-CONFIG.md`) |
| Consulta de acceso | `mamaceo-payments` → acción `get-access` | La app la llama al entrar, al volver a la pestaña y cada 15 minutos |
| Candado en cada Lambda | `mamaceo-user-data`, `mamaceo-gemini` (`index.mjs`), `mamaceo-invoicing`, `mamaceo-movements-sync`, `mamaceo-inbound-mail` | Responden `402` cuando el acceso está vencido |
| App | `src/lib/access.js`, `src/access/*` | Hacen la consulta y muestran el aviso fijo, la pantalla de planes y la espera de "Estamos activando tu plan…" |
| Beneficios | `src/data/planBenefits.js` | Una sola lista de lo que incluye cada plan |

## Configuración (variables de entorno)

Van **iguales en todas las Lambdas** que usan `access.mjs`.

| Variable | Por defecto | Para qué |
|---|---|---|
| `TRIAL_DAYS` | `7` | Días de prueba. `0` = sin prueba |
| `TRIAL_PLAN` | `emprendedora` | Qué plan se prueba |
| `TRIAL_AI_LIMIT` | `20` | Cuántas generaciones de IA (Studio y ReelCut) se pueden hacer en toda la prueba |
| `GRACE_DAYS` | `3` | Días de margen después de que vence un plan pagado, por si la renovación llega tarde |
| `MIGRATE_FREE_TRIAL` | `true` | Las cuentas gratis que ya existían reciben UNA prueba de 7 días desde el lanzamiento |
| `TRIAL_LAUNCH_AT` | (vacía) | Solo hace falta si `MIGRATE_FREE_TRIAL=false`: la fecha de lanzamiento (ej. `2027-01-05`). Las cuentas anteriores a esa fecha no reciben prueba |
| `ADMIN_EMAILS` | (vacía) | Correos de admin, separados por coma. Se respetan solo si el correo está verificado. Es mejor usar el grupo `admin` de Cognito |
| `ACCESS_ENFORCE` | `true` | **Interruptor de emergencia.** Con `false` nadie queda bloqueado (ver `AWS-CAMBIOS.md`) |

## Cómo repetir este sistema en otro producto

1. Copia `access.mjs` (y `hotmart.mjs` si vendes por Hotmart) con sus pruebas.
2. Guarda el plan y la prueba como atributos **aparte** del registro, nunca dentro de los datos que escribe la usuaria.
3. Crea una consulta de acceso que verifique el token de la usuaria y llame a `getAccess`.
4. En **cada** Lambda que cueste dinero o guarde datos, llama a `getAccess` y responde `402` si `hasAccess` da falso.
5. En la app, muestra el estado que da el servidor: el aviso durante la prueba y la pantalla de planes al vencer. Nunca calcules fechas con el reloj del celular.
6. Corre las pruebas: `npm run test:lambda`.
