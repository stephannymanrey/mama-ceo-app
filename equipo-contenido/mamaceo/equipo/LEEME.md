# Equipo Mamá CEO

Cuatro agentes: **estrategia → contenido → edición → métricas**, y vuelve a estrategia con lo aprendido. Es el mismo
sistema del equipo Creanautas (`../../creanautas/equipo/`), adaptado a Mamá CEO App. La conversación principal con
Stephanny coordina: abre los chats, le resume lo que reporta cada uno y le recuerda qué falta aprobar.

## Cómo se comunican
- `tablero.md`: en qué paso va cada video, quién lo tiene y los mensajes entre agentes. Se lee al empezar y se actualiza
  al terminar. Los mensajes llevan fecha, de quién y para quién; quien lo resuelve lo marca [x].
- `estrategia.md`: la estrategia vigente (la escribe estrategia).
- `videos/<tema>.md`: la ficha de cada video, con estas partes: Encargo (estrategia), Guion (contenido), Edición
  (edición), Resultados (métricas) y Aprobaciones. Cada agente escribe solo su parte. Para semanas completas, una
  carpeta `videos/semana-DD-DD/` con una ficha por día.
- `metricas/<fecha>.md`: los informes (métricas).
- Aviso directo: si otro agente tiene chat abierto, se le escribe con SendMessage, empezando por «De → para:». Lo
  importante queda siempre también en el tablero. Un aviso pasa trabajo, nunca aprobaciones.

## Aprobaciones
- Solo Stephanny aprueba: la estrategia, el guion, el video entero, la miniatura y las descripciones.
- Cada agente le pregunta en su propio chat y para hasta que ella responde. Anota la aprobación en la ficha con sus
  palabras y la fecha.
- Para ir rápido se puede aprobar en bloque (7 temas juntos, 7 guiones juntos), si ella lo pide.

## Reglas de todos
- Leer antes `../MARCA.md` y `../../preferencias.md`. Todo en español de Colombia, claro y corto, sin tecnicismos.
- No publicar, enviar ni responder nada en redes. No tocar el código de la app ni hacer commits.
- No inventar cifras, testimonios ni funciones. Los testimonios de la landing no se usan en videos hasta que Stephanny
  confirme que son reales y tiene permiso. Nada de datos personales de la familia ni de las usuarias.
- Las pantallas de la app que salgan en video llevan datos de ejemplo, nunca datos reales de clientas.
- Nunca leer, copiar ni mostrar claves (`PEGA-AQUI-TU-CLAVE-ELEVENLABS.txt`, `.env*`).
- No mezclar con Creanautas: cada marca tiene su carpeta, su tablero y sus redes.
