/**
 * Beneficios de cada plan — FUENTE ÚNICA para la landing (Landing.jsx), la
 * pantalla de precios (renderPricing en App.jsx), el aviso de "mejora tu
 * plan" y la pantalla de planes al vencer la prueba.
 *
 * Reglas:
 * - Solo se promete lo que la app hace hoy. Si algo es "próximamente", se
 *   dice así o no se pone.
 * - Los números (movimientos, clientas, IA) salen de los límites reales:
 *   USAGE_LIMITS (src/lib/planGating.js, espejo de mamaceo-user-data) y
 *   AI_MONTHLY_LIMITS (espejo de PLAN_LIMITS en lambda/index.mjs). Si
 *   cambias un límite allá, el texto se actualiza solo aquí.
 * - Qué pantalla pide qué plan NO se decide aquí: eso es TOOL_MIN_PLAN.
 */
import { USAGE_LIMITS } from "../lib/planGating.js";

// Generaciones de Studio/ReelCut al mes — igual que PLAN_LIMITS en lambda/index.mjs.
export const AI_MONTHLY_LIMITS = { emprendedora: 60, ceo: 200 };

const fmt = (n) => (n === Infinity ? "ilimitados" : String(n));

export const PLAN_BENEFITS = {
  mama: {
    id: "mama",
    name: "Mamá",
    emoji: "🌸",
    tagline: "Para empezar a organizar",
    desc: "Para la mamá que quiere que el hogar funcione sin depender de su memoria.",
    forYou: "¿Para ti si...? Manejas casa, familia y poco tiempo.",
    features: [
      "Tareas del hogar y la familia",
      "Calendario y citas familiares",
      "Menú semanal con lista de mercado",
      "Presupuesto del hogar, pagos fijos y deudas del hogar",
      "Dicta tus gastos por voz y descubre tus gastos hormiga",
      "Movimientos que llegan solos reenviando los correos del banco",
      `Hasta ${fmt(USAGE_LIMITS.mama.movements)} movimientos financieros al mes`,
      "Descarga mental semanal: Abi organiza tu semana",
      "Check-in de bienestar diario",
      "Recordatorios push de citas y tareas",
      "Temporizador Pomodoro para trabajar enfocada",
      "Exporta tus movimientos en CSV",
      "Herramientas: temporizador, calendario, calculadora, Vision Board y Business Plan",
    ],
  },
  emprendedora: {
    id: "emprendedora",
    name: "Emprendedora",
    emoji: "💼",
    tagline: "El más popular",
    badge: "MÁS POPULAR",
    desc: "Para la mamá que tiene un negocio y necesita que las dos vidas quepan en un día.",
    forYou: "¿Para ti si...? Vendes, atiendes clientas y también eres mamá.",
    features: [
      "Todo lo del plan Mamá",
      "Mi Negocio: ingresos, gastos, deudas y presupuesto",
      "Meta de ventas, reporte semanal y análisis Pareto",
      `Hasta ${fmt(USAGE_LIMITS.emprendedora.movements)} movimientos financieros al mes`,
      `Pipeline de hasta ${fmt(USAGE_LIMITS.emprendedora.clients)} clientas con mensajes de seguimiento por IA`,
      "Mi Contenido: planea tus publicaciones",
      "Studio IA: guiones, hooks, ideas, lead magnets y lanzamientos",
      "Teleprompter para grabar tus guiones",
      "ReelCut: corta tus videos automáticamente",
      `${AI_MONTHLY_LIMITS.emprendedora} generaciones con IA al mes`,
      "Proyecciones y rentabilidad real de tu negocio",
    ],
  },
  ceo: {
    id: "ceo",
    name: "CEO",
    emoji: "👑",
    tagline: "Todo incluido, sin límites",
    badge: "MÁS COMPLETO",
    desc: "Para la mamá que quiere saber exactamente hacia dónde va su negocio, sin límites.",
    forYou: "¿Para ti si...? Tu negocio crece y necesitas datos, no suposiciones.",
    features: [
      "Todo lo del plan Mamá",
      "Mi Negocio: ingresos, gastos, deudas y presupuesto",
      "Meta de ventas, reporte semanal y análisis Pareto",
      "Movimientos, clientas y contenido ilimitados",
      "Pipeline de clientas con mensajes de seguimiento por IA",
      "Studio IA: guiones, hooks, ideas, lead magnets y lanzamientos",
      "Teleprompter para grabar tus guiones",
      "ReelCut: corta tus videos automáticamente",
      "Proyecciones y rentabilidad real de tu negocio",
      `${AI_MONTHLY_LIMITS.ceo} generaciones con IA al mes`,
      "Cotizaciones con tu logo en PDF",
      "Soporte en menos de 24 horas",
      "Acceso anticipado a cada nueva función",
    ],
  },
};

export const PLAN_IDS = ["mama", "emprendedora", "ceo"];

// Planes que se venden hoy (2027): Mamá y CEO. Emprendedora queda solo para
// quien ya lo tenía; las nuevas clientas eligen entre estos dos.
export const PUBLIC_PLAN_IDS = ["mama", "ceo"];

/** El siguiente plan a recomendar cuando alguien llega a un límite. */
export function nextPlanFor(plan) {
  if (plan === "ceo" || plan === "premium") return null;
  return "ceo";
}
