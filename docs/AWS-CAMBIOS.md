# Cambios en AWS para la prueba de 7 días

Rama: `trial-7-dias-y-planes`. **Nada de esto está desplegado todavía.** Este documento dice qué cambiar, en qué orden y cómo deshacerlo.

Todo va en la cuenta de Mamá CEO (583774054429), región us-east-1.

---

## 0. Antes de empezar (5 minutos)

1. En la Lambda `mamaceo-payments` → Configuración → Variables de entorno, confirma que exista **`HOTMART_HOTTOK`**. Si no existe, el webhook nuevo rechaza todos los avisos de Hotmart. Ver `HOTMART-CONFIG.md`.
2. Corre las pruebas en tu computador: `npm run test:lambda` (deben pasar todas, hoy son 58).

## 1. Variables de entorno

**Iguales en las 6 Lambdas** que revisan el acceso: `mamaceo-payments`, `mamaceo-user-data`, `mamaceo-gemini`, `mamaceo-invoicing`, `mamaceo-movements-sync` y `mamaceo-inbound-mail`. Si no pones ninguna, se usan los valores por defecto, que son los que acordamos.

| Variable | Valor recomendado | Nota |
|---|---|---|
| `TRIAL_DAYS` | `7` | |
| `TRIAL_PLAN` | `emprendedora` | |
| `TRIAL_AI_LIMIT` | `20` | |
| `GRACE_DAYS` | `3` | |
| `MIGRATE_FREE_TRIAL` | `true` | Las cuentas gratis existentes reciben una prueba de 7 días desde el lanzamiento |
| `ACCESS_ENFORCE` | `true` | Interruptor de emergencia (ver sección 6) |
| `ADMIN_EMAILS` | tu correo | Opcional si usas el grupo `admin` de Cognito (sección 4) |

Solo en `mamaceo-payments`:

| Variable | Valor |
|---|---|
| `HOTMART_HOTTOK` | el hottok de Hotmart (**obligatoria**) |
| `HOTMART_OFFER_MAP` | ver `HOTMART-CONFIG.md` |
| `HOTMART_ANNUAL_OFFERS` | ver `HOTMART-CONFIG.md` |
| `BETA_MAX_USES` | `50` (o el número que decidas) |

En `mamaceo-invoicing`, `mamaceo-movements-sync` y `mamaceo-inbound-mail` agrega también `USER_STATES_TABLE` = `user_states`. Estas Lambdas usan otras tablas, y el acceso vive en `user_states`.

## 2. Permisos (IAM)

Cada Lambda tiene su propio rol. Agrega **solo** estos permisos sobre la tabla `user_states` (`arn:aws:dynamodb:us-east-1:583774054429:table/user_states`):

| Lambda | Permisos nuevos | Para qué |
|---|---|---|
| `mamaceo-payments` | `dynamodb:PutItem`, `dynamodb:DeleteItem` (ya tenía `GetItem`, `UpdateItem`, `Scan`) | Que cada transacción de Hotmart se aplique una sola vez, el registro de prueba por correo, los usos de los códigos beta y las solicitudes de "pagué con otro correo" |
| `mamaceo-user-data` | `dynamodb:PutItem` | Reservar el correo de la prueba |
| `mamaceo-gemini` | `dynamodb:PutItem` | Lo mismo |
| `mamaceo-invoicing` | `dynamodb:GetItem`, `dynamodb:UpdateItem`, `dynamodb:PutItem` sobre `user_states` | Leer el acceso e iniciar la prueba |
| `mamaceo-movements-sync` | `dynamodb:GetItem`, `dynamodb:UpdateItem`, `dynamodb:PutItem` sobre `user_states` | Lo mismo |
| `mamaceo-inbound-mail` | `dynamodb:GetItem` sobre `user_states` | Solo leer el acceso (nunca inicia una prueba) |

