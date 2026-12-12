# Equipo de contenido Mamá CEO · cómo instalarlo

El mismo sistema del equipo Creanautas: 4 agentes con chat propio (Estrategia, Contenido, Edición, Métricas) y una
conversación coordinadora que te resume lo que hace cada uno. Hacen videos animados con CODE ART, igual que los de
Creanautas, pero con la marca de Mamá CEO.

## Cómo funciona
```
Estrategia ──► Contenido ──► Edición ──► (tú publicas) ──► Métricas
    ▲  propone temas   escribe guion   hace el video         mide
    └──────────────────── lo aprendido ◄─────────────────────┘
```
- Se hablan con avisos directos entre chats y dejan todo anotado en `tablero.md` y en la ficha de cada video.
- Tú apruebas en cada chat: la estrategia, el guion, el video y las descripciones. Nadie publica por ti.

## Qué hay en este kit
- `.claude/agents/` (en la raíz del repo): los 4 agentes. Funcionan cuando abres Claude Code en la carpeta del repo
  mama-ceo-app en tu computador.
- `equipo-contenido/mamaceo/`: se copia a `CODE ART/mamaceo/`, al lado de `CODE ART/creanautas/`.
  - `MARCA.md`: qué es la app, público, funciones, planes, colores y letras.
  - `equipo/LEEME.md`: reglas del equipo. `equipo/tablero.md`. `equipo/estrategia.md`: borrador con 7 temas.
  - `equipo/videos/` y `equipo/metricas/`: vacías; las llenan los agentes.

## Pasos (en tu computador)
1. En la carpeta del repo mama-ceo-app, trae esta rama:
   `git fetch origin claude/vigilant-babbage-juaplt` y `git checkout claude/vigilant-babbage-juaplt`
   (o pídele a Claude que la una a master).
2. Copia la carpeta `equipo-contenido/mamaceo` a `C:\Users\Lenovo\OneDrive\Escritorio\CODE ART\mamaceo`.
3. Abre Claude Code en la carpeta del repo mama-ceo-app y pega este mensaje:

> Revisa `equipo-contenido/INSTALAR.md` y los agentes de `.claude/agents/`. Ya copié la carpeta a
> `CODE ART/mamaceo`. Haz con Mamá CEO lo mismo que hiciste con Creanautas: abre 4 chats individuales llamados
> «Estrategia · Mamá CEO», «Contenido · Mamá CEO», «Edición · Mamá CEO» y «Métricas · Mamá CEO», cada uno con su
> agente, enlazados entre sí para que se puedan avisar, y quédate tú como coordinadora que me resume sus avisos.
> No conectes ninguna red. Empieza por Estrategia con el borrador de `mamaceo/equipo/estrategia.md`: quiero la
> estrategia de la primera semana, 1 video diario en @unamamaconproposito_.

## Ya decidido (12-12-2026)
- Se publica en **@unamamaconproposito_**, **1 video diario**.
- Videos **animados** que **muestran la app por dentro** según el tema.
- Todos invitan a la clase gratis **«Mi sistema diario para organizar hogar, hijos y negocio»** (VSL).
