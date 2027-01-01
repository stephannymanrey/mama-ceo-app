# Configuración de Hotmart

Hotmart cobra fuera de la app. Cuando pasa algo con una compra, Hotmart avisa (webhook) a la Lambda `mamaceo-payments`, y esa Lambda da, extiende o quita el plan.

## 1. Las 3 variables que tiene que tener `mamaceo-payments`

### `HOTMART_HOTTOK` (obligatoria)

Es la "contraseña" que Hotmart manda con cada aviso. **Sin esta variable, el webhook rechaza todos los avisos** (responde 500 y Hotmart reintenta). Así nadie se puede regalar un plan haciéndose pasar por Hotmart.

Dónde encontrarla: Hotmart → Herramientas → Webhook (API y notificaciones) → tu configuración → **Hottok**. Cópiala tal cual en la variable de la Lambda.

### `HOTMART_OFFER_MAP`

Qué plan da cada oferta. Es un JSON de `"código de oferta": "plan"`. El código de oferta es lo que va después de `off=` en el link de pago.

Con las ofertas que tienes hoy (mensuales y anuales):

```json
{"x324h3to":"mama","p2i17fh0":"emprendedora","f4oowsve":"ceo","56ccbjyb":"mama","03099551":"emprendedora","sd3qm0jg":"ceo"}
```

**Las 3 ofertas anuales nuevas de fin de año.** Cuando las crees en Hotmart, cambia `CODIGO_HOGAR`, `CODIGO_EMPRENDEDORA` y `CODIGO_COMPLETO` por sus códigos reales y agrégalas:

```json
{"x324h3to":"mama","p2i17fh0":"emprendedora","f4oowsve":"ceo","56ccbjyb":"mama","03099551":"emprendedora","sd3qm0jg":"ceo","CODIGO_HOGAR":"mama","CODIGO_EMPRENDEDORA":"emprendedora","CODIGO_COMPLETO":"emprendedora"}
```

(Hogar = plan Mamá; Emprendedora = Emprendedora; Completo = Emprendedora, como lo pediste.)

> ⚠️ **Una oferta que no esté en esta lista NO da ningún plan.** Antes, una oferta desconocida regalaba el plan Mamá. Ahora queda en el log de CloudWatch con el texto `HOTMART OFERTA DESCONOCIDA`, para que la agregues y actives a esa clienta a mano.

### `HOTMART_ANNUAL_OFFERS`

Los códigos de las ofertas **anuales**, separados por coma. Estas dan 370 días; todas las demás dan 35. Agrega aquí las 3 nuevas:

```
56ccbjyb,03099551,sd3qm0jg,CODIGO_HOGAR,CODIGO_EMPRENDEDORA,CODIGO_COMPLETO
```

## 2. Qué hace cada aviso de Hotmart

| Aviso (evento) | Qué pasa con el acceso |
|---|---|
| `PURCHASE_APPROVED` (compra aprobada) | Da o **extiende** el plan: 35 días si es mensual, 370 si es anual. Si todavía le quedan días, se suman al vencimiento que ya tenía. **Nunca acorta un plan.** |
| `PURCHASE_COMPLETE` (compra completa, llega después de la garantía) | Nada nuevo. Es la misma compra y no suma dos veces |
| Renovación mensual o anual | Llega como `PURCHASE_APPROVED` con un número de transacción nuevo, así que extiende |
| `SUBSCRIPTION_CANCELLATION` (canceló la suscripción) | **No corta.** Sigue con acceso hasta la fecha que ya pagó; solo se anota |
| `PURCHASE_REFUNDED` (reembolso) | Quita el acceso de inmediato |
| `PURCHASE_CHARGEBACK` (contracargo) | Quita el acceso de inmediato |
| `PURCHASE_DELAYED` (pago atrasado) | No corta; se anota. Si la renovación no llega, el plan vence solo (más 3 días de gracia) |
| `PURCHASE_PROTEST` (reclamo abierto), `PURCHASE_CANCELED`, `PURCHASE_EXPIRED` y otros | No cambian el acceso; quedan en el log |

Además:
- **Cada transacción se aplica una sola vez.** Si Hotmart reintenta el mismo aviso, se ignora.
- **Compró antes de tener cuenta.** La compra queda pendiente con su correo y se aplica sola cuando crea la cuenta (o inicia sesión) con ese mismo correo. Funciona aunque su prueba ya haya vencido.
- **Una misma persona con dos cuentas con el mismo correo** (por ejemplo, una con Google y otra con contraseña, como Andrea): se activan las dos.
- **"Pagué con otro correo".** La persona escribe el correo con el que pagó y el número de transacción de Hotmart (empieza por HP). **Eso no activa nada solo:** queda guardado en la tabla `user_states` con la clave `payclaim#<id de la usuaria>`, estado `pendiente`. Tú lo revisas en Hotmart y, si está bien, activas el plan con `set-plan` desde `mamaceo-admin-actions`.