Ejemplo de política para `mamaceo-user-data`:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["dynamodb:PutItem"],
    "Resource": "arn:aws:dynamodb:us-east-1:583774054429:table/user_states"
  }]
}
```

## 3. Rutas de API Gateway

**No hay rutas nuevas.** La consulta de acceso es una acción nueva dentro de la ruta que ya existe:

| Ruta | Autorización | Cambio |
|---|---|---|
| `POST /default/mamaceo-payments` | Ninguna en API Gateway (la Lambda verifica el token ella misma, porque Hotmart no manda token) | Nuevas acciones: `get-access` y `report-other-email` |
| `/default/mamaceo-user-data`, `/mamaceo-gemini`, `/mamaceo-invoicing`, movements-sync | JWT de Cognito (sin cambios) | Ahora responden `402` cuando el acceso está vencido |

La Lambda vieja `mamaceo-gemini.js` del repositorio (la función `mamaceo-claude`) **no la usa la app**. Todavía lee el plan desde el blob `data`, que la usuaria puede editar. **Si su ruta sigue publicada, bórrala o desactívala.**

## 4. (Recomendado) Grupo de admin en Cognito

En vez de poner correos en `ADMIN_EMAILS`:
1. Ve a Cognito → User pool `us-east-1_ZvJgj7iG1` → Grupos → **Crear grupo** con el nombre `admin`.
2. Agrega tu usuaria a ese grupo.
3. Cierra sesión y vuelve a entrar, para que el token traiga el grupo.

La app ya no decide quién es admin por el correo del perfil.

## 5. Orden de despliegue

Hazlo el mismo día, en este orden. Para cada Lambda **con `_shared/`** se sube un .zip:
- el archivo renombrado a `index.mjs`;
- la carpeta `_shared/` completa, que ahora incluye `access.mjs` y `hotmart.mjs`.

Ver `lambda/README.md`.

1. **`mamaceo-payments`** (.zip). Primero configura sus variables. Después haz el "envío de prueba" de Hotmart y revisa el log (ver `HOTMART-CONFIG.md`).
2. **`mamaceo-user-data`** (.zip).
3. **`mamaceo-gemini`** (editor de la consola, sin zip):
   - pega `lambda/index.mjs` como `index.mjs`;
   - crea la carpeta `_shared` y dentro el archivo `access.mjs`, y pega `lambda/_shared/access.mjs`. `access.mjs` no necesita `npm install`;
   - revisa que el **tiempo de espera** sea de al menos 30 segundos;
   - este despliegue también incluye lo pendiente de antes: dictado de finanzas, ilustraciones del Vision Board y mensajes de seguimiento.
4. **`mamaceo-invoicing`**, **`mamaceo-movements-sync`** y **`mamaceo-inbound-mail`** (.zip).
5. **`mamaceo-admin-actions`**: ahora `set-plan` exige `premiumExpiresAt`.
6. **La app**: pasa la rama a `staging`, prueba con la lista de la sección 8 y después pásala a `master`.

**Por qué este orden es seguro:** durante los primeros 7 días nadie queda vencido. Las cuentas gratis existentes reciben su prueba la primera vez que entran, y las pagadas siguen pagadas. Así que si la app llega unas horas después de las Lambdas, no se bloquea a nadie.

## 6. Cómo deshacerlo

- **Rápido, sin desplegar nada:** pon `ACCESS_ENFORCE` = `false` en las 6 Lambdas. Nadie queda bloqueado: el acceso se sigue calculando y mostrando, pero no se aplica. Para volver, ponlo en `true`.
- **Completo:** vuelve a desplegar la versión anterior de cada Lambda. Cada Lambda guarda versiones; también puedes sacarla del repositorio con `git show master:lambda/<archivo>`. En Amplify, vuelve a desplegar el commit anterior de `master`.
- Los datos nuevos (`trialStartedAt`, `trialEndsAt`, registros `trialemail#…`, `hotmart#…`, `payclaim#…`, `betause#…`) no molestan a la versión anterior. Llevan `#` en la clave, y el panel admin ya ignora esas filas.

## 7. Alerta de gastos

- **AWS Budgets** → Crear presupuesto → "Presupuesto de costos" mensual de, por ejemplo, USD 20, con aviso al 80% a tu correo.
- **Anthropic** (console.anthropic.com) → Settings → Limits: pon un tope mensual de gasto. Durante la prueba cada persona tiene máximo 20 generaciones de Studio/ReelCut (`TRIAL_AI_LIMIT`), además de los topes diarios que ya existían.

## 8. Lista de pruebas a mano (en staging, con cuentas falsas)

Usa alias de tu correo (`tucorreo+prueba1@gmail.com`) y bórralas al terminar.

1. **Cuenta nueva:** te registras → ves arriba "Te quedan 7 días de tu prueba gratis · Activa tu plan" → puedes usar Studio.
2. **Misma persona, otra cuenta:** registras `tucorreo+prueba2@gmail.com` → no recibe prueba ("Ya usaste tu prueba gratis").
3. **Prueba vencida:** en DynamoDB, a la cuenta de prueba ponle `trialEndsAt` = una fecha pasada (en milisegundos) → al recargar ves la pantalla de planes. Desde ahí:
   - Exportar CSV funciona.
   - Cerrar sesión funciona.
   - Studio responde "trial_expirado" aunque lo llames directo.
4. **Pagar estando vencida:** usa el "envío de prueba" de Hotmart con el correo de esa cuenta, o `set-plan` con fecha futura → toca "Ya pagué, activar mi plan" → en menos de 2 minutos dice "¡Listo!" y entras sin cerrar sesión.
5. **/gracias con sesión:** abre `/gracias` estando vencida y activa el plan como en el paso 4 → la página avisa "¡Listo!".
6. **Pagué con otro correo:** llena el formulario → aparece el registro `payclaim#…` en DynamoDB y **no** se activa nada solo.
7. **Cambiar la hora del celular** a dentro de 1 mes → la app no cambia (manda el servidor).
8. **Las cuentas pagadas siguen igual:** Andrea Parralez (Emprendedora hasta el 24-jul-2027, en sus dos cuentas) entra normal y no ve el aviso de prueba.
9. **Vision Board** funciona aunque la prueba esté vencida.
10. **Borrar la cuenta** desde la pantalla de planes funciona.