> ℹ️ No pude confirmar en la documentación oficial de Hotmart la forma exacta de cada aviso: su página no deja leerse de forma automática. Por eso el código acepta las dos formas conocidas:
> - Oferta: en `data.purchase.offer.code` o en `data.offer.code`.
> - Correo: en `data.buyer.email` o en `data.subscriber.email`.
> - Hottok: en el encabezado `X-HOTMART-HOTTOK` o en el campo `hottok`.
>
> **Antes de lanzar, haz un "envío de prueba" desde Hotmart** (Herramientas → Webhook → Probar) y revisa en CloudWatch que aparezca una línea `{"hotmart":"PURCHASE_APPROVED",...}` con la oferta y la transacción llenas.

## 3. Página de gracias

En Hotmart, pon como página de gracias, para todas las ofertas:

```
https://www.mamaceoapp.co/gracias
```

El código **no necesita cambios** para esto: la ruta `/gracias` ya existe.
- Con la sesión iniciada, la página pregunta cada 4 segundos, hasta por 2 minutos, si el plan ya se activó, y avisa "¡Listo!". Si no llega, ofrece WhatsApp y el formulario "¿Pagaste con otro correo?".
- Sin sesión, explica que cree su cuenta con el mismo correo del pago.

Opcional: si agregas `?plan=mama`, `?plan=emprendedora` o `?plan=ceo`, la página muestra el nombre del plan.

## 4. Códigos de la incubadora y la Academia (beta)

Son los códigos que dan tiempo gratis a las chicas de la incubadora y de UMP Academy. Viven en la variable `BETA_CODES` de `mamaceo-payments`: solo se guarda una huella del código (su hash), nunca el código en texto.

Reglas nuevas:
- **No pisan un plan pagado.** Si la persona ya tiene un plan vigente, el código no se aplica.
- **Una vez por persona y por código** (se cuenta por correo normalizado).
- **Tope total de usos por código**: 50 por defecto (variable `BETA_MAX_USES`). Para que un código tenga su propio tope, agrégale `"maxUses": 30` en `BETA_CODES`.
- Siguen teniendo su fecha de vencimiento (`expiry`) y los días que dan (`days`).

## 4b. La Ruta UMP incluye el plan CEO

Desde enero de 2027, cada pago de la Ruta UMP (producto `G96336279V`) da el
plan CEO de Mamá CEO mientras la alumna esté activa. Las ofertas ya están en el
código (`RUTA_UMP_OFFERS` en `lambda/_shared/hotmart.mjs`), así que no hay que
agregarlas a `HOTMART_OFFER_MAP`:

| Oferta de la Ruta | Código | Días de plan CEO por pago |
|---|---|---|
| Mensual | `bqn715ih` | 35 |
| Semestral | `eqgkdi2m` | 185 |
| Anual | `yek1einx` | 370 |

Para que funcione hay que hacer dos cosas a mano:

1. Subir de nuevo la Lambda `mamaceo-payments` (zip con `index.mjs` + `_shared/`).
2. En Hotmart, en el producto de la Ruta UMP, agregar el webhook (postback) con
   la misma URL de `mamaceo-payments` que ya usan los planes de Mamá CEO, con
   los eventos de compra aprobada, completa, reembolso y contracargo.

El código de alumna `ESTUDIANTEINCUB` quedó retirado: ya no da plan aunque
siga en `BETA_CODES`, para que una alumna que cancela la Ruta no se quede con
Mamá CEO. Quien ya lo usó conserva el tiempo que le quedaba.

Si la alumna aún no tiene cuenta en Mamá CEO, el plan queda pendiente y se
aplica cuando se registre con el mismo correo con el que pagó la Ruta. Si deja
de pagar, el plan vence solo; si pide reembolso, se quita de inmediato.

## 5. Solo Hotmart

Todos los pagos entran por Hotmart. El código de PayPal y de Mercado Pago se eliminó (app y Lambda de pagos). Antes, abrir `?mp_result=approved&mp_plan=ceo` en el navegador activaba un plan; eso ya no existe.

En la Lambda **mamaceo-payments** puedes borrar las variables `PAYPAL_CLIENT_ID`, `PAYPAL_SECRET` y `PAYPAL_PLAN_IDS` si las tiene. Las suscripciones de PayPal o Mercado Pago que sigan activas (si queda alguna) hay que cancelarlas desde esas plataformas.
