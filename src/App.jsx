import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRegisterSW } from 'virtual:pwa-register/react';
import { awsAuth, getAwsAuthToken, isAwsConfigured, confirmAwsResetPassword, onGoogleRedirectCallback } from "./lib/awsClient";
import { getUsageLimits, planMeetsMinimum, isToolLocked, toolMinPlan, planLabel } from "./lib/planGating";
import Logo from "./Logo";
import Studio from "./Studio";
import Landing from "./Landing";
import ThankYou from "./ThankYou";
import { useServerAccess, planFromAccess, msLeft } from "./lib/access";
import { PLAN_BENEFITS, PUBLIC_PLAN_IDS, nextPlanFor } from "./data/planBenefits";
import TrialBanner from "./access/TrialBanner";
import AccessLock from "./access/AccessLock";
import "./access/access.css";
import PlanBuilder from "./PlanBuilder";
import ClaseVSL from "./ClaseVSL";
import Consultoria from "./Consultoria";
import VisionBoard from "./VisionBoard";
import WeeklyDump from "./WeeklyDump";
import SilenceCutter from "./SilenceCutter";
import InvoicingTool from "./tools/invoicing/InvoicingTool";
import PendingMovementsPanel from "./tools/movements-sync/PendingMovementsPanel";
import { useEmailSync } from "./tools/movements-sync/useEmailSync";
import BudgetFundingCard from "./tools/home-finance/BudgetFundingCard";
import AntExpensesCard from "./tools/home-finance/AntExpensesCard";
import MonthMovementsCard from "./tools/home-finance/MonthMovementsCard";
import MonthOutlookStrip from "./tools/home-finance/MonthOutlookStrip";
import DebtsCard from "./tools/home-finance/DebtsCard";
import VoiceMoneyModal from "./tools/home-finance/VoiceMoneyModal";
import { monthOf, prevMonthKey, guessAntKind, guessCatKey, ANT_KIND_KEYS, ANT_KINDS, findSimilarMovement,
  PAY_FREQS, payFreq, paymentOccurrences, isOccurrencePaid, setOccurrencePaid, paymentMonthTotals, essentialRank, paymentStarted } from "./tools/home-finance/financeHelpers";
import "./tools/home-finance/HomeFinance.css";
import Legal from "./Legal";
import "./App.css";

const STORAGE_KEY = "mama-ceo-app-state-v4";

// Sistema de planes — límites de uso y qué plan necesita cada herramienta
// viven en src/lib/planGating.js (fuente única, ver ese archivo).

const PLAN_PRICES = {
  mama:         { cop: "$19.900", usd: "~$5.5",  copYear: "$199.000", usdYear: "$55"  },
  emprendedora: { cop: "$39.900", usd: "~$11",   copYear: "$399.000", usdYear: "$110" },
  ceo:          { cop: "$44.900", usd: "~$13",   copYear: "$399.000", usdYear: "$115" }
};

const POMODORO_MESSAGES = [
  "Respira. Lo que hiciste en este bloque importa.",
  "Tómate el descanso o tu cerebro lo necesita para rendir.",
  "Una pausa consciente es parte del trabajo.",
  "Hidrátate. Mueve el cuerpo. Vuelve con más claridad.",
  "Cada bloque completado es una victoria real."
];

const initialMovements = [
  { id: 1, type: "income", description: "Mentoria grupal", category: "Servicios", classification: "Servicios", amount: 4200, bank: "Bancolombia" },
  { id: 2, type: "income", description: "Plantillas digitales", category: "Productos", classification: "Productos", amount: 2600, bank: "Stripe" },
  { id: 3, type: "income", description: "Asesoria 1:1", category: "Servicios", classification: "Servicios", amount: 4600, bank: "Nequi" },
  { id: 4, type: "expense", description: "Publicidad Instagram", category: "Marketing", classification: "Gasto variable", amount: 1250, bank: "Tarjeta negocio" },
  { id: 5, type: "expense", description: "Herramientas", category: "Operaciones", classification: "Gasto fijo", amount: 1800, bank: "Bancolombia" },
  { id: 6, type: "expense", description: "Diseno de contenido", category: "Servicios", classification: "Gasto variable", amount: 1200, bank: "Nequi" }
];

// ── Duraciones estimadas (minutos) — usadas para calcular carga del día ──
const HOME_CATEGORY_DURATION = {
  "Rutina": 15, "Compras": 45, "Colegio / Ninos": 30, "Salud": 45, "Hogar / Limpieza": 30,
  "Bienestar": 20, "Maternidad": 20, "Tiempo con familia": 60, "Extracurricular hijos": 60,
  "Dentista": 45, "Iglesia": 90, "Pago": 15, "Cumpleaños": 120, "Arreglos del hogar": 90,
  "Desarrollo personal": 30, "Formación personal": 30,
};
const DEFAULT_HOME_DURATION = 25;

// Áreas de tareas del hogar — mismo patrón que BIZ_CAT_CONFIG, para que
// Mi Hogar use el mismo diseño de tarjetas por área + checkbox que Mi Negocio.
// Incluye las categorías que antes vivían solo en el modal "Nueva actividad"
// (Semana), ahora unificadas en un solo formulario de tareas.
const WEEKDAY_NAMES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]; // indexado como Date.getDay()
const HOME_CAT_CONFIG = [
  { key: "Rutina",               emoji: "🧹", color: "#6B46C1", bg: "#F5F0FC" },
  { key: "Tiempo con familia",   emoji: "💛", color: "#B45309", bg: "#FFFBEB" },
  { key: "Compras",              emoji: "🛒", color: "#0EA5E9", bg: "#F0F9FF" },
  { key: "Colegio / Ninos",      emoji: "🎒", color: "#D97706", bg: "#FFFBEB" },
  { key: "Extracurricular hijos",emoji: "⚽", color: "#0D9488", bg: "#F0FDFA" },
  { key: "Salud",                emoji: "💊", color: "#DC2626", bg: "#FEF2F2" },
  { key: "Dentista",             emoji: "🦷", color: "#e87b1e", bg: "#FFF7ED" },
  { key: "Iglesia",              emoji: "🙏", color: "#7C3AED", bg: "#F5F3FF" },
  { key: "Pago",                 emoji: "💳", color: "#2563EB", bg: "#EFF6FF" },
  { key: "Cumpleaños",           emoji: "🎂", color: "#CA8A04", bg: "#FEFCE8" },
  { key: "Hogar / Limpieza",     emoji: "🏠", color: "#059669", bg: "#F0FDF4" },
  { key: "Arreglos del hogar",   emoji: "🔧", color: "#92400E", bg: "#FFF7ED" },
  { key: "Desarrollo personal",  emoji: "🌱", color: "#1D9E75", bg: "#F0FDF7" },
  { key: "Formación personal",   emoji: "📚", color: "#4F46E5", bg: "#EEF2FF" },
  { key: "Bienestar",            emoji: "💆", color: "#EFA576", bg: "#FDF2F5" },
  { key: "Maternidad",           emoji: "👶", color: "#DB2777", bg: "#FDF2F8" },
  { key: "Otro",                 emoji: "📌", color: "#6B7280", bg: "#F5F5F5" },
];
const APPT_TYPE_DURATION = { "Médico": 45, "Cita": 30, "Colegio": 30, "Dentista": 45, "Extracurricular": 60, "Iglesia": 90, "Pago": 15, "Cumpleaños": 120, "Reunión": 60, "Trabajo": 60, "Familia": 60, "Limpieza": 60, "Arreglos": 90, "Compras": 45 };
const DEFAULT_APPT_DURATION = 30;
const APPT_HOME_TYPES = new Set(["Médico","Cita","Colegio","Dentista","Extracurricular","Iglesia","Pago","Cumpleaños","Familia","Limpieza","Arreglos","Compras"]);
// Fuente única de color/emoji por tipo de cita — usada tanto por el selector de
// categoría de Mi Hogar → Semana como por el calendario de Agenda (TYPE_COLORS más abajo),
// para que una cita se vea igual sin importar desde dónde se abra. Antes cada pantalla
// tenía su propia paleta y sus propios tipos, así que una cita "Dentista" creada en Agenda
// se veía gris/genérica ("Otro") al abrirla en Mi Hogar → Semana.
const HOGAR_SCHED_CATS = [
  { key: "Familia",         emoji: "💛", label: "Tiempo con familia",    color: "#DB2777", bg: "rgba(219,39,119,0.07)"  },
  { key: "Extracurricular", emoji: "⚽", label: "Extracurricular hijos", color: "#059669", bg: "rgba(5,150,105,0.07)"   },
  { key: "Médico",          emoji: "🩺", label: "Cita médica / Salud",   color: "#EFA576", bg: "rgba(239,165,118,0.07)" },
  { key: "Cita",            emoji: "📋", label: "Cita",                  color: "#EFA576", bg: "rgba(239,165,118,0.07)" },
  { key: "Dentista",        emoji: "🦷", label: "Dentista",              color: "#e87b1e", bg: "rgba(232,123,30,0.07)" },
  { key: "Colegio",         emoji: "🎒", label: "Colegio",               color: "#6B46C1", bg: "rgba(107,70,193,0.07)" },
  { key: "Iglesia",         emoji: "🙏", label: "Iglesia",               color: "#7C3AED", bg: "rgba(124,58,237,0.07)" },
  { key: "Pago",            emoji: "💳", label: "Pago",                  color: "#2563EB", bg: "rgba(37,99,235,0.07)"  },
  { key: "Cumpleaños",      emoji: "🎂", label: "Cumpleaños",            color: "#D97706", bg: "rgba(217,119,6,0.07)"  },
  { key: "Limpieza",        emoji: "🧹", label: "Limpieza del hogar",    color: "#0D9488", bg: "rgba(13,148,136,0.07)" },
  { key: "Compras",         emoji: "🛒", label: "Compras",               color: "#0EA5E9", bg: "rgba(14,165,233,0.07)" },
  { key: "Arreglos",        emoji: "🔧", label: "Arreglos del hogar",    color: "#92400E", bg: "rgba(146,64,14,0.07)"  },
  { key: "Desarrollo",      emoji: "🌱", label: "Desarrollo personal",   color: "#1D9E75", bg: "rgba(29,158,117,0.07)" },
  { key: "Formacion",       emoji: "📚", label: "Formación personal",    color: "#7C3AED", bg: "rgba(124,58,237,0.07)" },
  { key: "Otro",            emoji: "📌", label: "Otro",                  color: "#6B7280", bg: "rgba(107,114,128,0.06)" },
];
const HOGAR_SCHED_COLORS = Object.fromEntries(HOGAR_SCHED_CATS.map(c => [c.key, c.color]));
const BUDGET_CATS_DEFAULT = [
  { key: "hogar",           emoji: "🏠", label: "Hogar",           color: "#0EA5E9", budget: 0 },
  { key: "mercado",         emoji: "🛒", label: "Mercado",          color: "#2f9f70", budget: 0 },
  { key: "familia",         emoji: "👧", label: "Familia / Hijos",  color: "#EFA576", budget: 0 },
  { key: "transporte",      emoji: "🚗", label: "Transporte",       color: "#D97706", budget: 0 },
  { key: "salud",           emoji: "💊", label: "Salud",            color: "#DC2626", budget: 0 },
  { key: "personal",        emoji: "💅", label: "Personal",         color: "#8B5CF6", budget: 0 },
  { key: "entretenimiento", emoji: "🎉", label: "Entretenimiento",  color: "#F59E0B", budget: 0 },
  { key: "educacion",       emoji: "📚", label: "Educación",        color: "#059669", budget: 0 },
  { key: "ahorro",          emoji: "🐷", label: "Ahorro",           color: "#2563EB", budget: 0 },
];
// Categorías propias de la usuaria (además de las de siempre). Se guardan junto a las demás
// en budgetCats con custom: true y una key "c_…"; se limpian al cargar.
const CUSTOM_CAT_COLORS = ["#E11D48", "#0D9488", "#7C3AED", "#CA8A04", "#4F46E5", "#DB2777", "#0891B2", "#65A30D"];
const MAX_CUSTOM_CATS = 20;
function mergeBudgetCats(saved) {
  if (!Array.isArray(saved)) return BUDGET_CATS_DEFAULT;
  const defs = BUDGET_CATS_DEFAULT.map(def => { const f = saved.find(s => s && s.key === def.key); return f ? { ...def, budget: Number(f.budget) || 0 } : def; });
  const custom = saved
    .filter(s => s && s.custom && typeof s.key === "string" && s.key.startsWith("c_") && !BUDGET_CATS_DEFAULT.some(d => d.key === s.key))
    .slice(0, MAX_CUSTOM_CATS)
    .map(s => ({
      key: s.key.slice(0, 40), emoji: String(s.emoji || "🏷️").slice(0, 4), label: String(s.label || "Categoría").slice(0, 30),
      color: /^#[0-9a-f]{6}$/i.test(s.color || "") ? s.color : "#64748B", budget: Number(s.budget) || 0, custom: true,
    }));
  return [...defs, ...custom];
}
const DEFAULT_BIZ_TASK_DURATION = 30;
const AWAKE_MINUTES_PER_DAY = 16 * 60;
const homeTaskEstDuration = (t) => t.duration || HOME_CATEGORY_DURATION[t.category] || DEFAULT_HOME_DURATION;
const apptEstDuration = (a) => a.duration || APPT_TYPE_DURATION[a.type] || DEFAULT_APPT_DURATION;
const bizTaskEstDuration = (t) => t.duration || DEFAULT_BIZ_TASK_DURATION;
const fmtHrs = (mins) => { const h=Math.floor(mins/60); const m=Math.round(mins%60); if (h<=0) return `${m}m`; return m>0 ? `${h}h ${m}m` : `${h}h`; };

const EXPENSE_CATEGORIES = ["Marketing y publicidad", "Herramientas y software", "Insumos o materiales", "Transporte", "Pago a colaboradores", "Impuestos"];

// Áreas de un negocio que una emprendedora que arranca sola debe atender
const BIZ_CAT_CONFIG = [
  { key: "Ventas y clientes",       emoji: "🤝", color: "#1D9E75", bg: "#F0FDF7" },
  { key: "Marketing y contenido",   emoji: "📣", color: "#0EA5E9", bg: "#F0F9FF" },
  { key: "Contabilidad y finanzas", emoji: "💰", color: "#EFA576", bg: "#FDF2F5" },
  { key: "Operación y servicio",    emoji: "⚙️", color: "#D97706", bg: "#FFFBEB" },
  { key: "Administrativo y legal",  emoji: "📋", color: "#6B46C1", bg: "#F5F0FC" },
  { key: "Otro",                    emoji: "🌱", color: "#6B7280", bg: "#F5F5F5" },
];
const BIZ_TASK_CATEGORIES = BIZ_CAT_CONFIG.map(c => c.key);

const PRIORITY_MIGRATION = { "Urgente": "Importante", "Puede esperar": "Sin afán" };
const migratePriorityList = (list) => (list || []).map(item => item.priority && PRIORITY_MIGRATION[item.priority] ? { ...item, priority: PRIORITY_MIGRATION[item.priority] } : item);

// Copia (una sola vez, nunca destructivo) las tareas de maternalTasks/wellnessTasks
// que aún no existan en homeTasks — así quedan como tareas reales del hogar
// (agendables, con checkbox, visibles por área) en vez de vivir solo en un
// arreglo aparte que únicamente alimentaba el selector del Pomodoro. Se
// identifica por título: si ya se copió antes, no se duplica.
function mergeMaternalWellnessIntoHome(homeList, maternalList, wellnessList) {
  const existingTitles = new Set((homeList || []).map(t => t.title));
  let nextId = Date.now();
  const extras = [];
  [
    ...(maternalList || []).map(t => ({ ...t, category: "Maternidad" })),
    ...(wellnessList || []).map(t => ({ ...t, category: "Bienestar" })),
  ].forEach(t => {
    if (existingTitles.has(t.title)) return;
    existingTitles.add(t.title);
    extras.push({
      id: nextId++, title: t.title, category: t.category, priority: "Normal", delegate: "",
      duration: HOME_CATEGORY_DURATION[t.category] || DEFAULT_HOME_DURATION,
      done: !!t.done, completedAt: t.completedAt || null,
    });
  });
  return extras.length ? [...(homeList || []), ...extras] : (homeList || []);
}

const initialTasks = [
  { id: 1, text: "Cerrar 2 ventas principales", done: true },
  { id: 2, text: "Contactar 5 leads clientes", done: true },
  { id: 3, text: "Publicar 1 pieza de contenido", done: false },
  { id: 4, text: "Revisar y optimizar mis gastos", done: false }
];

const initialClients = [
  { id: 1, name: "Andrea Lopez", service: "Mentoria", status: "Lead caliente", amount: 180, progressLog: [{ id: 1, date: "2026-01-01", text: "Enviar propuesta" }] },
  { id: 2, name: "Carolina Diaz", service: "Curso", status: "Lead tibio", amount: 97, progressLog: [{ id: 2, date: "2026-01-01", text: "Escribir por WhatsApp" }] },
  { id: 3, name: "Laura Ruiz", service: "Asesoria 1:1", status: "Venta ganada", amount: 240, progressLog: [{ id: 3, date: "2026-01-01", text: "Onboarding" }] }
];

const initialContent = [
  { id: 1, title: "Reel: enfoque semanal", hook: "Deja de hacer mil cosas", format: "Reel", network: "Instagram", week: "Semana 1", status: "Publicado" },
  { id: 2, title: "Post: como ordenar tus ventas", hook: "Tu negocio necesita claridad", format: "Post", network: "Instagram", week: "Semana 2", status: "Programado" },
  { id: 3, title: "Email: oferta de mentoria", hook: "Hoy puedes vender con calma", format: "Email", network: "Website", week: "Semana 3", status: "Por hacer" }
];

const initialGoals = [
  { id: 1, title: "Meta mensual", amount: 15000, period: "Mensual", status: "Activa" },
  { id: 2, title: "Meta semanal", amount: 3750, period: "Semanal", status: "Activa" },
  { id: 3, title: "Ahorro e inversion", amount: 3000, period: "Mensual", status: "Activa" }
];

const initialHomeTasks = [
  { id: 1, title: "Organizar compras de la semana", category: "Compras", done: false },
  { id: 2, title: "Revisar agenda familiar", category: "Calendario", done: true },
  { id: 3, title: "Preparar loncheras y rutina AM", category: "Rutina", done: false }
];

const initialSystemTasks = [
  { id: 1, title: "Prospectar clientes nuevos", category: "negocio", mode: "manual", canDelegate: true },
  { id: 2, title: "Vender y hacer seguimiento", category: "negocio", mode: "manual", canDelegate: true },
  { id: 3, title: "Crear y publicar contenido", category: "negocio", mode: "manual", canDelegate: true },
  { id: 4, title: "Cobrar y facturar", category: "negocio", mode: "manual", canDelegate: true },
  { id: 5, title: "Diseñar piezas gráficas", category: "negocio", mode: "manual", canDelegate: true },
  { id: 6, title: "Responder mensajes y comentarios", category: "negocio", mode: "manual", canDelegate: true },
  { id: 7, title: "Mercado y compras del hogar", category: "hogar", mode: "manual", canDelegate: true },
  { id: 8, title: "Limpieza y orden del hogar", category: "hogar", mode: "manual", canDelegate: true },
  { id: 9, title: "Rutina de mañana con los niños", category: "maternidad", mode: "manual", canDelegate: false },
  { id: 10, title: "Tiempo de conexión y juego", category: "maternidad", mode: "manual", canDelegate: false }
];

const systemSuggestions = {
  "Prospectar clientes nuevos": { auto: "Crea un embudo con ManyChat o una landing page que capture leads sola.", delegate: "Contrata una asistente virtual para hacer outreach en DMs." },
  "Vender y hacer seguimiento": { auto: "Usa un CRM simple como HubSpot gratuito para automatizar recordatorios.", delegate: "Una asistente de ventas puede hacer el seguimiento inicial." },
  "Crear y publicar contenido": { auto: "Programa con Meta Business Suite o Buffer. Graba en lote una vez a la semana.", delegate: "Una editora de contenido puede tomar el material en bruto y publicarlo." },
  "Cobrar y facturar": { auto: "Usa Stripe, PayU o Wompi o el cobro llega solo sin que escribas a nadie.", delegate: "Una asistente administrativa puede gestionar facturas y cobros." },
  "Diseñar piezas gráficas": { auto: "Crea plantillas en Canva que solo cambias de texto cada semana.", delegate: "Una diseñadora freelance puede hacer el paquete mensual por horas." },
  "Responder mensajes y comentarios": { auto: "Configura respuestas rápidas en WhatsApp Business e Instagram.", delegate: "Una community manager puede manejar la bandeja de entrada." },
  "Mercado y compras del hogar": { auto: "Crea una lista fija en Rappi o el supermercado online de tu ciudad.", delegate: "Puedes delegar las compras a un familiar o servicio de domicilios." },
  "Limpieza y orden del hogar": { auto: "Establece una rutina de 15 min diarios para mantener el orden.", delegate: "Un servicio de limpieza semanal libera horas valiosas." },
  "Rutina de mañana con los niños": { protect: "Este tiempo no se delega o se simplifica. Crea una rutina visual que los niños puedan seguir solos con tu guía." },
  "Tiempo de conexión y juego": { protect: "Este es tu tiempo de presencia real. Bloquéalo en tu agenda como una cita inamovible." }
};

const initialHomeMaternalTasks = [
  { id: 1, title: "Rutina de mañana con los niños", category: "Maternidad", done: false },
  { id: 2, title: "Tiempo de juego y conexión", category: "Maternidad", done: false },
  { id: 3, title: "Tareas del colegio", category: "Maternidad", done: false }
];

const initialHomeWellnessTasks = [
  { id: 1, title: "Ejercicio o caminata", category: "Bienestar", done: false },
  { id: 2, title: "Tiempo para mí", category: "Bienestar", done: false }
];

const initialIncomeSources = [
  { id: 1, name: "Servicios 1:1", monthlyGoal: 3000, color: "purple", platform: "Transferencia bancaria" },
  { id: 2, name: "Cursos / Productos digitales", monthlyGoal: 2000, color: "pink", platform: "Hotmart" },
  { id: 3, name: "Membresías / Recurrente", monthlyGoal: 1500, color: "green", platform: "Mercado Pago" }
];

const initialBusinessSettings = {
  dailyGoal: 750,
  weeklyGoal: 3750,
  monthlyGoal: 15000,
  reinvestmentPercent: 10
};

const initialBanks = ["Bancolombia", "Daviplata", "Stripe", "Tarjeta negocio"];

const PLATFORM_FEES = {
  "Mercado Pago":           { pct: 3.49, fixed: 900,  currency: "COP", label: "3.49% + $900 COP" },
  "PayU":                   { pct: 3.49, fixed: 900,  currency: "COP", label: "3.49% + $900 COP" },
  "Bold":                   { pct: 2.99, fixed: 0,    currency: "",    label: "2.99%" },
  "PayPal":                 { pct: 3.49, fixed: 0.30, currency: "USD", label: "3.49% + $0.30 USD" },
  "Hotmart":                { pct: 9.9,  fixed: 0,    currency: "",    label: "9.9%" },
  "Wise":                   { pct: 0.41, fixed: 0,    currency: "",    label: "0.41%" },
  "Payoneer":               { pct: 3.0,  fixed: 0,    currency: "",    label: "3%" },
  "Transferencia bancaria": { pct: 0,    fixed: 0,    currency: "",    label: "Sin fee" },
  "Efectivo":               { pct: 0,    fixed: 0,    currency: "",    label: "Sin fee" }
};

function calcFee(amount, platform) {
  const p = PLATFORM_FEES[platform];
  if (!p || p.pct === 0) return 0;
  return Math.round((amount * p.pct) / 100);
}

const initialAnnualBudget = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
].map((month) => ({
  month,
  income: 0,
  fixedExpenses: 0,
  variableExpenses: 0,
  platformFees: 0
}));

const initialHomeBudget = [
  { id: 1, type: "Ingreso", description: "Aporte hogar", amount: 2000 },
  { id: 2, type: "Gasto variable", description: "Mercado", amount: 450 },
  { id: 3, type: "Deuda", description: "Tarjeta familiar", amount: 180 }
];

const affirmations = [
  "Una casa bien dirigida se construye con decisiones pequeñas y constantes, no con un solo gran esfuerzo.",
  "La mujer que sabe lo que vale no necesita demostrarle nada a nadie.",
  "Administrar bien lo poco es la práctica más poderosa antes de administrar lo mucho.",
  "Más vale responder con calma que ganar un argumento y perder una relación.",
  "Los planes del diligente generan resultados; la prisa sin dirección solo produce caos.",
  "Tu reputación se construye despacio y se destruye rápido — cuídala más que cualquier venta.",
  "La mujer que organiza su hogar con intención vive más libre que la que lo deja al azar.",
  "No confundas movimiento con avance. Lo que importa es si cada acción te acerca a tu meta.",
  "La generosidad verdadera no empobrece — abre puertas que el dinero solo no puede comprar.",
  "Quien cuida sus palabras cuida sus relaciones; quien cuida sus relaciones cuida su negocio.",
  "La constancia hace lo que el talento no puede sostener solo.",
  "Conocer tus números no es para contadores — es la diferencia entre dirigir y sobrevivir.",
  "La prisa es enemiga del criterio. Las mejores decisiones se toman con la cabeza fría.",
  "Una mujer que sabe escuchar tiene acceso a información que vale más que cualquier consejo pagado.",
  "El orden exterior refleja y refuerza el orden interior.",
  "Aprende de quien tiene lo que quieres lograr, no de quien opina desde afuera.",
  "Tu energía también es un recurso. Adminístrala como adminas tu tiempo y tu dinero.",
  "El éxito sostenible no se improvisa — se construye sobre hábitos que nadie ve.",
  "La humildad no es debilidad — es la base que sostiene a las personas que duran.",
  "Un negocio sin propósito claro es como una casa sin dirección: mucho movimiento, poco avance.",
  "Quien habla más de lo que actúa rara vez llega donde quiere. Las acciones construyen.",
  "El que cuida bien lo que tiene, siempre termina recibiendo más.",
  "No todo problema necesita solución urgente — algunos solo necesitan paciencia y perspectiva.",
  "La mujer que invierte en aprender nunca deja de crecer, sin importar el mercado.",
  "Más vale tener poco con paz en casa que abundar entre conflictos y tensión.",
  "Los grandes negocios se construyen sobre relaciones de confianza, no solo sobre transacciones.",
  "Cada día que organizas con intención es un día que no desperdiciaste.",
  "Corregir a tiempo cuesta menos que dejar que los problemas pequeños se conviertan en grandes.",
  "La mujer que cuida su bienestar cuida mejor a los que la rodean. No es egoísmo — es estrategia.",
  "Celebrar el progreso, aunque sea pequeño, es el combustible que mantiene el rumbo.",
  "La mejor inversión que puedes hacer hoy es la decisión que simplifica mañana."
];

const promesas = [
  "Cuando tus acciones tienen un propósito claro, los planes se convierten en realidad.",
  "La fortaleza y la dignidad son el mejor atuendo que una mujer puede ponerse cada mañana.",
  "No temas a lo que no puedes controlar. Concéntrate en lo que sí está en tus manos.",
  "Hay riqueza que se acumula demasiado rápido y se va igual — lo construido con cuidado dura.",
  "La mujer que trabaja con excelencia no necesita buscar reconocimiento — el reconocimiento la encuentra a ella.",
  "Cada mañana es una hoja en blanco. Lo que escribas hoy, lo leerás mañana.",
  "El corazón de quien planifica con cuidado raramente se ve sorprendido por el caos.",
  "La paz en el hogar no es ausencia de problemas — es la habilidad de navegarlos sin perder la dirección.",
  "Quien invierte en las personas correctas a su alrededor, multiplica lo que sola no podría.",
  "Las palabras bien elegidas construyen puentes; las palabras impulsivas los destruyen.",
  "No confíes solo en tu intuición cuando los números te dicen otra cosa — los dos tienen algo que enseñarte.",
  "El camino de quien aprende continuamente siempre se ilumina más adelante.",
  "Más vale vivir con integridad en una casa pequeña que con deshonestidad en un palacio.",
  "Quien cuida su reputación cuida su mayor activo — sin ella, ningún negocio prospera a largo plazo.",
  "La mujer que enseña bien a sus hijos e hijas está construyendo el futuro desde adentro.",
  "La diligencia abre puertas que el talento solo no puede tocar.",
  "No hay atajos para quien quiere resultados que duren. La paciencia es parte del proceso.",
  "Quien da sin esperar siempre recibe de maneras que no anticipaba.",
  "La grandeza de un hogar no se mide en metros — se mide en la calidad de sus conversaciones.",
  "El liderazgo empieza por casa: quien no puede organizarse a sí misma, difícilmente organiza a otros.",
  "Un negocio que no cuida a sus clientes es un negocio que trabaja contra sí mismo.",
  "La mujer que controla su carácter controla su destino — la que no, lo deja en manos del impulso.",
  "Hay tiempo para todo cuando sabes decir que no a lo que no te corresponde.",
  "La riqueza que se comparte con sabiduría regresa multiplicada de formas que el egoísmo no puede imaginar.",
  "Quien se rodea de personas que la hacen crecer, crece aunque no lo intente.",
  "Lo que haces cuando nadie mira define el tipo de persona que eres cuando todos miran.",
  "La comunicación honesta resuelve en minutos lo que el silencio puede destruir en años.",
  "Una meta sin fecha es solo un sueño. Dale nombre, número y plazo.",
  "La mujer que descansa bien trabaja mejor. El descanso no es pereza — es inversión.",
  "Toda abundancia que vale tiene raíces. Cuida las raíces antes que los frutos."
];

// Studio y Facturas viven ahora como botones dentro de "Mini Apps" en el
// sidebar (no como pestañas del menú principal) — siguen usando activeView
// para navegar, solo cambió dónde aparece el botón. Ver sidebar-tools.
const ALL_MENU_ITEMS = [
  { id: "dashboard",  label: "Inicio",          icon: "🏠" },
  { id: "home",       label: "Mi Hogar",         icon: "🌸" },
  { id: "business",   label: "Mi Negocio",       icon: "💼" },
  { id: "clients",    label: "Mis Clientes",     icon: "👩‍💼" },
];
const MENU_MAMA        = ["dashboard", "home"];
const MENU_EMPRENDEDORA = ["dashboard", "business", "clients"];

const diasSemana = ["Dom","Lun","Mar","Mié","Jue","Vie","Sáb"];
function getWeekDays() {
  const today = new Date();
  const monday = new Date(today);
  monday.setDate(today.getDate() - (today.getDay() === 0 ? 6 : today.getDay() - 1));
  return Array.from({ length: 5 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return `${diasSemana[d.getDay()]} ${d.getDate()}`;
  });
}
const weekDays = getWeekDays();

function getMonFriDates() {
  const today = new Date();
  const day = today.getDay();
  const monday = new Date(today);
  monday.setDate(today.getDate() - (day === 0 ? 6 : day - 1));
  return Array.from({ length: 5 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return toInputDate(d);
  });
}

function apptMatchesDate(appt, dateStr) {
  if (appt.date === dateStr) return true;
  if (!appt.recurrence || appt.recurrence === "none") return false;
  const ad = new Date(appt.date + "T12:00:00");
  const td = new Date(dateStr + "T12:00:00");
  if (td < ad) return false; // una cita recurrente no existe antes de su fecha de creación
  if (appt.recurrence === "weekly")  return ad.getDay() === td.getDay();
  if (appt.recurrence === "monthly") return ad.getDate() === td.getDate();
  if (appt.recurrence === "yearly")  return ad.getMonth() === td.getMonth() && ad.getDate() === td.getDate();
  return false;
}

const currencyLocales = { USD: "en-US", COP: "es-CO", MXN: "es-MX", EUR: "de-DE" };
const monthShortNames = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

function toInputDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getTodayInputValue() {
  return toInputDate(new Date());
}

function parseDateValue(value) {
  if (!value) return null;
  if (typeof value === "number") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day);
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function inputDateFromValue(value) {
  const date = parseDateValue(value);
  return date ? toInputDate(date) : getTodayInputValue();
}

function timestampFromInputDate(value) {
  const date = parseDateValue(value);
  if (!date) return Date.now();
  date.setHours(12, 0, 0, 0);
  return date.getTime();
}

function formatShortDate(value) {
  const date = parseDateValue(value);
  if (!date) return "Sin fecha";
  return `${date.getDate()} ${monthShortNames[date.getMonth()]}`;
}

function getCurrentWeekRange(baseDate = new Date()) {
  const start = new Date(baseDate);
  start.setHours(0, 0, 0, 0);
  const day = start.getDay();
  start.setDate(start.getDate() - (day === 0 ? 6 : day - 1));
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  end.setHours(23, 59, 59, 999);
  return { start, end, startTime: start.getTime(), endTime: end.getTime() };
}

function isDateThisWeek(value, range = getCurrentWeekRange()) {
  const date = parseDateValue(value);
  if (!date) return false;
  const time = date.getTime();
  return time >= range.startTime && time <= range.endTime;
}

function getMonthWeekInfo(baseDate = new Date()) {
  const day = baseDate.getDate();
  const total = 4;
  const current = Math.min(total, Math.max(1, Math.ceil(day / 7)));
  return {
    current,
    total,
    month: monthShortNames[baseDate.getMonth()],
    progress: Math.min(100, Math.round((current / total) * 100))
  };
}

function loadState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        window.localStorage.setItem(`${STORAGE_KEY}-corrupt-backup-${Date.now()}`, raw);
      } catch {}
    }
    console.error("No se pudo leer el estado guardado (se respaldó el valor crudo):", err);
    return null;
  }
}

const initialProfileForm = {
  name: "",
  photo: "",
  businessName: "",
  businessType: "Servicios 1:1",
  businessTypeOther: "",
  stage: "Creciendo",
  monthlyGoalSetup: "",
  mainChallenge: "Conseguir clientes"
};

const initialBrandProfile = {
  queOfreces: "",
  clienteIdeal: "",
  transformacion: "",
  tono: "Cercano",
  redPrincipal: "Instagram",
  hashtags: ""
};

const initialPurposeState = {
  mood: "inspirada",
  energy: "medio",
  mentalLoad: "",
  microVictory: "",
  victoryDone: false,
  water: false,
  walk: false,
  silence: false,
  devotional: false,
  familyDays: { L: false, M: false, X: false, J: false, V: false, S: false, D: false },
  connectionMoments: 0,
  hoursWorked: 0,
  recurringIncomePercent: 0,
  systemsPercent: 0,
  clientsImpacted: 0,
  weekTestimony: "",
  passionLevel: 3,
  visionClarity: "",
  sueno: "",
  tiempoParaMi: 0,
  presenceMoments: [],
};

function cloneList(items) {
  return items.map((item) => ({ ...item }));
}

function createInitialPurpose(overrides = {}) {
  return {
    ...initialPurposeState,
    ...overrides,
    familyDays: {
      ...initialPurposeState.familyDays,
      ...(overrides.familyDays || {})
    }
  };
}

function normalizeAnnualBudget(rows = initialAnnualBudget) {
  return rows.map((row) => {
    const income = Number(row.income || 0);
    return {
      month: row.month,
      income,
      fixedExpenses: row.fixedExpenses ?? Math.round(income * 0.45),
      variableExpenses: row.variableExpenses ?? Math.round(income * 0.35),
      platformFees: row.platformFees ?? 0
    };
  });
}

function normalizeMovements(items = []) {
  return items.map((item) => {
    const fallback = item.createdAt || item.id;
    const date = item.date || (fallback && fallback > 1000000000000 ? inputDateFromValue(fallback) : getTodayInputValue());
    return {
      ...item,
      date,
      createdAt: item.createdAt || timestampFromInputDate(date)
    };
  });
}

function normalizeClients(items = []) {
  return items.map((item) => {
    const lastContactDate = item.lastContactDate || inputDateFromValue(item.lastContact || item.updatedAt || item.createdAt || Date.now());
    const lastContact = item.lastContact || timestampFromInputDate(lastContactDate);
    return {
      ...item,
      lastContact,
      lastContactDate,
      createdAt: item.createdAt || lastContact,
      updatedAt: item.updatedAt || lastContact
    };
  });
}

function normalizeHomeBudget(items = []) {
  return items.map((item) => {
    const dueDate = item.dueDate || inputDateFromValue(item.createdAt || Date.now());
    return {
      ...item,
      dueDate,
      createdAt: item.createdAt || timestampFromInputDate(dueDate)
    };
  });
}

function createBlankUserState(currency = "USD") {
  return {
    activeView: "dashboard",
    currency,
    movements: [],
    tasks: [],
    clients: [],
    contentItems: [],
    goals: [],
    homeTasks: [],
    taskTimeLogs: [],
    systemTasks: cloneList(initialSystemTasks),
    maternalTasks: cloneList(initialHomeMaternalTasks),
    wellnessTasks: cloneList(initialHomeWellnessTasks),
    incomeSources: cloneList(initialIncomeSources),
    salesGoal: 0,
    contactLog: {},
    weekBlocks: {},
    businessSettings: { ...initialBusinessSettings },
    banks: [...initialBanks],
    annualBudget: normalizeAnnualBudget(initialAnnualBudget),
    homeBudget: [],
    purpose: createInitialPurpose(),
    profileSetup: null,
    groceryList: [],
    userPlan: "free",
    premiumExpiresAt: null,
    userMode: null,
    usage: { views: {}, subtabs: {} }
  };
}

const API_URL      = "https://p5ftnawyxe.execute-api.us-east-1.amazonaws.com/default/mamaceo-user-data";
const GEMINI_URL   = "https://p5ftnawyxe.execute-api.us-east-1.amazonaws.com/default/mamaceo-gemini";
const PAYMENTS_URL = "https://p5ftnawyxe.execute-api.us-east-1.amazonaws.com/default/mamaceo-payments";

function guardarUtms(userId) {
  const keys = ["utm_source", "utm_medium", "utm_campaign", "utm_content"];
  const utms = {};
  keys.forEach((k) => { const v = sessionStorage.getItem(k); if (v) utms[k] = v; });
  if (!Object.keys(utms).length) return;
  fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "save-utms", userId, ...utms }),
  }).catch(() => {});
}

const VAPID_PUBLIC_KEY = "BButmcQn0JWIwrEtAkhvSuSBkcxRZSH-i7VcSn4-z1AI_pVA6OLyN8QJ3iFwDs0JyZOFKPxAo47o8CT5_wN4MuA";
function urlBase64ToUint8Array(b64) {
  const pad = "=".repeat((4 - b64.length % 4) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}

// ── Detección de plataforma para notificaciones push ──────────────────────
// En iPhone, Apple solo permite Web Push si la app está instalada
// ("Agregar a inicio") y abierta desde ese ícono — nunca en Safari normal.
const isIOSDevice = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandaloneApp = () =>
  (window.matchMedia?.("(display-mode: standalone)")?.matches) || window.navigator.standalone === true;
function pushDeviceState() {
  if (isIOSDevice() && !isStandaloneApp()) return "ios-install";
  if (!("serviceWorker" in navigator) || !("Notification" in window) || !("PushManager" in window)) return "unsupported";
  return Notification.permission; // "default" | "granted" | "denied"
}

const HOTMART_LINKS = {
  mama:         "https://pay.hotmart.com/O106234254M?off=x324h3to",
  emprendedora: "https://pay.hotmart.com/O106234254M?off=p2i17fh0",
  ceo:          "https://pay.hotmart.com/O106234254M?off=f4oowsve",
};
const HOTMART_LINKS_YEAR = {
  mama:         "https://pay.hotmart.com/O106234254M?off=56ccbjyb",
  emprendedora: "https://pay.hotmart.com/O106234254M?off=03099551",
  ceo:          "https://pay.hotmart.com/O106234254M?off=sd3qm0jg",
};
// Grupo de soporte por WhatsApp — se invita desde el banner de prueba
// gratis. Vacío a propósito hasta tener el link real (nunca inventar una
// URL); el botón solo se muestra si esto tiene un valor.
const WHATSAPP_SUPPORT_URL = "";

async function getRemoteAuthHeaders(includeJson = false) {
  const token = await getAwsAuthToken();
  if (!token) {
    throw new Error("No hay token seguro de AWS. Inicia sesión nuevamente.");
  }
  return {
    ...(includeJson ? { "Content-Type": "application/json" } : {}),
    Authorization: `Bearer ${token}`
  };
}

async function loadRemoteState() {
  const headers = await getRemoteAuthHeaders();
  const res = await fetch(API_URL, { mode: "cors", headers });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`AWS respondió ${res.status}`);
  const json = await res.json();
  return json.data ?? null;
}

async function saveRemoteState(data) {
  const headers = await getRemoteAuthHeaders(true);
  const res = await fetch(API_URL, {
    mode: "cors",
    method: "POST",
    headers,
    body: JSON.stringify({ data })
  });
  if (!res.ok) {
    let body = null;
    try { body = await res.json(); } catch {}
    const err = new Error(body?.message || `AWS respondió ${res.status}`);
    err.code = body?.error;
    throw err;
  }
}

async function deleteRemoteState() {
  const headers = await getRemoteAuthHeaders();
  const res = await fetch(API_URL, {
    mode: "cors",
    method: "DELETE",
    headers
  });
  if (!res.ok) throw new Error(`AWS respondió ${res.status}`);
}

export default function App() {
  // Revisa cada 30 min si hay una versión nueva desplegada — necesario porque
  // el navegador solo chequea el service worker al cargar la página, y una
  // app instalada (PWA) puede quedar abierta días sin recargarse nunca.
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      setInterval(() => { registration.update(); }, 30 * 60 * 1000);
    },
  });
  const [installPrompt, setInstallPrompt] = useState(null);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [installBannerDismissed, setInstallBannerDismissed] = useState(() => !!localStorage.getItem("installDismissed"));
  const [localWarnDismissed, setLocalWarnDismissed] = useState(() => !!localStorage.getItem("localWarnDismissed"));
  const [upgradeModal, setUpgradeModal] = useState(null);
  const [pricingCycle, setPricingCycle] = useState("monthly");
  const [trm, setTrm] = useState(null);
  // TRM oficial del día (datos.gov.co — Superfinanciera) para el precio en USD
  // real en la pantalla de planes. Si falla, se usan los valores de respaldo
  // fijos en PLAN_PRICES — nunca se rompe el precio por un fetch fallido.
  useEffect(() => {
    fetch("https://www.datos.gov.co/resource/32sa-8pi3.json?$order=vigenciadesde%20DESC&$limit=1")
      .then((r) => r.json())
      .then((data) => {
        const v = Number(data?.[0]?.valor);
        if (Number.isFinite(v) && v > 0) setTrm(v);
      })
      .catch(() => {});
  }, []);
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) && !/chrome|crios|fxios/i.test(navigator.userAgent);

  useEffect(() => {
    const handler = e => { e.preventDefault(); setInstallPrompt(e); };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstallAndroid = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === "accepted") { setInstallPrompt(null); setInstallBannerDismissed(true); }
  };
  const dismissInstall = () => { localStorage.setItem("installDismissed", "1"); setInstallBannerDismissed(true); };

  const stored = loadState();
  const [activeView, setActiveView] = useState(stored?.activeView || "dashboard");
  const [usage, setUsage] = useState(stored?.usage || { views: {}, subtabs: {} });
  const [currency, setCurrency] = useState(stored?.currency || "USD");
  const isNewUser = !stored;
  const [movements, setMovements] = useState(isNewUser ? [] : normalizeMovements(stored?.movements || initialMovements));
  const [tasks, setTasks] = useState(isNewUser ? [] : migratePriorityList(stored?.tasks || initialTasks));
  const [clients, setClients] = useState(isNewUser ? [] : normalizeClients(stored?.clients || initialClients));
  const [contentItems, setContentItems] = useState(isNewUser ? [] : (stored?.contentItems || initialContent));
  const [goals, setGoals] = useState(isNewUser ? [] : (stored?.goals || initialGoals));
  const [homeTasks, setHomeTasks] = useState(isNewUser ? [] : migratePriorityList(stored?.homeTasks || initialHomeTasks));
  // Registro de tiempo real por tarea, generado al terminar un bloque de
  // enfoque del Pomodoro vinculado a una tarea. {id, taskId, taskType, title, date, durationMin, completedAt}
  const [taskTimeLogs, setTaskTimeLogs] = useState(isNewUser ? [] : (stored?.taskTimeLogs || []));
  const [systemTasks, setSystemTasks] = useState(stored?.systemTasks || initialSystemTasks);
  const [systemSlide, setSystemSlide] = useState(0);
  const [newSystemTask, setNewSystemTask] = useState("");
  const [incomeSources, setIncomeSources] = useState(stored?.incomeSources || initialIncomeSources);
  const [incomeSourceForm, setIncomeSourceForm] = useState({ name: "", monthlyGoal: "" });
  const [editingSourceId, setEditingSourceId] = useState(null);
  const [showAddSource, setShowAddSource] = useState(false);
  const [bizHistoryLimit, setBizHistoryLimit] = useState(8);
  const [maternalTasks, setMaternalTasks] = useState(stored?.maternalTasks || initialHomeMaternalTasks);
  const [wellnessTasks, setWellnessTasks] = useState(stored?.wellnessTasks || initialHomeWellnessTasks);
  const [maternalForm, setMaternalForm] = useState("");
  const [wellnessForm, setWellnessForm] = useState("");
  const [banks, setBanks] = useState(stored?.banks || initialBanks);
  const [newBank, setNewBank] = useState("");
  const [bankAddMode, setBankAddMode] = useState(false);
  const [annualBudget, setAnnualBudget] = useState(normalizeAnnualBudget(stored?.annualBudget || initialAnnualBudget));
  const [homeBudget, setHomeBudget] = useState(isNewUser ? [] : normalizeHomeBudget(stored?.homeBudget || initialHomeBudget));
  const [homeBudgetForm, setHomeBudgetForm] = useState({ type: "Gasto variable", description: "", amount: "", dueDate: getTodayInputValue(), linkedDebtId: "", catKey: "hogar" });
  const [homeIncomeGoal, setHomeIncomeGoal] = useState(stored?.homeIncomeGoal || 0);
  // Ingresos que sé que me van a entrar (sueldo, un cliente, otro trabajo): solo un plan.
  const [homeExpectedIncomes, setHomeExpectedIncomes] = useState(Array.isArray(stored?.homeExpectedIncomes) ? stored.homeExpectedIncomes : []);
  const [editingHomeGoal, setEditingHomeGoal] = useState(false);
  const [homeGoalInput, setHomeGoalInput] = useState("");
  const [purpose, setPurpose] = useState(createInitialPurpose(stored?.purpose || {}));
  const [profileSetup, setProfileSetup] = useState(stored?.profileSetup || null);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileForm, setProfileForm] = useState({ ...initialProfileForm });
  const [profilePhotoError, setProfilePhotoError] = useState("");
  const [brandProfile, setBrandProfile] = useState(stored?.brandProfile || { ...initialBrandProfile });
  const [editingBrand, setEditingBrand] = useState(false);
  const [brandForm, setBrandForm] = useState(stored?.brandProfile || { ...initialBrandProfile });
  const [user, setUser] = useState(null);
  const [preAuthView, setPreAuthView] = useState("landing");
  const [authMode, setAuthMode] = useState("login");
  const [authEmail, setAuthEmail] = useState("");
  const [authName, setAuthName] = useState("");
  const [authWhatsapp, setAuthWhatsapp] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authPasswordConfirm, setAuthPasswordConfirm] = useState("");
  const [authNewPassword, setAuthNewPassword] = useState("");
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [showAuthPasswordConfirm, setShowAuthPasswordConfirm] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushLoading, setPushLoading] = useState(false);
  const [pushNotice, setPushNotice] = useState(null);
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [resetPassword, setResetPassword] = useState(false);
  const [confirmMode, setConfirmMode] = useState(false);
  const [confirmCode, setConfirmCode] = useState("");
  const [confirmModal, setConfirmModal] = useState(null);
  const [resetEmail, setResetEmail] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [resetNewPassword, setResetNewPassword] = useState("");
  const [resetStep, setResetStep] = useState(1);
  const [ready, setReady] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState("");
  const [isRestoringRemote, setIsRestoringRemote] = useState(false);
  const [cloudReadyUserId, setCloudReadyUserId] = useState(null);
  // Se marca cuando ya se cargó el plan real de la usuaria (datos remotos +
  // activación pendiente de Hotmart). Hasta entonces no se muestra el bloqueo
  // de "elige tu plan", para no tapárselo por error a quien ya pagó.
  const [remoteStorageEnabled, setRemoteStorageEnabled] = useState(true);
  const awsActive = isAwsConfigured;
  const [businessSettings, setBusinessSettings] = useState({
    ...initialBusinessSettings,
    ...(stored?.businessSettings || {})
  });

  const [form, setForm] = useState({ type: "income", classification: "Servicios", description: "", category: "", categoryOther: "", amount: "", bank: banks[0] || "", date: getTodayInputValue(), linkedBizDebtId: "" });
  const [showMovementModal, setShowMovementModal] = useState(false);
  const [formErrors, setFormErrors] = useState({});
  const [clientForm, setClientForm] = useState({ name: "", service: "", status: "Lead tibio", amount: "", firstNote: "", source: "", customSource: "", phone: "", lastContactDate: getTodayInputValue(), paymentType: "unico", paymentDay: "" });
  const [clientFormErrors, setClientFormErrors] = useState({});
  const [contentFilter, setContentFilter] = useState("");
  const [salesGoal, setSalesGoal] = useState(stored?.salesGoal || 0);
  const [contactLog, setContactLog] = useState(stored?.contactLog || {});
  const [clientSearch, setClientSearch] = useState("");
  const [showClientDetails, setShowClientDetails] = useState(false);
  const [clientsTab, setClientsTab] = useState(0);
  const [showClientFormModal, setShowClientFormModal] = useState(false);
  const [editingClientId, setEditingClientId] = useState(null);
  const [newProgressNote, setNewProgressNote] = useState("");
  const [weekBlocks, setWeekBlocks] = useState(stored?.weekBlocks || {});
  const [contentForm, setContentForm] = useState({ title: "", hook: "", format: "Reel", network: "Instagram", customNetwork: "", week: "Semana 1", status: "Idea", goal: "Vender", publishDate: "", responsable: "" });
  const [showContentForm, setShowContentForm] = useState(false);
  const [editingContentId, setEditingContentId] = useState(null);
  const [contentDragOverCol, setContentDragOverCol] = useState(null);
  const [goalForm, setGoalForm] = useState({ title: "", amount: "", period: "Mensual", status: "Activa" });
  const [homeForm, setHomeForm] = useState({ title: "", category: "Rutina", priority: "Normal", delegate: "", dueDate: "", recurrence: "none", duration: "" });
  const [editingHomeTaskId, setEditingHomeTaskId] = useState(null);
  const [taskForm, setTaskForm] = useState({ text: "", category: "Ventas y clientes", priority: "Normal", dueDate: "", recurrence: "none", duration: "" });
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [showBizTaskModal, setShowBizTaskModal] = useState(false);
  const [homeFocusOverride, setHomeFocusOverride] = useState(stored?.homeFocusOverride || null);
  const [groceryList, setGroceryList] = useState(stored?.groceryList || []);
  const [appointments, setAppointments] = useState(stored?.appointments || []);
  const [showWeeklyDump, setShowWeeklyDump] = useState(false);
  const [weekMenu, setWeekMenu] = useState(() => {
    const wm = stored?.weekMenu;
    const mg = v => !v ? {desayuno:"",almuerzo:"",cena:"",snack:""} : typeof v==="string" ? {desayuno:"",almuerzo:v,cena:"",snack:""} : {desayuno:"",almuerzo:"",cena:"",snack:"",...v};
    return {L:mg(wm?.L),M:mg(wm?.M),X:mg(wm?.X),J:mg(wm?.J),V:mg(wm?.V),S:mg(wm?.S),D:mg(wm?.D)};
  });
  const [homeRoutines, setHomeRoutines] = useState(stored?.homeRoutines || { L:"",M:"",X:"",J:"",V:"",S:"",D:"" });
  const [kidsSchedule, setKidsSchedule] = useState(() => {
    const raw = stored?.kidsSchedule || {};
    const out = {};
    ["L","M","X","J","V","S","D"].forEach(d => {
      const v = raw[d];
      out[d] = (v && typeof v === "object" && "act" in v) ? v : { act: (typeof v === "string" ? v : ""), time: "" };
    });
    return out;
  });
  const [quickNotes, setQuickNotes] = useState(stored?.quickNotes || []);
  const [quickNoteInput, setQuickNoteInput] = useState("");
  const [groceryForm, setGroceryForm] = useState("");
  const [reportWeekOffset, setReportWeekOffset] = useState(0);
  const [businessTab, setBusinessTab] = useState(0);
  const [userPlan, setUserPlan] = useState(stored?.userPlan || "free");
  const [premiumExpiresAt, setPremiumExpiresAt] = useState(stored?.premiumExpiresAt || null);
  const [userMode, setUserMode] = useState(stored?.userMode || null);
  const [presenceForm, setPresenceForm] = useState({ quien: [], queHicieron: "", tiempo: "30 min" });
  const [presenceCelebration, setPresenceCelebration] = useState(false);
  const [homeTaskError, setHomeTaskError] = useState("");
  const [homeBudgetError, setHomeBudgetError] = useState("");
  const [showBudgetModal, setShowBudgetModal] = useState(false);
  const [homeDebts, setHomeDebts] = useState(stored?.homeDebts || []);
  const [homePayments, setHomePayments] = useState(stored?.homePayments || []);
  const [bizDebts, setBizDebts] = useState(stored?.bizDebts || []);
  const [bizPayments, setBizPayments] = useState(stored?.bizPayments || []);
  const [debtModal, setDebtModal] = useState(null); // {type:"home"|"biz", item?}
  const [paymentModal, setPaymentModal] = useState(null); // {type:"home"|"biz", item?}
  const [debtForm, setDebtForm] = useState({ name:"", total:"", paid:"" });
  const [paymentForm, setPaymentForm] = useState({ name:"", amount:"", dayOfMonth:"", catKey:"hogar" });
  const [abonoModal, setAbonoModal] = useState(null); // {type:"home"|"biz", debtId, abonoAmt:""}
  const [modalSaving, setModalSaving] = useState(null); // "debt"|"abono"|"payment" — estado éxito

  const [homeTab, setHomeTab] = useState(0);
  const [budgetCats, setBudgetCats] = useState(() => {
    return mergeBudgetCats(stored?.budgetCats);
  });
  const [quickExpModal, setQuickExpModal] = useState(false);
  const [voiceMoneyOpen, setVoiceMoneyOpen] = useState(false);
  const [quickExpForm, setQuickExpForm] = useState({ catKey: "mercado", description: "", amount: "" });
  const [editBudgetCat, setEditBudgetCat] = useState(null);
  const [editBudgetAmt, setEditBudgetAmt] = useState("");
  const [newCat, setNewCat] = useState(null); // { emoji, label } mientras crea una categoría propia
  const [homeViewMonth, setHomeViewMonth] = useState(null); // "2026-11" = viendo un mes archivado; null = el mes actual
  const [bizNoteEdit, setBizNoteEdit] = useState(null); // { id, text } mientras edita la nota de un movimiento del negocio
  const [showMenuModal, setShowMenuModal] = useState(false);
  const [abiMenuPrefs, setAbiMenuPrefs] = useState({ personas: "4", dieta: "normal", pais: "colombia" });
  const [abiMenuSuggestion, setAbiMenuSuggestion] = useState(null);
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [showFamilyTimeModal, setShowFamilyTimeModal] = useState(false);
  const [familyMembers, setFamilyMembers] = useState(stored?.familyMembers || []);
  const [showFamilyConfig, setShowFamilyConfig] = useState(false);
  const [reminderTime, setReminderTime] = useState(stored?.reminderTime || "08:00");
  const [reminderEnabled, setReminderEnabled] = useState(stored?.reminderEnabled !== false);
  const [toolsFabOpen, setToolsFabOpen] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [showCalcModal, setShowCalcModal] = useState(false);
  const [calcDisplay, setCalcDisplay] = useState("0");
  const [calcPrev, setCalcPrev] = useState(null);
  const [calcOp, setCalcOp] = useState(null);
  const [calcNewNum, setCalcNewNum] = useState(true);
  const [calcMode, setCalcMode] = useState("calc");
  const [calcReinvPct, setCalcReinvPct] = useState(stored?.calcReinvPct || 10);
  const [calcReinvInput, setCalcReinvInput] = useState("");
  const [calendarMonth, setCalendarMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [calendarAddDate, setCalendarAddDate] = useState(null);
  const [calendarNewAppt, setCalendarNewAppt] = useState({ title: "", type: "Médico", time: "", recurrence: "none", duration: "" });
  const [calTab, setCalTab] = useState("all");
  const [calMorningDismissed, setCalMorningDismissed] = useState(false);
  const [calendarEditAppt, setCalendarEditAppt] = useState(null);
  const [calToast, setCalToast] = useState(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState("");
  const [betaCode, setBetaCode] = useState("");
  const [betaCodeError, setBetaCodeError] = useState("");
  const [betaCodeLoading, setBetaCodeLoading] = useState(false);
  const [showBetaInput, setShowBetaInput] = useState(false);

  // Temporizador Pomodoro
  const [pomodoroActive, setPomodoroActive] = useState(false);
  const [pomodoroMode, setPomodoroMode] = useState("work");
  const [pomodoroMinutes, setPomodoroMinutes] = useState(25);
  const [pomodoroSeconds, setPomodoroSeconds] = useState(0);
  const [pomodoroRunning, setPomodoroRunning] = useState(false);
  const [pomodoroBlocks, setPomodoroBlocks] = useState(0);
  const [pomodoroWorkDuration, setPomodoroWorkDuration] = useState(25);
  const [pomodoroBreakDuration, setPomodoroBreakDuration] = useState(5);
  const [pomodoroOpen, setPomodoroOpen] = useState(false);
  const [pomodoroCelebrating, setPomodoroCelebrating] = useState(false);
  const [clockNow, setClockNow] = useState(() => new Date());
  const pomodoroRef = React.useRef(null);
  const audioCtxRef = React.useRef(null);
  // Tarea en la que se está enfocando este bloque (o null). {id, type: "home"|"biz", title}
  const [pomodoroFocusTask, setPomodoroFocusTask] = useState(null);
  // Hora real (epoch ms) en la que debería terminar la fase actual — se usa
  // para calcular el tiempo restante a partir del reloj real en cada tick,
  // en vez de solo restar de a un segundo. Así, si el navegador pausa el
  // intervalo (pestaña en segundo plano, celular bloqueado), al volver el
  // conteo se pone al día solo en vez de quedar atrasado.
  const pomodoroEndAtRef = React.useRef(null);
  const pomodoroStartedAtRef = React.useRef(null);
  // Para el modo "Libre" (sin límite, cuenta hacia arriba): tiempo activo
  // acumulado antes del tramo actual + cuándo empezó el tramo actual. Se
  // separan del pomodoroStartedAtRef (que sigue midiendo desde el inicio
  // real para el registro de la tarea) para que, al pausar y reanudar, el
  // reloj en pantalla no salte — solo cuenta el tiempo realmente activo.
  const pomodoroFreeBaseMsRef = React.useRef(0);
  const pomodoroFreeSegStartRef = React.useRef(null);

  // Registra el tiempo real de enfoque en una tarea y la marca como hecha.
  const completeFocusTask = (elapsedMin) => {
    const ft = pomodoroFocusTask;
    if (!ft) return;
    const durationMin = Math.max(1, Math.round(elapsedMin));
    const todayISO = new Date().toISOString().slice(0, 10);
    setTaskTimeLogs((prev) => [...prev, {
      id: Date.now(), taskId: ft.id, taskType: ft.type, title: ft.title,
      date: todayISO, durationMin, completedAt: Date.now(),
    }]);
    if (ft.type === "home") setHomeTasks((cur) => cur.map((t) => t.id === ft.id ? { ...t, done: true, completedAt: Date.now() } : t));
    else if (ft.type === "maternal") setMaternalTasks((cur) => cur.map((t) => t.id === ft.id ? { ...t, done: true, completedAt: Date.now() } : t));
    else if (ft.type === "wellness") setWellnessTasks((cur) => cur.map((t) => t.id === ft.id ? { ...t, done: true, completedAt: Date.now() } : t));
    else setTasks((cur) => cur.map((t) => t.id === ft.id ? { ...t, done: true, completedAt: Date.now() } : t));
    if (Notification.permission === "granted") {
      new Notification("✅ Tarea completada", { body: `"${ft.title}" — ${durationMin} min de enfoque`, icon: "/logo.png" });
    }
    setPomodoroFocusTask(null);
  };

  const isFreeFocus = pomodoroMode === "work" && pomodoroWorkDuration === 0;

  useEffect(() => {
    if (pomodoroRunning) {
      if (isFreeFocus) {
        if (!pomodoroStartedAtRef.current) pomodoroStartedAtRef.current = Date.now();
        if (!pomodoroFreeSegStartRef.current) pomodoroFreeSegStartRef.current = Date.now();
        pomodoroRef.current = setInterval(() => {
          const elapsedMs = pomodoroFreeBaseMsRef.current + (Date.now() - pomodoroFreeSegStartRef.current);
          const elapsedSec = Math.max(0, Math.round(elapsedMs / 1000));
          setPomodoroMinutes(Math.floor(elapsedSec / 60));
          setPomodoroSeconds(elapsedSec % 60);
        }, 1000);
      } else {
        if (!pomodoroEndAtRef.current) {
          pomodoroEndAtRef.current = Date.now() + (pomodoroMinutes * 60 + pomodoroSeconds) * 1000;
          // Solo se pone en null al empezar una fase nueva de verdad (ver más
          // abajo) — así, si pausas y reanudas el MISMO bloque de enfoque, el
          // tiempo registrado sigue contando desde el inicio real, no desde
          // que reanudaste.
          if (!pomodoroStartedAtRef.current) pomodoroStartedAtRef.current = Date.now();
        }
        pomodoroRef.current = setInterval(() => {
          const remainingSec = Math.max(0, Math.round((pomodoroEndAtRef.current - Date.now()) / 1000));
          setPomodoroMinutes(Math.floor(remainingSec / 60));
          setPomodoroSeconds(remainingSec % 60);
          if (remainingSec <= 0) {
            setPomodoroRunning(false);
            pomodoroEndAtRef.current = null;
            if (pomodoroMode === "work") {
              setPomodoroBlocks((b) => b + 1);
              if (pomodoroFocusTask) {
                const elapsedMin = pomodoroStartedAtRef.current ? (Date.now() - pomodoroStartedAtRef.current) / 60000 : pomodoroWorkDuration;
                completeFocusTask(elapsedMin);
              }
              setPomodoroMode("break");
              setPomodoroMinutes(pomodoroBreakDuration);
              setPomodoroSeconds(0);
              pomodoroStartedAtRef.current = null;
              playChime();
              if (Notification.permission === "granted") new Notification("🍅 Bloque completado", { body: POMODORO_MESSAGES[Math.floor(Math.random() * POMODORO_MESSAGES.length)], icon: "/logo.png" });
            } else {
              setPomodoroMode("work");
              setPomodoroMinutes(pomodoroWorkDuration);
              setPomodoroSeconds(0);
              pomodoroStartedAtRef.current = null;
              playChime();
              if (Notification.permission === "granted") new Notification("💪 ¡A trabajar!", { body: "¡Nuevo bloque de enfoque!", icon: "/logo.png" });
            }
          }
        }, 1000);
      }
    } else {
      if (pomodoroFreeSegStartRef.current) {
        pomodoroFreeBaseMsRef.current += Date.now() - pomodoroFreeSegStartRef.current;
        pomodoroFreeSegStartRef.current = null;
      }
      clearInterval(pomodoroRef.current);
      pomodoroEndAtRef.current = null;
    }
    return () => clearInterval(pomodoroRef.current);
  }, [pomodoroRunning, pomodoroMode, pomodoroWorkDuration, pomodoroBreakDuration, pomodoroFocusTask, isFreeFocus]);

  // Termina el bloque de enfoque YA (antes de que se acabe el tiempo) y marca
  // la tarea vinculada como hecha con el tiempo real transcurrido.
  const finishFocusNow = () => {
    const elapsedMin = pomodoroStartedAtRef.current ? (Date.now() - pomodoroStartedAtRef.current) / 60000 : 0;
    setPomodoroRunning(false);
    pomodoroEndAtRef.current = null;
    pomodoroStartedAtRef.current = null;
    pomodoroFreeBaseMsRef.current = 0;
    pomodoroFreeSegStartRef.current = null;
    setPomodoroBlocks((b) => b + 1);
    if (pomodoroFocusTask) completeFocusTask(elapsedMin);
    setPomodoroMode("break");
    setPomodoroMinutes(pomodoroBreakDuration);
    setPomodoroSeconds(0);
    playChime();
  };

  const pomodoroReset = () => { setPomodoroRunning(false); setPomodoroMode("work"); setPomodoroMinutes(pomodoroWorkDuration); setPomodoroSeconds(0); setPomodoroFocusTask(null); pomodoroEndAtRef.current = null; pomodoroStartedAtRef.current = null; pomodoroFreeBaseMsRef.current = 0; pomodoroFreeSegStartRef.current = null; };
  const requestNotificationPermission = () => { if ("Notification" in window && Notification.permission === "default") Notification.requestPermission(); };

  useEffect(() => {
    const id = setInterval(() => setClockNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const unlock = () => {
      try {
        if (!audioCtxRef.current) {
          audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (audioCtxRef.current.state === "suspended") audioCtxRef.current.resume();
      } catch(e) {}
    };
    document.addEventListener("click", unlock, { once: true });
    return () => document.removeEventListener("click", unlock);
  }, []);

  // ── Push subscription: detectar si ya está activa ─────────────────────────
  useEffect(() => {
    if (!("Notification" in window) || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.ready.then((reg) => {
      reg.pushManager.getSubscription().then((sub) => setPushEnabled(!!sub));
    }).catch(() => {});
  }, []);

  async function togglePushSubscription() {
    if (pushEnabled) {
      setPushLoading(true);
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) await sub.unsubscribe();
        const headers = await getRemoteAuthHeaders(true);
        await fetch(API_URL, { method: "POST", headers, body: JSON.stringify({ action: "delete-push" }) });
        setPushEnabled(false);
      } catch (e) {
        console.error("Push error:", e);
      }
      setPushLoading(false);
      return;
    }
    const state = pushDeviceState();
    if (state === "ios-install") {
      setPushNotice("iphone-instalar");
      return;
    }
    if (state === "unsupported") {
      setPushNotice("no-soportado");
      return;
    }
    if (state === "denied") {
      setPushNotice("bloqueado");
      return;
    }
    setPushLoading(true);
    const timeout = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms));
    try {
      const reg = await Promise.race([navigator.serviceWorker.ready, timeout(10000)]);
      const permission = await Promise.race([Notification.requestPermission(), timeout(30000)]);
      if (permission !== "granted") { setPushLoading(false); return; }
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
      const headers = await getRemoteAuthHeaders(true);
      await fetch(API_URL, { method: "POST", headers, body: JSON.stringify({ action: "save-push", subscription: sub.toJSON() }) });
      setPushEnabled(true);
    } catch (e) {
      console.error("Push error:", e);
      setPushNotice(e?.message === "timeout" ? "no-soportado" : "error-generico");
    }
    setPushLoading(false);
  }

  useEffect(() => {
    if (!("Notification" in window)) return;
    if (pushEnabled) return; // con push real activo, el servidor ya la avisa aunque la pestaña esté cerrada
    const askAndNotify = async () => {
      if (Notification.permission === "default") await Notification.requestPermission();
      if (Notification.permission !== "granted") return;
      const today0 = new Date(); today0.setHours(0,0,0,0);
      const todayAppts = appointments.filter(a => {
        const diff = Math.round((new Date(a.date + "T00:00:00") - today0) / 86400000);
        return diff === 0 || diff === 1;
      });
      if (!todayAppts.length) return;
      const lastNotif = localStorage.getItem("lastApptNotif");
      const todayStr = new Date().toISOString().slice(0, 10);
      if (lastNotif === todayStr) return;
      localStorage.setItem("lastApptNotif", todayStr);
      const todayList = todayAppts.filter(a => Math.round((new Date(a.date + "T00:00:00") - today0) / 86400000) === 0);
      const tmrwList  = todayAppts.filter(a => Math.round((new Date(a.date + "T00:00:00") - today0) / 86400000) === 1);
      let body = "";
      if (todayList.length) body += `Hoy: ${todayList.map(a => a.title).join(", ")}. `;
      if (tmrwList.length)  body += `Mañana: ${tmrwList.map(a => a.title).join(", ")}.`;
      new Notification("MamaCEO 🌸 — Citas próximas", { body: body.trim(), icon: "/logo.png" });
    };
    const timer = setTimeout(askAndNotify, 1500);
    return () => clearTimeout(timer);
  }, []);

  function playChime() {
    try {
      if (!audioCtxRef.current) audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)();
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") ctx.resume();
      [[523.25, 0], [659.25, 0.2], [783.99, 0.4], [1046.5, 0.6]].forEach(([freq, delay]) => {
        const osc  = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = freq;
        osc.type = "sine";
        const t = ctx.currentTime + delay;
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(0.22, t + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
        osc.start(t);
        osc.stop(t + 1.4);
      });
    } catch(e) {}
  }

  useEffect(() => {
    if (!reminderEnabled || !reminderTime) return;
    const [h, m] = reminderTime.split(":").map(Number);
    const now    = new Date();
    const target = new Date();
    target.setHours(h, m, 0, 0);
    const ms = target - now;
    if (ms < -300000) return; // more than 5 min past → skip today
    const delay = Math.max(0, ms);
    const timer = setTimeout(() => {
      playChime();
      if (pushEnabled) return; // evita duplicar: el push real del servidor ya trae el contenido
      if (Notification.permission !== "granted") return;
      const t0 = new Date(); t0.setHours(0,0,0,0);
      const soon = appointments.filter(a => {
        const diff = Math.round((new Date(a.date + "T00:00:00") - t0) / 86400000);
        return diff >= 0 && diff <= 2;
      });
      if (!soon.length) {
        new Notification("MamaCEO 🌸 — Buenos días", { body: "¡Hoy es un gran día para tu negocio!", icon: "/logo.png" });
        return;
      }
      const body = soon.map(a => {
        const diff = Math.round((new Date(a.date + "T00:00:00") - t0) / 86400000);
        return `${diff === 0 ? "Hoy" : diff === 1 ? "Mañana" : "En 2d"}: ${a.title}`;
      }).join(" · ");
      new Notification("MamaCEO 🌸 — Buenos días", { body, icon: "/logo.png" });
    }, delay);
    return () => clearTimeout(timer);
  }, [reminderEnabled, reminderTime, appointments, pushEnabled]);

  // Guardar email en DynamoDB al iniciar sesión (y como respaldo al abrir precios)
  useEffect(() => {
    const email = user?.email;
    const userId = user?.id;
    if (!email || !userId) return;
    fetch(PAYMENTS_URL, {
      method: "POST", mode: "cors",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save-email", userId, email })
    }).catch(() => {});
  }, [user?.id]); // solo cuando cambia la usuaria (login/cambio de cuenta)


  // Acceso según el SERVIDOR (prueba de 7 días / pagada / vencida / admin).
  // Se consulta al iniciar sesión, al volver a la pestaña y cada 15 min.
  // La app ya no calcula vencimientos con el reloj del celular ni decide
  // quién es admin por el correo del perfil.
  const { access: serverAccess, refresh: refreshAccess } = useServerAccess(user?.id, !!user && awsActive);
  const effectivePlan = useMemo(() => {
    const fromServer = planFromAccess(serverAccess);
    if (fromServer) return fromServer;
    // Mientras llega la respuesta: el último plan guardado, sin mirar fechas.
    if (userPlan === "ceo" || userPlan === "emprendedora" || userPlan === "mama") return userPlan;
    if (userPlan === "premium") return "ceo";
    return "free";
  }, [serverAccess, userPlan]);

  const currentLimits = getUsageLimits(effectivePlan);

  const callGemini = async (type, context) => {
    try {
      const token = await getAwsAuthToken();
      if (!token) return { error: "No autenticada. Inicia sesión." };
      const res = await fetch(GEMINI_URL, {
        method: "POST",
        mode: "cors",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ type, context }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 402) refreshAccess(); // la prueba/plan venció: el servidor manda
      if (!res.ok) return { error: data.error || data.message || `Error ${res.status}`, ...data };
      return data;
    } catch (err) {
      return { error: err.message || "Error de red. Intenta de nuevo." };
    }
  };

  // Reparte los pendientes confirmados de la Descarga Mental en cada
  // sección real de la app — nunca se guarda nada que la usuaria no haya
  // visto y confirmado en WeeklyDump (ver ese componente).
  const distributeWeeklyDump = (items) => {
    const homeAdds = [], taskAdds = [], apptAdds = [];
    items.forEach((it, i) => {
      const uid = `${Date.now()}-${i}`;
      if (it.category === "cita") {
        apptAdds.push({
          id: uid,
          title: it.title,
          date: it.date || new Date().toISOString().slice(0, 10),
          time: it.time || "",
          type: "Cita",
          recurrence: "none",
          duration: APPT_TYPE_DURATION["Cita"] || DEFAULT_APPT_DURATION,
        });
      } else if (it.category === "negocio") {
        taskAdds.push({ id: uid, text: it.title, done: false });
      } else {
        homeAdds.push({ id: uid, title: it.title, category: "Semana", done: false });
      }
    });
    if (homeAdds.length) setHomeTasks((cur) => [...cur, ...homeAdds]);
    if (taskAdds.length) setTasks((cur) => [...cur, ...taskAdds]);
    if (apptAdds.length) setAppointments((cur) => [...cur, ...apptAdds]);
  };

  const dismissWeeklyDump = () => {
    setShowWeeklyDump(false);
    try { localStorage.setItem("mama-ceo-weeklydump-dismissed", new Date().toISOString().slice(0, 10)); } catch { /* noop */ }
  };

  // Aparece sola los domingos (una vez al día, se puede cerrar sin usarla).
  useEffect(() => {
    if (!user) return;
    if (new Date().getDay() !== 0) return; // domingo
    const todayKey = new Date().toISOString().slice(0, 10);
    try {
      if (localStorage.getItem("mama-ceo-weeklydump-dismissed") === todayKey) return;
    } catch { /* noop */ }
    setShowWeeklyDump(true);
  }, [user]);

  // Días restantes de acceso gratis — cubre las dos poblaciones que tienen
  // un plan pagado con vencimiento: el código de acceso beta (userPlan
  // "premium", incubadora/Academy) y la prueba normal de 7 días al
  // registrarse (userPlan "emprendedora"/"ceo" con premiumExpiresAt, ver
  // selectUserMode). Antes esto solo cubría al primer grupo.
  // (Ahora: días de la prueba de 7 días o del código beta, según el servidor.)
  const trialDaysLeft = useMemo(() => {
    if (serverAccess?.status === "trial") return serverAccess.daysLeft;
    if (serverAccess?.status === "paid" && serverAccess.plan === "premium") {
      const ms = msLeft(serverAccess, serverAccess.paidUntil);
      return ms === null ? null : Math.ceil(ms / 86400000);
    }
    return null;
  }, [serverAccess]);

  const isTrialActive = serverAccess?.status === "trial";

  // Caso específico: activó un código de acceso (incubadora/Academy) — para
  // el aviso "Código activo" en Precios, que no debe salirle a quien solo
  // está en su prueba normal de 7 días (nunca metió ningún código).
  const isBetaCodeUser = serverAccess?.status === "paid" && serverAccess.plan === "premium";

  const activateBetaCode = async (e) => {
    e.preventDefault();
    setBetaCodeError("");
    if (!user) { setBetaCodeError("Inicia sesión primero para activar tu código."); return; }
    setBetaCodeLoading(true);
    try {
      const token = await getAwsAuthToken();
      if (!token) { setBetaCodeError("No autenticada. Inicia sesión nuevamente."); return; }
      const res = await fetch(PAYMENTS_URL, {
        method: "POST",
        mode: "cors",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "activate-beta", code: betaCode.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setBetaCodeError(data.error || "No se pudo activar el código. Intenta de nuevo.");
        return;
      }
      setUserPlan(data.userPlan);
      setPremiumExpiresAt(data.premiumExpiresAt);
      refreshAccess();
      setShowBetaInput(false);
      setBetaCode("");
    } catch (err) {
      setBetaCodeError(err.message || "Error de red. Intenta de nuevo.");
    } finally {
      setBetaCodeLoading(false);
    }
  };

  const money = useMemo(() => new Intl.NumberFormat(currencyLocales[currency] || "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0
  }), [currency]);

  const totals = useMemo(() => {
    const income = movements.filter((movement) => movement.type === "income").reduce((sum, movement) => sum + movement.amount, 0);
    const expenses = movements.filter((movement) => movement.type === "expense").reduce((sum, movement) => sum + movement.amount, 0);
    const profit = income - expenses;
    const margin = income ? Math.round((profit / income) * 100) : 0;
    return { income, expenses, profit, margin };
  }, [movements]);

  const monthlyGoal = businessSettings.monthlyGoal || initialBusinessSettings.monthlyGoal;
  const weeklyGoal = businessSettings.weeklyGoal || initialBusinessSettings.weeklyGoal;
  const dailyGoal = businessSettings.dailyGoal || initialBusinessSettings.dailyGoal;
  const reinvestmentPercent = businessSettings.reinvestmentPercent ?? initialBusinessSettings.reinvestmentPercent;
  const reinvestmentAmount = Math.round(totals.income * (reinvestmentPercent / 100));
  const monthlyProgress = Math.min(Math.round((totals.income / monthlyGoal) * 100), 100);
  const weeklyProgress = Math.min(Math.round((totals.income / weeklyGoal) * 100), 100);
  const dailyProgress = Math.min(Math.round((totals.income / dailyGoal) * 100), 100);

  // Recurring income prediction
  const _today = new Date();
  const _currentDay = _today.getDate();
  const _daysInMonth = new Date(_today.getFullYear(), _today.getMonth() + 1, 0).getDate();
  const recurringWonClients = clients.filter(c => c.status === "Venta ganada" && c.paymentType && c.paymentType !== "unico");
  const pendingThisMonth = recurringWonClients.reduce((sum, c) => {
    const day = Number(c.paymentDay) || 1;
    if (c.paymentType === "mensual") return sum + (day >= _currentDay ? c.amount : 0);
    if (c.paymentType === "quincenal") {
      const day2 = Math.min(day + 15, 28);
      return sum + (day >= _currentDay ? c.amount : 0) + (day2 >= _currentDay ? c.amount : 0);
    }
    if (c.paymentType === "semanal") {
      const weeksLeft = Math.max(0, Math.ceil((_daysInMonth - _currentDay) / 7));
      return sum + c.amount * weeksLeft;
    }
    return sum;
  }, 0);
  const recurringMonthlyTotal = recurringWonClients.reduce((sum, c) => {
    const factor = c.paymentType === "quincenal" ? 2 : c.paymentType === "semanal" ? 4 : 1;
    return sum + c.amount * factor;
  }, 0);
  const predictedIncome = totals.income + pendingThisMonth;
  const predictedProgress = monthlyGoal > 0 ? Math.min(Math.round((predictedIncome / monthlyGoal) * 100), 100) : 0;
  const upcomingPayments = recurringWonClients.filter(c => {
    const day = Number(c.paymentDay) || 1;
    return day >= _currentDay && day <= _currentDay + 7;
  });
  const monthWeekInfo = useMemo(() => getMonthWeekInfo(), []);
  const currentWeekRange = useMemo(() => getCurrentWeekRange(), []);
  const sortedMovements = useMemo(() => [...movements].sort((a, b) => timestampFromInputDate(b.date || b.createdAt) - timestampFromInputDate(a.date || a.createdAt)), [movements]);
  const completedTasks = tasks.filter((task) => task.done).length;
  const completedHomeTasks = homeTasks.filter((task) => task.done).length;
  const activeClients = clients.filter((client) => ["Lead tibio", "Lead caliente", "Venta ganada"].includes(client.status)).length;
  const publishedContent = contentItems.filter((item) => item.status === "Publicado").length;
  const pendingHomeTasks = homeTasks.filter((task) => !task.done);
  // Bitácora de avance por cliente — reemplaza el campo suelto de notas.
  // Si un cliente viejo solo tiene `notes` (texto plano, sin log), se muestra
  // como primera entrada de la bitácora sin necesidad de migrar datos.
  const getProgressLog = (client) => {
    if (Array.isArray(client.progressLog)) return client.progressLog;
    if (client.notes) return [{ id: "legacy", date: client.lastContactDate || getTodayInputValue(), text: client.notes }];
    return [];
  };
  const followUpClients = clients.filter((client) => ["Lead frio", "Lead tibio", "Lead caliente"].includes(client.status));
  const wonSalesTotal = clients.filter((client) => client.status === "Venta ganada").reduce((sum, client) => sum + client.amount, 0);
  const topClient = [...clients].sort((a, b) => b.amount - a.amount)[0];
  const nextContent = contentItems.find((item) => item.status !== "Publicado");
  const topIncomeSource = [...movements].filter((movement) => movement.type === "income").sort((a, b) => b.amount - a.amount)[0];
  const annualTotals = annualBudget.reduce((sum, row) => ({
    income: sum.income + Number(row.income || 0),
    expenses: sum.expenses + Number(row.fixedExpenses || 0) + Number(row.variableExpenses || 0),
    platformFees: sum.platformFees + Number(row.platformFees || 0)
  }), { income: 0, expenses: 0, platformFees: 0 });
  const annualProfit = annualTotals.income - annualTotals.expenses - annualTotals.platformFees;
  const annualFixedTotal = annualBudget.reduce((sum, row) => sum + Number(row.fixedExpenses || 0), 0);
  const annualVariableTotal = annualBudget.reduce((sum, row) => sum + Number(row.variableExpenses || 0), 0);
  const annualProjectedIncomeSources = [{
    classification: "Ventas",
    amount: annualTotals.income,
    example: "Proyección anual desde ventas"
  }];
  const annualProjectedExpenseDestinations = [
    { classification: "Gastos fijos", amount: annualFixedTotal, note: "Costos recurrentes y nómina" },
    { classification: "Gastos variables", amount: annualVariableTotal, note: "Publicidad, herramientas y producción" },
    { classification: "Reinversión", amount: Math.round(annualTotals.income * 0.20), note: "Marketing, crecimiento y mejora" }
  ];
  const _currentMonthKey = `${_today.getFullYear()}-${String(_today.getMonth()+1).padStart(2,"0")}`;
  const homeRowMonthKey = (row) => row.dueDate ? row.dueDate.slice(0,7) : new Date(row.createdAt || Date.now()).toISOString().slice(0,7);
  // "Disponible"/"Gastado" del hogar se calcula por mes actual (igual que el Tab de Mis Finanzas)
  // para que ambos lugares muestren el mismo número — antes este cálculo sumaba todo el
  // histórico y se iba desalineando del de Mis Finanzas mes a mes. El ahorro sí se acumula
  // en el tiempo (es una meta de largo plazo, no un gasto mensual).
  const homeBudgetTotals = homeBudget.reduce((sum, row) => {
    if (row.type === "Ahorro") return { ...sum, savings: sum.savings + row.amount };
    if (homeRowMonthKey(row) !== _currentMonthKey) return sum;
    if (row.type === "Ingreso") return { ...sum, income: sum.income + row.amount };
    // Una "Deuda" registrada sin vincular (catKey null) todavía no es un pago real —
    // solo cuentan como gasto los abonos reales (con catKey).
    if (row.type === "Deuda") return row.catKey ? { ...sum, debt: sum.debt + row.amount } : sum;
    if (row.type === "Gasto fijo") return { ...sum, fixed: sum.fixed + row.amount };
    if (row.type === "Gasto hormiga") return { ...sum, smallLeaks: sum.smallLeaks + row.amount };
    return { ...sum, variable: sum.variable + row.amount };
  }, { income: 0, fixed: 0, variable: 0, smallLeaks: 0, debt: 0, savings: 0 });
  // Lo pagado de los pagos fijos que NO tiene su movimiento (los marcados antes de que
  // "Pagar" creara el movimiento). Lo que sí tiene movimiento ya se cuenta por la fila.
  const paidWithoutRow = (p, monthKey) => {
    const { paidCount } = paymentMonthTotals(p, monthKey);
    const rows = homeBudget.filter(r => r.linkedPaymentId === p.id && homeRowMonthKey(r) === monthKey).length;
    return Math.max(0, paidCount - rows) * (Number(p.amount) || 0);
  };
  const homePaymentsPaidThisMonth = homePayments.reduce((s, p) => s + paidWithoutRow(p, _currentMonthKey), 0);
  const homeSpent = homeBudgetTotals.fixed + homeBudgetTotals.variable + homeBudgetTotals.smallLeaks + homeBudgetTotals.debt + homePaymentsPaidThisMonth;
  const homeAvailable = homeBudgetTotals.income - homeSpent - homeBudgetTotals.savings;
  const homePaymentsThisWeek = homeBudget
    .filter((item) => !["Ingreso", "Ahorro"].includes(item.type) && isDateThisWeek(item.dueDate || item.createdAt, currentWeekRange))
    .sort((a, b) => timestampFromInputDate(a.dueDate) - timestampFromInputDate(b.dueDate));
  // Cada vez que toca un pago (un quincenal aparece dos veces en el mes).
  const upcomingHomePayments = homePayments.flatMap(p => paymentOccurrences(p, _currentMonthKey)
    .filter(o => !isOccurrencePaid(p, _currentMonthKey, o.idx) && (o.day - _currentDay) >= -1 && (o.day - _currentDay) <= 3)
    .map(o => ({ ...p, dayOfMonth: o.day, occIdx: o.idx })));
  const upcomingBizPayments  = bizPayments.filter(p  => p.lastPaidMonth !== _currentMonthKey && (p.dayOfMonth - _currentDay) >= -1 && (p.dayOfMonth - _currentDay) <= 3);
  const allUpcomingPayments  = [...upcomingHomePayments.map(p=>({...p,src:"Hogar"})), ...upcomingBizPayments.map(p=>({...p,src:"Negocio"}))];
  const biggestHomeLeak = [
    ["gastos fijos", homeBudgetTotals.fixed],
    ["gastos variables", homeBudgetTotals.variable],
    ["gastos hormiga", homeBudgetTotals.smallLeaks],
    ["deudas", homeBudgetTotals.debt]
  ].sort((a, b) => b[1] - a[1])[0];
  const familyDaysCount = Object.values(purpose.familyDays || {}).filter(Boolean).length;
  const todayAffirmation = affirmations[new Date().getDate() % affirmations.length];
  const excellenceActions = [
    topClient ? `Contactar a ${topClient.name}: ${(() => { const log = getProgressLog(topClient); return log.length ? log[log.length - 1].text : "hacer seguimiento"; })()}.` : "Registrar tu cliente de mayor potencial.",
    nextContent ? `Mover contenido clave: ${nextContent.title}.` : "Crear una pieza de contenido enfocada en venta.",
    totals.profit >= 0 ? `Separar ${money.format(reinvestmentAmount)} para reinversión antes de gastar.` : "Reducir un gasto no esencial esta semana.",
    pendingHomeTasks[0] ? `Resolver o delegar: ${pendingHomeTasks[0].title}.` : "Proteger un bloque de descanso real."
  ];

  const actualExpenseBreakdown = movements.filter((movement) => movement.type === "expense").reduce((acc, movement) => {
    if (movement.classification === "Gasto fijo") return { ...acc, fixed: acc.fixed + movement.amount };
    if (movement.classification === "Gasto variable") return { ...acc, variable: acc.variable + movement.amount };
    return { ...acc, other: acc.other + movement.amount };
  }, { fixed: 0, variable: 0, other: 0 });

  const budgetMonthlyIncome = annualTotals.income / 12;
  const confirmDelete = (msg, onConfirm) => setConfirmModal({ msg, onConfirm });
  const signOut = async () => {
    await awsAuth.signOut();
    setCloudReadyUserId(null);
    window.localStorage.removeItem(STORAGE_KEY);
    setUser(null);
  };
  // Eliminar cuenta y datos — se usa desde el perfil y desde la pantalla de
  // planes (con la prueba vencida también se puede borrar la cuenta).
  const deleteMyAccount = async () => {
    try {
      if (user && awsActive && remoteStorageEnabled) {
        await deleteRemoteState();
        await awsAuth.signOut();
      }
      window.localStorage.removeItem(STORAGE_KEY);
      setUser(null);
      setShowProfileModal(false);
    } catch (err) {
      console.error("Error eliminando cuenta:", err);
      alert("No pudimos eliminar los datos en AWS de forma segura. No se cerró la cuenta; intenta más tarde o contáctanos en ayuda@umpacademy.co");
    }
  };

  const translateError = (message) => {
    const translations = {
      "Password did not conform with policy: Password not long enough": "La contraseña debe tener al menos 8 caracteres.",
      "Password did not conform with policy: Password must have uppercase characters": "La contraseña debe tener al menos una letra mayúscula.",
      "Password did not conform with policy: Password must have lowercase characters": "La contraseña debe tener al menos una letra minúscula.",
      "Password did not conform with policy: Password must have numeric characters": "La contraseña debe incluir al menos un número.",
      "Password did not conform with policy: Password must have symbol characters": "La contraseña debe incluir al menos un símbolo (ej: !@#$%).",
      "User already registered": "El usuario ya está registrado",
      "Password should be at least 6 characters": "La contraseña debe tener al menos 8 caracteres",
      "Unable to validate email address: invalid format": "Formato de correo electrónico inválido",
      "Email not confirmed": "Correo electrónico no confirmado",
      "Signup is disabled": "El registro está deshabilitado",
      "Too many requests": "Demasiadas solicitudes, intenta más tarde",
      "Invalid email": "Correo electrónico inválido",
      "Email rate limit exceeded": "Límite de envío de correos excedido, espera unos minutos e intenta de nuevo",
      "Magic link rate limit exceeded": "Límite de envío de enlaces excedido, espera unos minutos e intenta de nuevo"
    };
    if (message?.toLowerCase().includes("rate limit exceeded")) {
      return "Límite de envío de correos excedido, espera unos minutos e intenta de nuevo";
    }
    return translations[message] || message;
  };

  const getPasswordChecks = (pw) => [
    { key: "len",   label: "Mínimo 8 caracteres",        ok: pw.length >= 8 },
    { key: "upper", label: "Una letra mayúscula",         ok: /[A-Z]/.test(pw) },
    { key: "lower", label: "Una letra minúscula",         ok: /[a-z]/.test(pw) },
    { key: "num",   label: "Un número",                   ok: /[0-9]/.test(pw) },
    { key: "sym",   label: "Un símbolo (ej: !@#$%)",      ok: /[^A-Za-z0-9]/.test(pw) },
  ];

  const handleAuthSubmit = async (event) => {
    event.preventDefault();
    setAuthError("");
    
    // Validar formato de email
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(authEmail)) {
      setAuthError("Por favor ingresa un correo electrónico válido.");
      return;
    }
    
    if (authMode === "signup") {
      const failedChecks = getPasswordChecks(authPassword).filter((c) => !c.ok);
      if (failedChecks.length > 0) {
        setAuthError(`Tu contraseña necesita: ${failedChecks.map((c) => c.label.toLowerCase()).join(", ")}.`);
        return;
      }
      if (authPassword !== authPasswordConfirm) {
        setAuthError("Las contraseñas no coinciden.");
        return;
      }
    }
    
    setAuthLoading(true);
    try {
      if (authMode === "login") {
        const { data, error } = await awsAuth.signInWithPassword({ email: authEmail, password: authPassword });
        if (error) setAuthError(translateError(error.message));
        else if (data?.user) setUser(data.user);
      } else {
        const { error } = await awsAuth.signUp({
          email: authEmail,
          password: authPassword,
          options: { data: { full_name: authName.trim(), whatsapp: authWhatsapp?.trim() || null } }
        });
        if (error) setAuthError(translateError(error.message));
        else {
          setConfirmMode(true); setAuthError("");
          if (typeof window.gtag === 'function') window.gtag('event', 'signup_start', { send_to: 'G-E11TL2D3ZW' });
        }
      }
    } catch (err) {
      setAuthError("Error de conexión. Por favor verifica tu internet e intenta de nuevo.");
      console.error("Error de autenticación:", err);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleConfirmCode = async (e) => {
    e.preventDefault();
    setAuthError("");
    setAuthLoading(true);
    try {
      const { error } = await awsAuth.confirmSignUp({ email: authEmail, code: confirmCode });
      if (error) { setAuthError(translateError(error.message)); }
      else {
        const { data } = await awsAuth.signInWithPassword({ email: authEmail, password: authPassword });
        if (data?.user) {
          setUser(data.user);
          if (typeof window.gtag === 'function') window.gtag('event', 'signup_complete', { send_to: 'G-E11TL2D3ZW', method: 'email' });
          guardarUtms(data.user.id);
        }
        setConfirmMode(false);
      }
    } catch (err) {
      setAuthError("Error al confirmar. Intenta de nuevo.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!authEmail) { setAuthError("Ingresa tu correo electrónico primero."); return; }
    setAuthError("");
    setAuthLoading(true);
    const { error } = await awsAuth.resetPasswordForEmail(authEmail);
    setAuthLoading(false);
    if (error) setAuthError(translateError(error.message));
    else { setResetEmail(authEmail); setResetStep(2); setResetPassword(true); }
  };

  const handleResetPassword = async (event) => {
    event.preventDefault();
    setAuthError("");
    setAuthLoading(true);
    try {
      const { error } = await confirmAwsResetPassword({ email: resetEmail, code: resetCode, newPassword: resetNewPassword });
      if (error) {
        setAuthError(translateError(error.message));
      } else {
        setResetPassword(false);
        setResetStep(1);
        setAuthError("? Contraseña actualizada. Ya puedes iniciar sesión.");
      }
    } catch (err) {
      setAuthError(translateError(err.message));
    } finally {
      setAuthLoading(false);
    }
  };

  const monthlyIncomeRatio = budgetMonthlyIncome ? totals.income / budgetMonthlyIncome : 0;
  const actualVariableShare = totals.expenses ? actualExpenseBreakdown.variable / totals.expenses : 0;
  const actualFixedShare = totals.expenses ? actualExpenseBreakdown.fixed / totals.expenses : 0;
  const projectedReinvestmentMonthly = Math.round((annualTotals.income * 0.2) / 12);

  const insights = useMemo(() => {
    const notes = [];

    if (annualTotals.income === 0) {
      notes.push("Aún no hay ingresos proyectados para el año. Completa la tabla de presupuesto para obtener una lectura más precisa.");
    } else {
      if (totals.profit < 0) {
        notes.push("Estás operando en rojo: tus gastos actuales superan tus ingresos. Revisa primero gastos variables y pagos recurrentes.");
      } else {
        notes.push("Tu negocio está generando utilidad. Mantén ese margen y evita que gastos variables se salgan de control.");
      }

      if (monthlyIncomeRatio < 0.75) {
        notes.push(`Tus ingresos actuales son ${Math.round(monthlyIncomeRatio * 100)}% de la meta mensual proyectada. Activa ventas, cobros y ofertas de alto valor.`);
      } else if (monthlyIncomeRatio >= 1.1) {
        notes.push("Vas por encima de la meta mensual proyectada. Felicidades: es momento de consolidar caja y reservar para reinversión.");
      } else {
        notes.push("Estás cerca de la proyección mensual. Mantén el ritmo de ventas y cuida la ejecución de cada gasto.");
      }

      if (totals.expenses > annualTotals.income * 0.8) {
        notes.push("Tus gastos actuales ya representan más del 80% de tu proyección anual de ingresos. Cuidado con las fugas de dinero.");
      }

      if (actualVariableShare >= 0.45) {
        notes.push("Los gastos variables son altos: revisa pauta, herramientas y costos de producción para no quemar caja.");
      }

      if (actualFixedShare >= 0.6 && totals.profit < 0) {
        notes.push("La estructura fija es pesada y te está dejando poco margen. Busca reducir o renegociar compromisos fijos.");
      }

      if (totals.profit >= 0 && monthlyIncomeRatio >= 1) {
        notes.push(`Excelente: ya estás cumpliendo la proyección mensual y mantienes utilidad. Reserva al menos ${money.format(projectedReinvestmentMonthly)} al mes para reinversión.`);
      } else {
        notes.push(`Para sostener el crecimiento, separa al menos ${money.format(projectedReinvestmentMonthly)} mensuales para reinversión.`);
      }
    }

    if (completedHomeTasks < homeTasks.length) {
      notes.push("Hay carga del hogar pendiente. Reducir el ruido mental te ayuda a tomar mejores decisiones financieras.");
    }

    return notes;
  }, [annualTotals.income, totals.profit, monthlyIncomeRatio, annualTotals.income, totals.expenses, actualVariableShare, actualFixedShare, projectedReinvestmentMonthly, completedHomeTasks, homeTasks.length, purpose.mood]);

  useEffect(() => {
    let subscription;
    const initAuth = async () => {
      if (!awsActive) {
        setReady(true);
        return;
      }

      const timeout = setTimeout(() => {
        console.warn("AWS Auth tardó más de lo esperado.");
        setAuthError("La conexión segura tardó más de lo esperado. Revisa tu internet e intenta de nuevo.");
        setReady(true);
      }, 8000);

      try {
        const { data, error } = await awsAuth.getSession();
        clearTimeout(timeout);
        if (error) {
          console.error("Error al inicializar auth:", error);
          setAuthError("No pudimos conectar con el inicio de sesión seguro. Intenta de nuevo en unos minutos.");
        } else {
          setUser(data?.session?.user ?? null);
        }
      } catch (initError) {
        clearTimeout(timeout);
        console.error("Error inesperado al inicializar auth:", initError);
        setAuthError("No pudimos conectar con el inicio de sesión seguro. Intenta de nuevo en unos minutos.");
      } finally {
        setReady(true);
      }
    };

    initAuth();
    if (awsActive) {
      const { data: listenerData } = awsAuth.onAuthStateChange((event, session) => {
        setUser(session?.user ?? null);
        if (event === 'PASSWORD_RECOVERY') {
          setResetPassword(true);
        }
      });
      subscription = listenerData?.subscription;
    }
    const unlistenGoogle = onGoogleRedirectCallback(async () => {
      const { data } = await awsAuth.getSession();
      setUser(data?.session?.user ?? null);
    });
    return () => {
      subscription?.unsubscribe?.();
      if (typeof unlistenGoogle === 'function') unlistenGoogle();
    };
  }, [awsActive]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.__MAMACEO_DEBUG = {
        ready,
        awsActive,
        user,
        authMode,
        authLoading,
        authError,
        resetPassword
      };
    }
  }, [ready, awsActive, user, authMode, authLoading, authError, resetPassword]);

  const applyLoadedState = (loaded) => {
    const state = loaded || createBlankUserState(currency);
    setActiveView(state.activeView || "dashboard");
    setCurrency(state.currency || "USD");
    setMovements(normalizeMovements(state.movements || []));
    setTasks(migratePriorityList(state.tasks || []));
    setClients(normalizeClients(state.clients || []));
    setContentItems(state.contentItems || []);
    setGoals(state.goals || []);
    const _rawMaternal = state.maternalTasks || cloneList(initialHomeMaternalTasks);
    const _rawWellness = state.wellnessTasks || cloneList(initialHomeWellnessTasks);
    setHomeTasks(mergeMaternalWellnessIntoHome(migratePriorityList(state.homeTasks || []), _rawMaternal, _rawWellness));
    setTaskTimeLogs(state.taskTimeLogs || []);
    setSystemTasks(state.systemTasks || cloneList(initialSystemTasks));
    setMaternalTasks(_rawMaternal);
    setWellnessTasks(_rawWellness);
    setIncomeSources(state.incomeSources || cloneList(initialIncomeSources));
    setSalesGoal(state.salesGoal || 0);
    setContactLog(state.contactLog || {});
    setWeekBlocks(state.weekBlocks || {});
    setBusinessSettings(state.businessSettings || { ...initialBusinessSettings });
    setBanks(state.banks || [...initialBanks]);
    setAnnualBudget(normalizeAnnualBudget(state.annualBudget || initialAnnualBudget));
    setHomeBudget(normalizeHomeBudget(state.homeBudget || cloneList(initialHomeBudget)));
    setHomeDebts(state.homeDebts || []);
    setHomePayments(state.homePayments || []);
    setBizDebts(state.bizDebts || []);
    setBizPayments(state.bizPayments || []);
    setPurpose(createInitialPurpose(state.purpose || {}));
    setProfileSetup(state.profileSetup || null);
    setProfileForm(state.profileSetup ? { ...initialProfileForm, ...state.profileSetup } : { ...initialProfileForm });
    setBrandProfile(state.brandProfile || { ...initialBrandProfile });
    setBrandForm(state.brandProfile || { ...initialBrandProfile });
    setGroceryList(state.groceryList || []);
    setUserPlan(state.userPlan || "free");
    setPremiumExpiresAt(state.premiumExpiresAt || null);
    setUserMode(state.userMode || null);
    setHomeFocusOverride(state.homeFocusOverride || null);
    setFamilyMembers(state.familyMembers || []);
    if (state.homeIncomeGoal !== undefined) setHomeIncomeGoal(state.homeIncomeGoal);
    setHomeExpectedIncomes(Array.isArray(state.homeExpectedIncomes) ? state.homeExpectedIncomes : []);
    if (state.calcReinvPct !== undefined) setCalcReinvPct(state.calcReinvPct);
    setBudgetCats(mergeBudgetCats(state.budgetCats));
    setAppointments(state.appointments || []);
    setWeekMenu((() => { const wm=state.weekMenu; const mg=v=>!v?{desayuno:"",almuerzo:"",cena:"",snack:""}:typeof v==="string"?{desayuno:"",almuerzo:v,cena:"",snack:""}:{desayuno:"",almuerzo:"",cena:"",snack:"",...v}; return {L:mg(wm?.L),M:mg(wm?.M),X:mg(wm?.X),J:mg(wm?.J),V:mg(wm?.V),S:mg(wm?.S),D:mg(wm?.D)}; })());
    setHomeRoutines(state.homeRoutines || { L:"",M:"",X:"",J:"",V:"",S:"",D:"" });
    setKidsSchedule(() => {
      const raw = state.kidsSchedule || {};
      const out = {};
      ["L","M","X","J","V","S","D"].forEach(d => {
        const v = raw[d];
        out[d] = (v && typeof v === "object" && "act" in v) ? v : { act: (typeof v === "string" ? v : ""), time: "" };
      });
      return out;
    });
    setQuickNotes(state.quickNotes || []);
    if (state.reminderTime) setReminderTime(state.reminderTime);
    if (state.reminderEnabled !== undefined) setReminderEnabled(state.reminderEnabled);
    setUsage(state.usage || { views: {}, subtabs: {} });
  };

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const restore = async () => {
      try {
        if (user && awsActive && remoteStorageEnabled) {
          setIsRestoringRemote(true);
          setCloudReadyUserId(null);
          applyLoadedState(createBlankUserState());
          const remoteState = await loadRemoteState();
          if (cancelled) return;
          applyLoadedState(remoteState || createBlankUserState());
          setCloudReadyUserId(user.id);
          setSyncError("");
          // Activación pendiente de Hotmart (si pagó antes de crear la cuenta).
          // La Lambda verifica el JWT a mano — no manda userId/email sueltos.
          try {
            const headers = await getRemoteAuthHeaders(true);
            const res = await fetch(PAYMENTS_URL, {
              method: "POST", mode: "cors", headers,
              body: JSON.stringify({ action: "check-pending-hotmart" }),
            });
            const json = await res.json().catch(() => ({}));
            if (!cancelled && json.pending && json.planType) {
              setUserPlan(json.planType);
              setPremiumExpiresAt(json.premiumExpiresAt);
              refreshAccess();
            }
          } catch (err) {
            console.error("Error verificando activación pendiente de Hotmart:", err);
          }
        } else {
          const storedState = loadState();
          if (!cancelled) applyLoadedState(storedState || createBlankUserState());
        }
      } catch (err) {
        console.error("Error restaurando estado:", err);
        if (!cancelled) {
          setRemoteStorageEnabled(false);
          setSyncError(err?.message || "No se pudo cargar tu información desde AWS. Usando almacenamiento local por ahora.");
          const storedState = loadState();
          if (storedState) applyLoadedState(storedState);
          else applyLoadedState(createBlankUserState());
        }
      } finally {
        if (!cancelled) setIsRestoringRemote(false);
      }
    };
    restore();
    return () => {
      cancelled = true;
    };
  }, [ready, user, awsActive, remoteStorageEnabled]);

  useEffect(() => {
    if (!ready) return;
    if (isRestoringRemote) return; // wait for cloud data before deciding
    const hasDismissed = window.localStorage.getItem('profile-modal-done');
    if (!profileSetup && !hasDismissed) {
      const knownName = user?.user_metadata?.full_name || user?.user_metadata?.name || authName;
      if (knownName) setProfileForm((c) => ({ ...c, name: c.name || knownName }));
      setShowProfileModal(true);
      window.localStorage.setItem('profile-modal-done', 'true');
    }
  }, [ready, isRestoringRemote, profileSetup]);

  // Tracking mínimo de uso: conteos agregados de qué pestaña/sub-pestaña se abre más.
  // Viaja como parte de "usage" dentro del guardado normal del estado (sin endpoint nuevo).
  useEffect(() => {
    setUsage((prev) => ({ ...prev, views: { ...prev.views, [activeView]: (prev.views?.[activeView] || 0) + 1 } }));
  }, [activeView]);
  useEffect(() => {
    const key = `business:${businessTab}`;
    setUsage((prev) => ({ ...prev, subtabs: { ...prev.subtabs, [key]: (prev.subtabs?.[key] || 0) + 1 } }));
  }, [businessTab]);
  useEffect(() => {
    const key = `clients:${clientsTab}`;
    setUsage((prev) => ({ ...prev, subtabs: { ...prev.subtabs, [key]: (prev.subtabs?.[key] || 0) + 1 } }));
  }, [clientsTab]);
  useEffect(() => {
    const key = `home:${homeTab}`;
    setUsage((prev) => ({ ...prev, subtabs: { ...prev.subtabs, [key]: (prev.subtabs?.[key] || 0) + 1 } }));
  }, [homeTab]);
  useEffect(() => {
    const key = `calendar:${calTab}`;
    setUsage((prev) => ({ ...prev, subtabs: { ...prev.subtabs, [key]: (prev.subtabs?.[key] || 0) + 1 } }));
  }, [calTab]);

  useEffect(() => {
    if (!ready) return;
    const stateToSave = {
      activeView,
      currency,
      movements,
      tasks,
      clients,
      contentItems,
      goals,
      homeTasks,
      taskTimeLogs,
      systemTasks,
      maternalTasks,
      wellnessTasks,
      incomeSources,
      salesGoal,
      contactLog,
      weekBlocks,
      businessSettings,
      banks,
      annualBudget,
      homeBudget,
      homeDebts,
      homePayments,
      bizDebts,
      bizPayments,
      purpose,
      profileSetup,
      brandProfile,
      groceryList,
      appointments,
      weekMenu,
      homeRoutines,
      kidsSchedule,
      quickNotes,
      reminderTime,
      reminderEnabled,
      homeIncomeGoal,
      homeExpectedIncomes,
      budgetCats,
      calcReinvPct,
      userPlan,
      premiumExpiresAt,
      userMode,
      homeFocusOverride,
      familyMembers,
      usage
    };

    if (user && awsActive && remoteStorageEnabled) {
      if (isRestoringRemote || cloudReadyUserId !== user.id) return;
      setIsSyncing(true);
      saveRemoteState(stateToSave)
        .then(() => setSyncError(""))
        .catch((err) => {
          console.error("Error guardando en la nube:", err);
          if (err?.code === "trial_expirado") {
            // Venció la prueba o el plan: no se guarda nada nuevo hasta activar
            // un plan. Lo ya guardado en la nube sigue intacto.
            refreshAccess();
            return;
          }
          if (err?.code === "guardado_sospechoso") {
            // El servidor rechazó el guardado a propósito porque parece un
            // vaciado accidental de todo el estado. NO deshabilitamos la nube
            // ni guardamos esta versión en localStorage — los datos reales
            // siguen intactos donde estaban, sin tocar.
            setSyncError(err.message || "Guardado bloqueado por seguridad — tus datos en la nube están a salvo. Recarga la página.");
            return;
          }
          setRemoteStorageEnabled(false);
          setSyncError("No se pudo guardar en la nube de forma segura. Usando almacenamiento local por ahora.");
          try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
          } catch (err2) {
            console.error("Error guardando en localStorage tras falla de AWS:", err2);
          }
        })
        .finally(() => setIsSyncing(false));
    } else {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
      } catch (err) {
        console.error("Error guardando en localStorage:", err);
      }
    }
  }, [ready, user, awsActive, isRestoringRemote, cloudReadyUserId, activeView, currency, movements, tasks, clients, contentItems, goals, homeTasks, taskTimeLogs, businessSettings, banks, annualBudget, homeBudget, homeDebts, homePayments, bizDebts, bizPayments, purpose, incomeSources, salesGoal, contactLog, groceryList, userPlan, premiumExpiresAt, userMode, profileSetup, brandProfile, systemTasks, maternalTasks, wellnessTasks, weekBlocks, appointments, weekMenu, homeRoutines, kidsSchedule, quickNotes, reminderTime, reminderEnabled, homeFocusOverride, familyMembers, usage, budgetCats, homeIncomeGoal, homeExpectedIncomes, calcReinvPct]);

  const expandAppts = (list, limitDays = 90) => {
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    const result = [];
    const tEnd = new Date(t0.getTime() + limitDays * 86400000);
    for (const appt of list) {
      if (!appt.recurrence || appt.recurrence === "none") { result.push(appt); continue; }
      let curr = new Date(appt.date + "T00:00:00");
      while (curr < t0) {
        if (appt.recurrence === "weekly")  curr.setDate(curr.getDate() + 7);
        else if (appt.recurrence === "monthly") curr.setMonth(curr.getMonth() + 1);
        else if (appt.recurrence === "yearly")  curr.setFullYear(curr.getFullYear() + 1);
        else { curr = new Date(tEnd.getTime() + 1); break; }
      }
      let count = 0;
      while (curr <= tEnd && count < 15) {
        result.push({ ...appt, date: curr.toISOString().slice(0,10), _origId: appt.id });
        count++;
        if (appt.recurrence === "weekly")  curr.setDate(curr.getDate() + 7);
        else if (appt.recurrence === "monthly") curr.setMonth(curr.getMonth() + 1);
        else if (appt.recurrence === "yearly")  curr.setFullYear(curr.getFullYear() + 1);
        else break;
      }
    }
    return result;
  };

  const addMovement = (event) => {
    event.preventDefault();
    const amount = Number(form.amount);
    const resolvedCategory = form.category === "Otro" ? form.categoryOther.trim() : form.category;
    const errs = {};
    if (!form.description.trim()) errs.description = "Escribe una descripción";
    if (!resolvedCategory)        errs.category    = "Selecciona o escribe la categoría";
    if (!amount || amount <= 0)   errs.amount      = "Ingresa un monto mayor a 0";
    if (Object.keys(errs).length) { setFormErrors(errs); return; }
    setFormErrors({});

    // Validar límite del plan
    if (movements.length >= currentLimits.movements) {
      setUpgradeReason(`Has alcanzado el límite de ${currentLimits.movements} movimientos de tu plan.`);
      setShowUpgradeModal(true);
      return;
    }

    const movementDate = form.date || getTodayInputValue();
    setMovements((current) => [{
      id: Date.now(),
      type: form.type,
      classification: form.classification,
      description: form.description.trim(),
      category: resolvedCategory,
      amount,
      bank: form.bank || banks[0] || "",
      date: movementDate,
      createdAt: timestampFromInputDate(movementDate),
      linkedBizDebtId: form.linkedBizDebtId || null
    }, ...current]);
    // Sincronizar abono con deuda del negocio vinculada
    if (form.type === "expense" && form.linkedBizDebtId) {
      setBizDebts(prev => prev.map(d => d.id === Number(form.linkedBizDebtId) ? { ...d, paid: Math.min(d.total, d.paid + amount) } : d));
    }
    setForm({
      type: form.type,
      classification: form.classification,
      description: "",
      category: "",
      categoryOther: "",
      amount: "",
      bank: form.bank || banks[0] || "",
      date: getTodayInputValue(),
      linkedBizDebtId: ""
    });
    setShowMovementModal(false);
  };

  const addClient = (event) => {
    event.preventDefault();
    const amount = Number(clientForm.amount);
    const errs = {};
    if (!clientForm.name.trim())    errs.name    = "Escribe el nombre del cliente";
    if (!clientForm.service.trim()) errs.service = "Escribe el servicio o producto";
    if (!amount || amount <= 0)     errs.amount  = "Ingresa un monto mayor a 0";
    if (Object.keys(errs).length) { setClientFormErrors(errs); return; }
    setClientFormErrors({});

    // Validar límite del plan
    if (clients.length >= currentLimits.clients) {
      setUpgradeReason(`Has alcanzado el límite de ${currentLimits.clients} clientes de tu plan.`);
      setShowUpgradeModal(true);
      return;
    }
    
    const contactDate = clientForm.lastContactDate || getTodayInputValue();
    const contactTimestamp = timestampFromInputDate(contactDate);
    const now = Date.now();
    setClients((current) => [{
      id: now,
      name: clientForm.name.trim(),
      service: clientForm.service.trim(),
      status: clientForm.status,
      amount,
      progressLog: clientForm.firstNote.trim() ? [{ id: now, date: contactDate, text: clientForm.firstNote.trim() }] : [],
      lastContact: contactTimestamp,
      lastContactDate: contactDate,
      source: clientForm.source === "Otra" ? clientForm.customSource.trim() || "Otra" : clientForm.source,
      phone: clientForm.phone.trim(),
      facturaEnviada: false,
      contratoEnviado: false,
      paymentType: clientForm.paymentType || "unico",
      paymentDay: clientForm.paymentType !== "unico" ? (Number(clientForm.paymentDay) || 1) : null,
      createdAt: now,
      updatedAt: now
    }, ...current]);
    setClientForm({ name: "", service: "", status: "Lead frio", amount: "", firstNote: "", source: "", customSource: "", phone: "", lastContactDate: getTodayInputValue(), paymentType: "unico", paymentDay: "" });
    setShowClientFormModal(false);
  };

  const addContent = (event) => {
    event.preventDefault();
    if (!contentForm.title.trim()) return;
    
    // Validar límite del plan
    if (contentItems.length >= currentLimits.content) {
      setUpgradeReason(`Has alcanzado el límite de ${currentLimits.content} contenidos de tu plan.`);
      setShowUpgradeModal(true);
      return;
    }
    
    const network = contentForm.network === "Otra" ? contentForm.customNetwork.trim() || "Otra" : contentForm.network;
    const now = Date.now();
    setContentItems((current) => [{ 
      id: now, 
      ...contentForm, 
      network, 
      title: contentForm.title.trim(), 
      hook: contentForm.hook.trim(), 
      createdAt: now 
    }, ...current]);
    setContentForm({ title: "", hook: "", format: "Reel", network: "Instagram", customNetwork: "", week: "Semana 1", status: "Idea", goal: "Vender", publishDate: "", responsable: "" });
    setShowContentForm(false);
  };

  const addContentFromIdea = (title, meta = {}) => {
    if (!title || !title.trim()) return { ok: false, message: "" };
    if (contentItems.length >= currentLimits.content) {
      return { ok: false, message: `Llegaste al límite de ${currentLimits.content} contenidos de tu plan.` };
    }
    const now = Date.now();
    const guion = meta.guion || "";
    setContentItems((current) => [{
      id: now,
      title: title.trim(),
      hook: "",
      format: meta.format || "Reel",
      network: meta.network || "Instagram",
      week: "Semana 1",
      status: meta.status || (guion.trim() ? "Por grabar" : "Idea"),
      goal: "Vender",
      publishDate: "",
      guion,
      caption: meta.caption || "",
      keywords: meta.keywords || "",
      responsable: meta.responsable || "",
      createdAt: now,
    }, ...current]);
    return { ok: true };
  };

  const addGoal = (event) => {
    event.preventDefault();
    const amount = Number(goalForm.amount);
    if (!goalForm.title.trim() || !amount) return;
    setGoals((current) => [{ id: Date.now(), ...goalForm, title: goalForm.title.trim(), amount }, ...current]);
    setGoalForm({ title: "", amount: "", period: "Mensual", status: "Activa" });
  };

  const blankHomeForm = { title: "", category: "Rutina", priority: "Normal", delegate: "", dueDate: "", recurrence: "none", duration: "" };

  const openEditHomeTask = (task) => {
    setEditingHomeTaskId(task.id);
    setHomeForm({
      title: task.title, category: task.category || "Rutina", priority: task.priority || "Normal",
      delegate: task.delegate || "", dueDate: task.dueDate || "", recurrence: task.recurrence || "none",
      duration: task.duration || "",
    });
    setHomeTaskError("");
    setShowTaskModal(true);
  };

  const addHomeTask = (event) => {
    event.preventDefault();
    if (!homeForm.title.trim()) { setHomeTaskError("Escribe un nombre para la tarea antes de agregar."); return; }
    setHomeTaskError("");

    // Validar límite del plan — solo aplica al crear, no al editar una que ya existe
    if (!editingHomeTaskId && homeTasks.length >= currentLimits.homeTasks) {
      setUpgradeReason(`Has alcanzado el límite de ${currentLimits.homeTasks} tareas del hogar de tu plan.`);
      setShowUpgradeModal(true);
      return;
    }

    const duration = Number(homeForm.duration) || HOME_CATEGORY_DURATION[homeForm.category] || DEFAULT_HOME_DURATION;
    const fields = {
      title: homeForm.title.trim(), category: homeForm.category, priority: homeForm.priority || "Normal",
      delegate: homeForm.delegate || "", dueDate: homeForm.dueDate || "", recurrence: homeForm.recurrence || "none", duration,
    };
    if (editingHomeTaskId) {
      setHomeTasks((current) => current.map((t) => (t.id === editingHomeTaskId ? { ...t, ...fields } : t)));
      setEditingHomeTaskId(null);
    } else {
      setHomeTasks((current) => [{ id: Date.now(), ...fields, done: false }, ...current]);
    }
    setHomeForm(blankHomeForm);
  };

  const blankTaskForm = { text: "", category: "Ventas y clientes", priority: "Normal", dueDate: "", recurrence: "none", duration: "" };

  const openEditTask = (task) => {
    setEditingTaskId(task.id);
    setTaskForm({
      text: task.text, category: task.category || "Ventas y clientes", priority: task.priority || "Normal",
      dueDate: task.dueDate || "", recurrence: task.recurrence || "none", duration: task.duration || "",
    });
    setShowBizTaskModal(true);
  };

  const addTask = (event) => {
    event.preventDefault();
    if (!taskForm.text.trim()) return;
    const duration = Number(taskForm.duration) || DEFAULT_BIZ_TASK_DURATION;
    const fields = {
      text: taskForm.text.trim(), category: taskForm.category || "Otro", priority: taskForm.priority || "Normal",
      dueDate: taskForm.dueDate || "", recurrence: taskForm.recurrence || "none", duration,
    };
    if (editingTaskId) {
      setTasks((current) => current.map((t) => (t.id === editingTaskId ? { ...t, ...fields } : t)));
      setEditingTaskId(null);
    } else {
      setTasks((current) => [{ id: Date.now(), ...fields, done: false }, ...current]);
    }
    setTaskForm(blankTaskForm);
    setShowBizTaskModal(false);
  };
  const deleteTask = (taskId) => setTasks((current) => current.filter((task) => task.id !== taskId));
  const taskUrgencyScore = (t) => {
    let score = 0;
    if (t.priority === "Importante") score += 100;
    else if (t.priority === "Sin afán") score -= 20;
    if (t.dueDate) {
      const days = Math.floor((timestampFromInputDate(t.dueDate) - Date.now()) / 86400000);
      if (days < 0) score += 80;
      else if (days === 0) score += 60;
      else if (days <= 3) score += 30;
      else if (days <= 7) score += 10;
    }
    return score;
  };

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    if (formErrors[field]) setFormErrors(e => ({ ...e, [field]: "" }));
  };
  const updateMovementType = (type) => setForm((current) => ({
    ...current,
    type,
    classification: type === "income" ? "Servicios" : "Gasto fijo",
    category: "",
    categoryOther: ""
  }));
  const updateMovementDate = (movementId, date) => {
    setMovements((current) => current.map((movement) => movement.id === movementId ? {
      ...movement,
      date,
      createdAt: timestampFromInputDate(date)
    } : movement));
  };
  const updateClientForm = (field, value) => {
    setClientForm((current) => ({ ...current, [field]: value }));
    if (clientFormErrors[field]) setClientFormErrors(e => ({ ...e, [field]: "" }));
  };
  const updateContentForm = (field, value) => setContentForm((current) => ({ ...current, [field]: value }));
  const updateGoalForm = (field, value) => setGoalForm((current) => ({ ...current, [field]: value }));
  const updateHomeForm = (field, value) => setHomeForm((current) => ({ ...current, [field]: value }));
  const updateTaskForm = (field, value) => setTaskForm((current) => ({ ...current, [field]: value }));
  const updatePurpose = (field, value) => setPurpose((current) => ({ ...current, [field]: value }));
  const updateBusinessSetting = (field, value) => {
    setBusinessSettings((current) => ({
      ...current,
      [field]: Math.max(0, Number(value) || 0)
    }));
  };
  const updateMonthlyIncomeGoal = (value) => {
    const monthly = Math.max(0, Number(value) || 0);
    setBusinessSettings((current) => ({
      ...current,
      monthlyGoal: monthly,
      weeklyGoal: Math.round(monthly / 4),
      dailyGoal: Math.round(monthly / 20)
    }));
  };
  // completedAt: se guarda al marcar hecha (y se limpia al desmarcar) para
  // poder mostrar "cuántas tareas se completaron hoy" sin importar si se
  // marcó desde este checkbox o desde el Pomodoro (ver completeFocusTask).
  const toggleTask = (taskId) => setTasks((current) => current.map((task) => (task.id === taskId ? { ...task, done: !task.done, completedAt: !task.done ? Date.now() : null } : task)));
  const toggleHomeTask = (taskId) => setHomeTasks((current) => current.map((task) => (task.id === taskId ? { ...task, done: !task.done, completedAt: !task.done ? Date.now() : null } : task)));
  const toggleHogarApptDone = (apptId, todayISO) => setAppointments((cur) => cur.map((a) => {
    if (a.id !== apptId) return a;
    const dates = a.doneApptDates || [];
    const isDone = dates.includes(todayISO);
    return { ...a, doneApptDates: isDone ? dates.filter(d => d !== todayISO) : [...dates, todayISO] };
  }));
  const updateAnnualBudget = (month, field, value) => {
    setAnnualBudget((current) => current.map((row) => {
      if (row.month !== month) return row;
      const nextValue = Math.max(0, Number(value) || 0);
      if (field === "income") {
        // Solo recalcular gastos si están en 0 o vacíos (no sobrescribir valores personalizados)
        const shouldRecalculateFixed = !row.fixedExpenses || row.fixedExpenses === 0;
        const shouldRecalculateVariable = !row.variableExpenses || row.variableExpenses === 0;
        return {
          ...row,
          income: nextValue,
          fixedExpenses: shouldRecalculateFixed ? Math.round(nextValue * 0.45) : row.fixedExpenses,
          variableExpenses: shouldRecalculateVariable ? Math.round(nextValue * 0.35) : row.variableExpenses
        };
      }
      return { ...row, [field]: nextValue };
    }));
  };
  const addBank = (event) => {
    event.preventDefault();
    const bank = newBank.trim();
    if (!bank || banks.includes(bank)) return;
    setBanks((current) => [...current, bank]);
    setNewBank("");
    setForm((current) => ({ ...current, bank }));
  };
  const removeBank = (bankToRemove) => {
    setBanks((current) => {
      const nextBanks = current.filter((bank) => bank !== bankToRemove);
      setForm((currentForm) => ({
        ...currentForm,
        bank: currentForm.bank === bankToRemove ? (nextBanks[0] || "") : currentForm.bank
      }));
      return nextBanks;
    });
  };
  const exportMovementsToExcel = () => {
    const headers = ["Fecha", "Tipo", "Clasificación", "Descripción", "Categoría", "Banco", "Monto"];
    const rows = sortedMovements.map((movement) => [
      inputDateFromValue(movement.date || movement.createdAt),
      movement.type === "income" ? "Ingreso" : "Gasto",
      movement.classification || "",
      movement.description,
      movement.category,
      movement.bank || "",
      movement.amount
    ]);
    const csvContent = [headers, ...rows].map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "movimientos.csv";
    link.click();
    URL.revokeObjectURL(url);
  };
  const exportMovementsToPdf = () => {
    window.print();
  };
  const addHomeBudgetItem = (event) => {
    event.preventDefault();
    const amount = Number(homeBudgetForm.amount);
    if (!homeBudgetForm.description.trim() && !amount) { setHomeBudgetError("Completa la descripción y el monto para registrar el movimiento."); return; }
    if (!homeBudgetForm.description.trim()) { setHomeBudgetError("Escribe una descripción para saber de qué es este movimiento."); return; }
    if (!amount) { setHomeBudgetError("Ingresa el monto. Puede ser 0 si no aplica."); return; }
    setHomeBudgetError("");
    const dueDate = homeBudgetForm.dueDate || getTodayInputValue();
    // Una "Deuda" sin vincular solo registra que existe la deuda, no un pago real —
    // no debe contar como gasto en la barra de presupuesto de la categoría (spentByCat
    // solo suma filas con catKey). Un abono a deuda vinculada sí es dinero que salió
    // de verdad, así que ese sí conserva su catKey.
    const isUnlinkedNewDebt = homeBudgetForm.type === "Deuda" && !homeBudgetForm.linkedDebtId;
    const catKeyToSave = !["Ingreso","Ahorro"].includes(homeBudgetForm.type) && !isUnlinkedNewDebt ? (homeBudgetForm.catKey || "hogar") : null;
    const antKind = homeBudgetForm.type === "Gasto hormiga" ? (homeBudgetForm.antKind || guessAntKind(homeBudgetForm.description) || "otros") : null;
    setHomeBudget((current) => [{ id: Date.now(), type: homeBudgetForm.type, description: homeBudgetForm.description.trim(), amount, dueDate, createdAt: timestampFromInputDate(dueDate), linkedDebtId: homeBudgetForm.linkedDebtId || null, catKey: catKeyToSave, antKind }, ...current]);
    // Sincronizar abono con deuda vinculada
    if (homeBudgetForm.linkedDebtId) {
      setHomeDebts(prev => prev.map(d => d.id === Number(homeBudgetForm.linkedDebtId) ? { ...d, paid: Math.min(d.total, d.paid + amount) } : d));
    }
    setHomeBudgetForm({ type: "Gasto variable", description: "", amount: "", dueDate: getTodayInputValue(), linkedDebtId: "", catKey: "hogar", antKind: "" });
    setShowBudgetModal(false);
  };
  // ── Confirmar un movimiento detectado por correo (ver src/tools/movements-sync) ──
  // La IA solo propone; esto es lo único que efectivamente crea el movimiento,
  // y solo se llama cuando la usuaria lo confirma a mano en la bandeja de revisión.
  // Fila de Hogar a partir de un movimiento del correo (lo usan la bandeja y la entrada automática).
  // Datos para el botón "Ver correo" (ver emailLink en financeHelpers).
  const emailOrigin = (item) => ({
    emailMsgId: item.messageId || null, emailBox: item.mailbox || null, emailSubject: item.emailSubject || null,
    ...(item.note ? { note: String(item.note).slice(0, 140) } : {}),
  });
  const homeRowFromEmail = (item, id) => {
    const dueDate = item.date || getTodayInputValue();
    const description = item.description || "Movimiento detectado por correo";
    const isIncome = item.type === "income";
    const antKind = isIncome ? null
      : ANT_KIND_KEYS.includes(item.antKind) ? item.antKind
      : item.isAnt === false ? null : (item.isAnt ? "otros" : guessAntKind(description));
    // Acepta también las categorías propias que ella creó (si la eligió en la bandeja).
    const catKey = isIncome ? null : ((BUDGET_CATS_DEFAULT.some(c => c.key === item.category) || budgetCats.some(c => c.key === item.category)) ? item.category : guessCatKey(description));
    return {
      id, type: isIncome ? "Ingreso" : antKind ? "Gasto hormiga" : "Gasto variable", description,
      amount: Number(item.amount) || 0, dueDate, createdAt: timestampFromInputDate(dueDate),
      linkedDebtId: null, catKey, antKind, source: "correo", emailRef: item.item_id || null, bank: item.bankDomain || null,
      ...emailOrigin(item),
    };
  };
  // Movimiento del negocio a partir de un correo del banco.
  const bizMovementFromEmail = (item, id) => {
    const date = item.date || getTodayInputValue();
    return {
      id, type: item.type === "income" ? "income" : "expense",
      classification: item.type === "income" ? "Servicios" : "Gasto variable",
      description: item.description || "Movimiento detectado por correo", category: "Otro",
      amount: Number(item.amount) || 0, bank: item.bankDomain || "Sincronizado por correo", date,
      createdAt: timestampFromInputDate(date), linkedBizDebtId: null,
      source: "correo", emailRef: item.item_id || null, ...emailOrigin(item),
    };
  };
  // target (opcional): { debtId } si es el abono de una deuda, { paymentId } si es un pago fijo.
  const confirmPendingToHome = (item, target = null) => {
    if (item.item_id && homeBudgetRef.current.some(r => r.emailRef === item.item_id)) return true; // ya estaba
    const row = homeRowFromEmail(item, Date.now());
    setHomeBudget((current) => [row, ...current]);
    // Las actualizaciones se aplican en orden: la conexión encuentra la fila recién agregada.
    if (target) linkHomeRow(row, target);
    return true;
  };
  // Movimientos dictados a Abi, ya revisados por la usuaria en VoiceMoneyModal.
  // Incluye deudas nuevas (van a Mis deudas) y abonos (movimiento + baja lo que falta de esa deuda).
  const confirmVoiceMoneyItems = (items) => {
    const base = Date.now();
    const rows = [];
    const newDebts = [];
    const abonos = {}; // debtId -> monto
    items.forEach((it, i) => {
      const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(it.date || "") ? it.date : getTodayInputValue();
      const amount = Number(it.amount) || 0;
      const createdAt = timestampFromInputDate(dueDate);
      if (it.type === "debt_new") {
        newDebts.push({
          id: base + i, name: (it.debtName || it.description || "Deuda").trim(), total: amount, paid: 0,
          monthlyPayment: Number(it.monthlyPayment) || 0, rate: 0, payDay: null,
          installments: Number(it.installments) || null, source: "voz", createdAt,
        });
        return;
      }
      const debt = it.type === "debt_payment" ? homeDebts.find(d => String(d.id) === String(it.debtId)) : null;
      if (debt) {
        abonos[debt.id] = (abonos[debt.id] || 0) + amount;
        rows.push({ id: base + i, type: "Deuda", description: (it.description || `Abono ${debt.name}`).trim(), amount,
          dueDate, createdAt, linkedDebtId: debt.id, catKey: "hogar", antKind: null, source: "voz" });
        return;
      }
      const isIncome = it.type === "income";
      const description = (it.description || (isIncome ? "Ingreso" : it.type === "debt_payment" ? `Abono ${it.debtName || "deuda"}` : "Gasto")).trim();
      rows.push({
        id: base + i, type: isIncome ? "Ingreso" : it.antKind ? "Gasto hormiga" : "Gasto variable",
        description, amount, dueDate, createdAt, linkedDebtId: null,
        catKey: isIncome ? null : (it.catKey || "hogar"), antKind: isIncome ? null : (it.antKind || null), source: "voz",
        method: it.method || null,
      });
    });
    if (rows.length) setHomeBudget((current) => [...rows, ...current]);
    if (newDebts.length) setHomeDebts((current) => [...newDebts, ...current]);
    if (Object.keys(abonos).length) {
      setHomeDebts((current) => current.map(d => abonos[d.id] ? { ...d, paid: Math.min(d.total, (Number(d.paid) || 0) + abonos[d.id]) } : d));
    }
  };

  // ── Correo conectado: lo firmado por un banco de confianza entra solo ──
  // Si se parece a algo que ella ya dictó o escribió, no se agrega: queda en
  // la bandeja preguntando "¿Es el mismo?" (no contamos dos veces).
  const homeBudgetRef = useRef(homeBudget);
  useEffect(() => { homeBudgetRef.current = homeBudget; }, [homeBudget]);
  const movementsRef = useRef(movements);
  useEffect(() => { movementsRef.current = movements; }, [movements]);
  const bizLimitRef = useRef(currentLimits.movements);
  useEffect(() => { bizLimitRef.current = currentLimits.movements; }, [currentLimits.movements]);
  // Para comparar con findSimilarMovement (que mira dueDate), los del negocio usan "date".
  const bizAsRows = (list) => list.map(m => ({ ...m, dueDate: m.date, source: m.source || (m.emailRef ? "correo" : "manual") }));
  const autoApplyEmailItems = useCallback((items) => {
    const existing = homeBudgetRef.current;
    const existingBiz = movementsRef.current;
    const applied = [];
    const duplicates = {};
    const newRows = [];
    const newBiz = [];
    const base = Date.now();
    items.forEach((item, i) => {
      const candidate = { type: item.type, amount: item.amount, date: item.date || getTodayInputValue() };
      // Banco marcado "del negocio": va a Finanzas de la empresa; los demás, a Hogar.
      if (item.destination === "business") {
        if (existingBiz.some(m => m.emailRef === item.item_id)) { applied.push(item.item_id); return; }
        const dup = findSimilarMovement(bizAsRows([...existingBiz, ...newBiz]), candidate);
        if (dup) { duplicates[item.item_id] = { description: dup.description, amount: dup.amount, source: dup.source }; return; }
        if (existingBiz.length + newBiz.length >= bizLimitRef.current) return; // límite del plan: queda por revisar
        newBiz.push(bizMovementFromEmail(item, base + i));
        applied.push(item.item_id);
        return;
      }
      if (existing.some(r => r.emailRef === item.item_id)) { applied.push(item.item_id); return; }
      const dup = findSimilarMovement([...existing, ...newRows], candidate);
      if (dup) { duplicates[item.item_id] = { description: dup.description, amount: dup.amount, source: dup.source || "manual" }; return; }
      newRows.push(homeRowFromEmail(item, base + i));
      applied.push(item.item_id);
    });
    if (newRows.length) {
      homeBudgetRef.current = [...newRows, ...existing];
      setHomeBudget((current) => [...newRows, ...current]);
    }
    if (newBiz.length) {
      movementsRef.current = [...newBiz, ...existingBiz];
      setMovements((current) => [...newBiz, ...current]);
    }
    return { applied, duplicates };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const findDuplicateForEmail = useCallback((item) => {
    const candidate = { type: item.type, amount: item.amount, date: item.date || getTodayInputValue() };
    const dup = findSimilarMovement([...homeBudgetRef.current, ...bizAsRows(movementsRef.current)], candidate);
    return dup ? { description: dup.description, amount: dup.amount, source: dup.source || "manual" } : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const emailSync = useEmailSync({
    enabled: !!user && awsActive && serverAccess?.status !== undefined && (serverAccess.status !== "expired" || serverAccess.enforced === false),
    onAutoApply: autoApplyEmailItems,
    findDuplicate: findDuplicateForEmail,
  });
  const [emailToast, setEmailToast] = useState(null); // { ids: [emailRef], count }
  useEffect(() => {
    if (!emailSync.lastAuto.length) return undefined;
    setEmailToast({ ids: emailSync.lastAuto.map(p => p.item_id), count: emailSync.lastAuto.length });
    emailSync.clearLastAuto();
    const t = setTimeout(() => setEmailToast(null), 9000);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emailSync.lastAuto]);
  const undoEmailToast = () => {
    if (!emailToast) return;
    const ids = new Set(emailToast.ids);
    setHomeBudget((current) => current.filter(r => !ids.has(r.emailRef)));
    setMovements((current) => current.filter(m => !ids.has(m.emailRef)));
    setEmailToast(null);
  };
  // Para el dictado: ¿ya hay algo parecido registrado (sobre todo, del correo)?
  const findDuplicateForVoice = (candidate) => findSimilarMovement(homeBudgetRef.current, candidate);
  // ── Movimientos conectados con deudas y pagos fijos ──
  // Un gasto puede ser el abono de una deuda (suma a lo pagado) o un pago fijo del mes
  // (lo marca pagado). Al quitar la conexión o borrar el movimiento, se deshace.
  // force: al cambiar la conexión a mano también se deshace un abono viejo (hecho con "Abonar").
  // Al borrar, solo se deshace lo conectado desde aquí, para no mover deudas viejas sin querer.
  const undoRowLink = (row, force = false) => {
    if (row.linkedDebtId && (row.linkedByEdit || force)) {
      setHomeDebts((prev) => prev.map((d) => d.id === row.linkedDebtId ? { ...d, paid: Math.max(0, (Number(d.paid) || 0) - (Number(row.amount) || 0)) } : d));
    }
    if (row.linkedPaymentId) {
      const m = monthOf(row);
      const occ = row.linkedOcc ?? 0;
      const others = homeBudgetRef.current.some((r) => r.id !== row.id && r.linkedPaymentId === row.linkedPaymentId && (r.linkedOcc ?? 0) === occ && monthOf(r) === m);
      if (!others) setHomePayments((prev) => prev.map((x) => x.id === row.linkedPaymentId ? setOccurrencePaid(x, m, occ, false) : x));
    }
  };
  // target: { debtId } | { paymentId } | null (gasto normal)
  const linkHomeRow = (row, target) => {
    if (row.linkedDebtId || row.linkedPaymentId) undoRowLink(row, true);
    let patch = { linkedDebtId: null, linkedPaymentId: null, linkedByEdit: false };
    if (target?.debtId) {
      const debt = homeDebts.find((d) => d.id === target.debtId);
      if (!debt) return;
      patch = { type: "Deuda", linkedDebtId: debt.id, linkedPaymentId: null, linkedByEdit: true, catKey: "hogar", antKind: null };
      setHomeDebts((prev) => prev.map((d) => d.id === debt.id ? { ...d, paid: Math.min(Number(d.total) || 0, (Number(d.paid) || 0) + (Number(row.amount) || 0)) } : d));
    } else if (target?.paymentId) {
      const pay = homePayments.find((x) => x.id === target.paymentId);
      if (!pay) return;
      // ¿Cuál de las veces del mes es? La que falta pagar más cercana a la fecha del gasto.
      const m0 = monthOf(row);
      const rowDay = Number((row.dueDate || "").slice(8, 10)) || 1;
      const occs = paymentOccurrences(pay, m0);
      const pool = occs.filter((o) => !isOccurrencePaid(pay, m0, o.idx));
      const occ = (pool.length ? pool : occs).reduce((best, o) => Math.abs(o.day - rowDay) < Math.abs(best.day - rowDay) ? o : best).idx;
      patch = { type: "Gasto fijo", linkedPaymentId: pay.id, linkedOcc: occ, linkedDebtId: null, linkedByEdit: false, catKey: pay.catKey || "hogar", antKind: null };
      setHomePayments((prev) => prev.map((x) => x.id === pay.id ? setOccurrencePaid(x, m0, occ, true) : x));
    } else if (row.type === "Deuda" || row.linkedPaymentId) {
      patch.type = "Gasto variable";
      patch.catKey = row.catKey || "hogar";
    }
    const m = monthOf(row);
    setHomeBudget((prev) => prev
      // Si ese pago fijo ya tenía su movimiento creado solo, este lo reemplaza (no contar doble).
      .filter((x) => !(target?.paymentId && x.id !== row.id && x.source === "pago-fijo" && x.linkedPaymentId === target.paymentId && (x.linkedOcc ?? 0) === patch.linkedOcc && monthOf(x) === m))
      .map((x) => x.id === row.id ? { ...x, ...patch } : x));
  };
  // Marcar un pago fijo como pagado crea su movimiento (antes había que anotarlo aparte).
  // occ = cuál de las veces del mes (un quincenal tiene dos). Si ya hay un movimiento
  // conectado a esa vez (p. ej. llegó del correo), no se duplica.
  const togglePaidPayment = (p, monthKey, occ = 0) => {
    if (!p) return;
    const sameOcc = (r) => r.linkedPaymentId === p.id && (r.linkedOcc ?? 0) === occ && monthOf(r) === monthKey;
    if (isOccurrencePaid(p, monthKey, occ)) {
      setHomePayments((prev) => prev.map((x) => x.id === p.id ? setOccurrencePaid(x, monthKey, occ, false) : x));
      // El que se creó solo se borra; uno del correo se queda como gasto normal.
      setHomeBudget((prev) => prev
        .filter((r) => !(sameOcc(r) && r.source === "pago-fijo"))
        .map((r) => sameOcc(r) ? { ...r, linkedPaymentId: null, linkedOcc: null, type: "Gasto variable" } : r));
      return;
    }
    setHomePayments((prev) => prev.map((x) => x.id === p.id ? setOccurrencePaid(x, monthKey, occ, true) : x));
    if (homeBudget.some(sameOcc)) return;
    const today = getTodayInputValue();
    const occDay = paymentOccurrences(p, monthKey).find((o) => o.idx === occ)?.day || 1;
    const dueDate = today.slice(0, 7) === monthKey ? today : `${monthKey}-${String(occDay).padStart(2, "0")}`;
    setHomeBudget((prev) => [{
      id: Date.now(), type: "Gasto fijo", description: p.name, amount: Number(p.amount) || 0, dueDate,
      createdAt: timestampFromInputDate(dueDate), linkedDebtId: null, linkedPaymentId: p.id, linkedOcc: occ,
      catKey: p.catKey || "hogar", antKind: null, source: "pago-fijo",
    }, ...prev]);
  };
  const openEditPayment = (p) => {
    if (!p) return;
    setPaymentForm({ name: p.name || "", amount: String(p.amount || ""), dayOfMonth: String(p.dayOfMonth || ""), catKey: p.catKey || "hogar",
      frequency: payFreq(p), day2: p.day2 ? String(p.day2) : "", essential: typeof p.essential === "boolean" ? p.essential : null, startMonth: p.startMonth || "" });
    setPaymentModal({ type: "home", item: p });
  };

  const deleteHomeBudgetItem = (item) => {
    if (!window.confirm(`¿Eliminar "${item.description}" (${money.format(item.amount)})?`)) return;
    undoRowLink(item);
    setHomeBudget((current) => current.filter((x) => x.id !== item.id));
  };
  const confirmPendingToBusiness = (item) => {
    if (item.item_id && movementsRef.current.some(m => m.emailRef === item.item_id)) return true; // ya estaba
    if (movements.length >= currentLimits.movements) {
      setUpgradeReason(`Has alcanzado el límite de ${currentLimits.movements} movimientos de tu plan.`);
      setShowUpgradeModal(true);
      return false;
    }
    const row = bizMovementFromEmail(item, Date.now());
    movementsRef.current = [row, ...movementsRef.current];
    setMovements((current) => [row, ...current]);
    return true;
  };

  const updateHomeBudgetDate = (itemId, dueDate) => {
    setHomeBudget((current) => current.map((item) => item.id === itemId ? { ...item, dueDate, createdAt: timestampFromInputDate(dueDate) } : item));
  };
  const moveClientStatus = (clientId, status) => {
    setClients((current) => current.map((client) => client.id === clientId ? { ...client, status, updatedAt: Date.now() } : client));
  };
  const logContact = (clientId, clientName) => {
    const today = getTodayInputValue();
    setContactLog((prev) => ({ ...prev, [Date.now()]: { clientId, clientName, date: today } }));
    setClients((c) => c.map((cl) => cl.id === clientId ? { ...cl, lastContact: timestampFromInputDate(today), lastContactDate: today, updatedAt: Date.now() } : cl));
  };
  const weekStart = (() => { const d = new Date(); d.setDate(d.getDate() - (d.getDay() === 0 ? 6 : d.getDay() - 1)); d.setHours(0,0,0,0); return d.getTime(); })();
  const contactsThisWeek = Object.values(contactLog).filter((e) => timestampFromInputDate(e.date) >= weekStart).length;

  const [followupSuggestions, setFollowupSuggestions] = useState({});
  const suggestFollowup = async (client) => {
    setFollowupSuggestions((prev) => ({ ...prev, [client.id]: { loading: true } }));
    const diasSinContacto = client.lastContact ? Math.floor((Date.now() - client.lastContact) / 86400000) : null;
    const notasRecientes = getProgressLog(client).slice(-3).map((e) => `${e.date}: ${e.text}`).join(" | ");
    const res = await callGemini("followup", {
      nombre: client.name,
      negocio: client.service,
      etapa: client.status,
      diasSinContacto,
      notas: notasRecientes,
    });
    if (res?.error === "rate_limit") { setFollowupSuggestions((p) => ({ ...p, [client.id]: { error: "Muchas solicitudes en este momento. Intenta en 1 minuto." } })); return; }
    if (res?.error === "limite_alcanzado") { setFollowupSuggestions((p) => ({ ...p, [client.id]: { error: "Llegaste al límite de generaciones IA del mes." } })); return; }
    if (res?.error === "No autorizada" || res?.error?.includes("autent")) { setFollowupSuggestions((p) => ({ ...p, [client.id]: { error: "Inicia sesión para usar la IA." } })); return; }
    if (res?.error) { setFollowupSuggestions((p) => ({ ...p, [client.id]: { error: "No se pudo generar el mensaje. Intenta de nuevo." } })); return; }
    setFollowupSuggestions((p) => ({ ...p, [client.id]: { message: res.result?.mensaje || "" } }));
  };
  const updateContentStatus = (contentId, status) => {
    setContentItems((current) => current.map((item) => item.id === contentId ? { ...item, status } : item));
  };
  // Migrate legacy status schemes (6-status y 3-status) al flujo actual de 5 columnas
  const migrateContentStatus = (s) => {
    if (s === "Por hacer" || s === "Guion hecho" || s === "Pendiente") return "Idea";
    if (s === "Grabacion" || s === "En proceso") return "Por grabar";
    if (s === "Edicion") return "Por editar";
    if (s === "Programado") return "Por publicar";
    return s; // "Publicado" y los nuevos estados quedan igual
  };
  // Run migration once when contentItems load with legacy statuses
  useEffect(() => {
    const LEGACY = new Set(["Por hacer","Guion hecho","Pendiente","Grabacion","En proceso","Edicion","Programado"]);
    if (contentItems.some(i => LEGACY.has(i.status))) {
      setContentItems(c => c.map(i => LEGACY.has(i.status) ? { ...i, status: migrateContentStatus(i.status) } : i));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const updateContentField = (contentId, field, value) => {
    setContentItems((current) => current.map((item) => item.id === contentId ? { ...item, [field]: value } : item));
  };
  // Si se escribe un guión en una pieza que aún es Idea, avanza sola a "Por grabar"
  const updateContentGuion = (contentId, value, caption) => {
    setContentItems((current) => current.map((item) => item.id === contentId
      ? { ...item, guion: value, status: (item.status === "Idea" && value.trim()) ? "Por grabar" : item.status, ...(caption !== undefined ? { caption } : {}) }
      : item));
  };
  // Se usa al terminar el teleprompter y marcar "sí lo grabé" — pasa directo
  // a "Por editar", sin importar en qué columna estaba antes.
  const markContentRecorded = (contentId, guionText) => {
    setContentItems((current) => current.map((item) => item.id === contentId
      ? { ...item, guion: guionText, status: "Por editar" }
      : item));
  };
  const updateContentCaption = (contentId, value) => {
    setContentItems((current) => current.map((item) => item.id === contentId ? { ...item, caption: value } : item));
  };
  const addProgressEntry = (clientId, text) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setClients((current) => current.map((client) => {
      if (client.id !== clientId) return client;
      const log = getProgressLog(client);
      return { ...client, progressLog: [...log, { id: Date.now(), date: getTodayInputValue(), text: trimmed }], updatedAt: Date.now() };
    }));
  };
  const toggleClientFlag = (clientId, field) => {
    setClients((current) => current.map((client) => client.id === clientId ? { ...client, [field]: !client[field] } : client));
  };
  const updateClientField = (clientId, field, value) => {
    setClients((current) => current.map((client) => client.id === clientId ? { ...client, [field]: value } : client));
  };
  const updateClientLastContact = (clientId, date) => {
    setClients((current) => current.map((client) => client.id === clientId ? {
      ...client,
      lastContactDate: date,
      lastContact: timestampFromInputDate(date),
      updatedAt: Date.now()
    } : client));
  };
  const toggleFamilyDay = (day) => {
    setPurpose((current) => ({
      ...current,
      familyDays: { ...(current.familyDays || {}), [day]: !current.familyDays?.[day] }
    }));
  };

  const handleProfilePhotoChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) { setProfilePhotoError("Selecciona un archivo de imagen."); return; }
    if (file.size > 8 * 1024 * 1024) { setProfilePhotoError("La imagen es muy pesada (máx. 8MB)."); return; }
    setProfilePhotoError("");
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 240;
        const canvas = document.createElement("canvas");
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext("2d");
        const scale = Math.max(size / img.width, size / img.height);
        const sw = size / scale, sh = size / scale;
        const sx = (img.width - sw) / 2, sy = (img.height - sh) / 2;
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);
        setProfileForm((c) => ({ ...c, photo: canvas.toDataURL("image/jpeg", 0.85) }));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };
  const saveProfile = (e) => {
    e.preventDefault();
    const monthly = Math.max(0, Number(profileForm.monthlyGoalSetup) || 0);
    const setup = { ...profileForm, monthlyGoalSetup: monthly, completedAt: Date.now() };
    setProfileSetup(setup);
    if (monthly > 0) {
      setBusinessSettings((c) => ({
        ...c,
        monthlyGoal: monthly,
        weeklyGoal: Math.round(monthly / 4),
        dailyGoal: Math.round(monthly / 20)
      }));
    }
    setShowProfileModal(false); window.localStorage.setItem('profile-modal-done', 'true'); setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 4000);
  };

  const menu = useMemo(() => {
    if (!userMode || userMode === "ambas") return ALL_MENU_ITEMS;
    if (userMode === "mama") return ALL_MENU_ITEMS.filter(i => MENU_MAMA.includes(i.id));
    return ALL_MENU_ITEMS.filter(i => MENU_EMPRENDEDORA.includes(i.id));
  }, [userMode]);

  // Studio/Facturas ya no están en ALL_MENU_ITEMS (viven como botones en
  // Mini Apps), pero activeView sí puede tomar esos valores — sin esto la
  // etiqueta de la vista activa mostraba "Inicio" por error al entrar ahí.
  const EXTRA_VIEW_LABELS = { studio: "Studio ✦", invoicing: "Cotizaciones ✦" };
  const activeLabel = menu.find((item) => item.id === activeView)?.label || EXTRA_VIEW_LABELS[activeView] || "Inicio";

  const selectUserMode = (mode) => {
    setUserMode(mode);
    // Sin trial — el plan free da acceso básico hasta que se suscribe
  };

  // Rutas públicas — sin autenticación, antes de cualquier chequeo de sesión.
  // "/plan-de-negocio" se mantiene como alias por si ya quedó compartido en
  // algún lado — la URL nueva para lead magnets es "/businessplan".
  // Quitamos la barra final antes de comparar: Amplify/CloudFront redirige
  // "/editor" → "/editor/" (301), y sin esto la comparación exacta nunca
  // coincidía y la app caía de vuelta al dashboard normal.
  const cleanPath = window.location.pathname.replace(/\/$/, "");
  if (cleanPath === "/businessplan" || cleanPath === "/plan-de-negocio") return <PlanBuilder />;
  if (cleanPath === "/editor") return <SilenceCutter />;
  if (cleanPath === "/consultoria") return <Consultoria />;
  if (cleanPath === "/visionboard") return <VisionBoard />;
  if (cleanPath === "/clase" || cleanPath === "/video") {
    return (
      <ClaseVSL
        onLogin={() => { setAuthMode("login"); setPreAuthView("auth"); }}
        onSignup={() => { setAuthMode("signup"); setPreAuthView("auth"); }}
        onTerminos={() => setPreAuthView("terminos")}
        onPrivacidad={() => setPreAuthView("privacidad")}
        prices={PLAN_PRICES}
        hotmartLinks={HOTMART_LINKS}
        hotmartLinksYear={HOTMART_LINKS_YEAR}
        startAtVideo={cleanPath === "/video"}
      />
    );
  }
  if (cleanPath === "/gracias" && (user || preAuthView === "landing")) {
    return (
      <ThankYou
        isLoggedIn={!!user}
        onCreateAccount={() => { setAuthMode("signup"); setPreAuthView("auth"); }}
        onLogin={() => { setAuthMode("login"); setPreAuthView("auth"); }}
        onGoToApp={() => { window.location.href = "/"; }}
      />
    );
  }

  if (!ready || isRestoringRemote) {
    return (
      <div className="auth-shell">
        <div className="splash-inner">
          <div className="splash-logo-breathe">
            <Logo width={200} className="splash-logo-enter" />
          </div>
          <div className="splash-spinner" />
          <p className="splash-hint">
            {isRestoringRemote ? "Sincronizando tu información segura..." : "Preparando tu espacio..."}
          </p>
        </div>
      </div>
    );
  }

  // ── Prueba o plan vencido: pantalla de planes ──
  // Lo decide SOLO el servidor (get-access). Si la consulta falla, no se
  // bloquea: preferimos no dejar por fuera a una clienta que sí pagó (las
  // Lambdas igual responden 402 a quien no tenga acceso).
  // Las mini apps gratis (/visionboard, /businessplan…) son rutas propias de
  // arriba y no pasan por aquí.
  if (user && awsActive && serverAccess?.status === "expired" && serverAccess.enforced !== false) {
    return (
      <AccessLock
        access={serverAccess}
        firstName={profileSetup?.name ? profileSetup.name.split(" ")[0] : ""}
        renderPlans={renderPricing}
        onUnlocked={() => refreshAccess()}
        onSignOut={signOut}
        onExportCsv={exportMovementsToExcel}
        onDeleteAccount={deleteMyAccount}
      />
    );
  }

  if (activeView === "studio") {
    return (
      <>
        <TrialBanner access={serverAccess} onActivate={() => setActiveView("pricing")} />
        <Studio onBack={() => setActiveView("dashboard")} brandProfile={brandProfile} onSaveBrandProfile={(data) => { setBrandProfile(data); setBrandForm(data); }} callGemini={callGemini} plan={effectivePlan} onAddToContent={addContentFromIdea} onUpdateContentGuion={updateContentGuion} onMarkRecorded={markContentRecorded} contentBoard={renderContent} />
        {confirmModal && (
          <div className="confirm-overlay" onClick={() => setConfirmModal(null)}>
            <div className="confirm-modal" onClick={e => e.stopPropagation()}>
              <div className="confirm-icon">{confirmModal.danger ? "⚠️" : "🗑️"}</div>
              <p className="confirm-msg">{confirmModal.msg}</p>
              <div className="confirm-actions">
                <button className="confirm-cancel" onClick={() => setConfirmModal(null)}>Cancelar</button>
                <button className={confirmModal.danger ? "confirm-ok confirm-ok--danger" : "confirm-ok"}
                  onClick={() => { confirmModal.onConfirm(); setConfirmModal(null); }}>
                  {confirmModal.danger ? "Sí, eliminar" : "Eliminar"}
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  if (activeView === "invoicing") {
    return (
      <>
        <TrialBanner access={serverAccess} onActivate={() => setActiveView("pricing")} />
        <InvoicingTool
          onBack={() => setActiveView("dashboard")}
          clients={clients}
          currency={currency}
          money={money}
          profileSetup={profileSetup}
        />
      </>
    );
  }

  if (!user && awsActive) {
    if (preAuthView === "landing") {
      return (
        <Landing
          onLogin={() => { setAuthMode("login"); setPreAuthView("auth"); }}
          onSignup={() => { setAuthMode("signup"); setPreAuthView("auth"); }}
          onTerminos={() => setPreAuthView("terminos")}
          onPrivacidad={() => setPreAuthView("privacidad")}
          prices={PLAN_PRICES}
          hotmartLinks={HOTMART_LINKS}
          hotmartLinksYear={HOTMART_LINKS_YEAR}
        />
      );
    }
    if (preAuthView === "terminos") {
      return <Legal documentoInicial="terminos" onVolver={() => setPreAuthView("landing")} />;
    }
    if (preAuthView === "privacidad") {
      return <Legal documentoInicial="privacidad" onVolver={() => setPreAuthView("landing")} />;
    }
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <div className="auth-card-top">
            <button type="button" className="auth-back-btn" onClick={() => setPreAuthView("landing")}>← Inicio</button>
            <div className="auth-logo-center"><Logo width={180} /></div>
          </div>
          
          {confirmMode ? (
            <form className="auth-form" onSubmit={handleConfirmCode}>
              <h3>Confirmación requerida</h3>
              <p>Ingresa el código de 6 dígitos que enviamos a {authEmail}</p>
              <label>
                Código de verificación
                <input type="text" placeholder="000000" value={confirmCode} onChange={(e) => setConfirmCode(e.target.value.replace(/[^0-9]/g, ''))} required maxLength={6} style={{letterSpacing:"4px",fontSize:"20px",textAlign:"center"}} autoFocus />
              </label>
              {authError && <p className="auth-error"><span>⚠️</span><span>{authError}</span></p>}
              <button type="submit" className="auth-button" disabled={authLoading}>Verificar</button>
              <button type="button" className="auth-switch" onClick={() => { setConfirmMode(false); setConfirmCode(""); setAuthError(""); }}>← Volver</button>
            </form>
          ) : resetPassword ? (
            <form className="auth-form" onSubmit={handleResetPassword}>
              <h3>Restablecer contraseña</h3>
              <p>Ingresa el código y tu nueva contraseña</p>
              <label>
                Código de verificación
                <input type="text" placeholder="000000" value={resetCode} onChange={(e) => setResetCode(e.target.value.replace(/[^0-9]/g, ''))} required maxLength={6} style={{letterSpacing:"4px",fontSize:"20px",textAlign:"center"}} />
              </label>
              <label>
                Nueva contraseña
                <div className="auth-pw-field">
                  <input type={showAuthPassword?"text":"password"} value={resetNewPassword} onChange={(e) => setResetNewPassword(e.target.value)} required minLength={8} />
                  <button type="button" className="auth-pw-toggle" tabIndex={-1} onClick={() => setShowAuthPassword(v => !v)} title={showAuthPassword ? "Ocultar contraseña" : "Mostrar contraseña"}>
                    {showAuthPassword ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg> : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>}
                  </button>
                </div>
              </label>
              {resetNewPassword && (
                <div className="auth-pw-requirements">
                  {getPasswordChecks(resetNewPassword).map((c) => (
                    <span key={c.key} className={`auth-pw-req${c.ok ? " auth-pw-req--ok" : ""}`}>{c.ok ? "✓" : "○"} {c.label}</span>
                  ))}
                </div>
              )}
              {authError && <p className="auth-error"><span>⚠️</span><span>{authError}</span></p>}
              <button type="submit" className="auth-button" disabled={authLoading}>Actualizar</button>
              <button type="button" className="auth-switch" onClick={() => { setResetPassword(false); setAuthError(""); }}>← Volver</button>
            </form>
          ) : (
            <form className="auth-form" onSubmit={handleAuthSubmit}>
              <div className="auth-form-header">
                <h2 className="auth-form-title">{authMode === "login" ? "Bienvenida de vuelta" : "Crea tu cuenta"}</h2>
                {authMode === "signup" && <p className="auth-trial-note">🌸 7 días gratis · sin tarjeta</p>}
              </div>
              {authMode === "signup" && (
                <label>
                  Tu nombre
                  <input type="text" placeholder="¿Cómo te llamamos?" value={authName} onChange={(event) => setAuthName(event.target.value)} required />
                </label>
              )}
              {authMode === "signup" && (
                <label>
                  WhatsApp <span style={{ fontWeight: 400, opacity: 0.6, fontSize: '0.85em' }}>(opcional)</span>
                  <input type="tel" placeholder="+57 300 000 0000" value={authWhatsapp} onChange={(event) => setAuthWhatsapp(event.target.value)} />
                </label>
              )}
              <label>
                Correo electrónico
                <input type="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} placeholder="tu@email.com" required />
              </label>
              <label>
                Contraseña
                <div className="auth-pw-field">
                  <input type={showAuthPassword?"text":"password"} value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} required minLength={8} />
                  <button type="button" className="auth-pw-toggle" tabIndex={-1} onClick={() => setShowAuthPassword(v => !v)} title={showAuthPassword ? "Ocultar contraseña" : "Mostrar contraseña"}>
                    {showAuthPassword ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg> : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>}
                  </button>
                </div>
              </label>
              {authMode === "signup" && authPassword && (
                <div className="auth-pw-requirements">
                  {getPasswordChecks(authPassword).map((c) => (
                    <span key={c.key} className={`auth-pw-req${c.ok ? " auth-pw-req--ok" : ""}`}>{c.ok ? "✓" : "○"} {c.label}</span>
                  ))}
                </div>
              )}
              {authMode === "signup" && (
                <label>
                  Confirmar contraseña
                  <div className="auth-pw-field">
                    <input type={showAuthPasswordConfirm?"text":"password"} value={authPasswordConfirm} onChange={(event) => setAuthPasswordConfirm(event.target.value)} required minLength={8} />
                    <button type="button" className="auth-pw-toggle" tabIndex={-1} onClick={() => setShowAuthPasswordConfirm(v => !v)} title={showAuthPasswordConfirm ? "Ocultar contraseña" : "Mostrar contraseña"}>
                      {showAuthPasswordConfirm ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg> : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>}
                    </button>
                  </div>
                </label>
              )}
              {authError && <p className="auth-error"><span>⚠️</span><span>{authError}</span></p>}
              <button type="submit" className="auth-button" disabled={authLoading}>
                {authLoading ? "Procesando..." : (authMode === "login" ? "Entrar" : "Registrarme")}
              </button>
              <div className="auth-divider"><span>o</span></div>
              <button type="button" className="auth-google-btn" disabled={authLoading}
                onClick={() => awsAuth.signInWithGoogle()}>
                <svg width="18" height="18" viewBox="0 0 48 48" style={{marginRight:"8px"}}>
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.31-8.16 2.31-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
                </svg>
                Continuar con Google
              </button>
              <p className="auth-switch-row">
                {authMode === "login"
                  ? <>¿No tienes cuenta?{" "}<button type="button" className="auth-link-btn" onClick={() => setAuthMode("signup")}>Créala aquí</button></>
                  : <>¿Ya tienes cuenta?{" "}<button type="button" className="auth-link-btn" onClick={() => setAuthMode("login")}>Inicia sesión</button></>
                }
              </p>
              {authMode === "login" && (
                <button type="button" className="auth-forgot" onClick={handleForgotPassword} disabled={authLoading}>
                  ¿Olvidé mi contraseña?
                </button>
              )}
            </form>
          )}
          <footer className="auth-footer">
            Hecho por Una mamá con propósito® · Todos los derechos reservados UMP S.A.S 2026
          </footer>
        </div>
      </div>
    );
  }

  if (!userMode) {
    return (
      <div className="auth-shell">
        <div style={{maxWidth:"560px",width:"100%",padding:"32px 20px",margin:"auto"}}>
          <div style={{textAlign:"center",marginBottom:"36px"}}>
            <Logo width={160} />
            <h2 style={{margin:"20px 0 8px",fontSize:"24px",color:"var(--ink)"}}>Bienvenida, {profileSetup?.name || "Mamá"} 🌸</h2>
            <p style={{color:"var(--muted)",fontSize:"15px",margin:0}}>¿Qué te describe mejor? Esto personaliza tu experiencia.</p>
          </div>
          <div style={{display:"grid",gap:"14px"}}>
            {[
              { mode: "mama",        icon: "🌸", title: "Solo quiero organizar mi hogar", desc: "Hogar, familia, bienestar y tiempo para mí. Sin funciones de negocio." },
              { mode: "emprendedora",icon: "💼", title: "Tengo un negocio o quiero emprender", desc: "Clientes, finanzas, Studio de contenido y todo para hacer crecer mi negocio." },
              { mode: "ambas",       icon: "✨", title: "Las dos cosas",                   desc: "Quiero un hogar organizado Y construir mi negocio al mismo tiempo." },
            ].map(({ mode, icon, title, desc }) => (
              <button key={mode} onClick={() => selectUserMode(mode)}
                style={{display:"flex",alignItems:"flex-start",gap:"16px",padding:"20px",border:"2px solid var(--line)",borderRadius:"16px",background:"#fff",cursor:"pointer",textAlign:"left",transition:"border-color 0.2s,box-shadow 0.2s",fontFamily:"inherit"}}
                onMouseEnter={e => { e.currentTarget.style.borderColor="var(--pink)"; e.currentTarget.style.boxShadow="0 4px 16px rgba(212,104,122,0.12)"; }}
                onMouseLeave={e => { e.currentTarget.style.borderColor="var(--line)"; e.currentTarget.style.boxShadow="none"; }}>
                <span style={{fontSize:"32px",lineHeight:1,flexShrink:0}}>{icon}</span>
                <div>
                  <strong style={{fontSize:"16px",color:"var(--ink)",display:"block",marginBottom:"4px"}}>{title}</strong>
                  <span style={{fontSize:"13px",color:"var(--muted)",lineHeight:1.5}}>{desc}</span>
                </div>
              </button>
            ))}
          </div>
          <p style={{textAlign:"center",marginTop:"24px",fontSize:"12px",color:"var(--muted)"}}>
            Puedes cambiar tu vista desde tu perfil en cualquier momento.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <TrialBanner access={serverAccess} onActivate={() => setActiveView("pricing")} />
      {needRefresh && (
        <div className="pwa-update-banner">
          <span>🌸 Nueva versión disponible</span>
          <button type="button" className="pwa-update-btn" onClick={() => updateServiceWorker(true)}>Actualizar</button>
        </div>
      )}

      {/* Banner instalación Android — 1 clic */}
      {!isStandalone && !installBannerDismissed && installPrompt && (
        <div style={{position:"fixed",bottom:0,left:0,right:0,zIndex:9998,background:"#fff",borderTop:"1px solid #f0e8e8",padding:"16px 20px",display:"flex",alignItems:"center",gap:"12px",boxShadow:"0 -4px 20px rgba(0,0,0,0.08)"}}>
          <span style={{fontSize:"28px",flexShrink:0}}>🌸</span>
          <div style={{flex:1,minWidth:0}}>
            <p style={{margin:"0 0 2px",fontWeight:700,fontSize:"14px",color:"var(--ink)"}}>Agrega MamaCEO a tu pantalla</p>
            <p style={{margin:0,fontSize:"12px",color:"var(--muted)"}}>Accede más rápido, sin abrir el navegador.</p>
          </div>
          <button type="button" onClick={handleInstallAndroid}
            style={{padding:"10px 18px",background:"#EFA576",color:"#fff",border:"none",borderRadius:"10px",cursor:"pointer",fontFamily:"inherit",fontSize:"13px",fontWeight:700,flexShrink:0}}>
            Instalar
          </button>
          <button type="button" onClick={dismissInstall} style={{border:"none",background:"none",fontSize:"20px",color:"var(--muted)",cursor:"pointer",flexShrink:0,lineHeight:1,padding:"4px"}} aria-label="Cerrar">×</button>
        </div>
      )}

      {/* Banner instalación iOS — guía visual */}
      {!isStandalone && !installBannerDismissed && isIOS && !installPrompt && (
        <div style={{position:"fixed",bottom:0,left:0,right:0,zIndex:9998,background:"#fff",borderTop:"1px solid #f0e8e8",padding:"16px 20px",display:"flex",alignItems:"center",gap:"12px",boxShadow:"0 -4px 20px rgba(0,0,0,0.08)"}}>
          <span style={{fontSize:"28px",flexShrink:0}}>🌸</span>
          <div style={{flex:1,minWidth:0}}>
            <p style={{margin:"0 0 2px",fontWeight:700,fontSize:"14px",color:"var(--ink)"}}>Agrega MamaCEO a tu pantalla</p>
            <p style={{margin:0,fontSize:"12px",color:"var(--muted)"}}>Accede como app, sin abrir Safari.</p>
          </div>
          <button type="button" onClick={() => setShowIOSGuide(true)}
            style={{padding:"10px 18px",background:"#EFA576",color:"#fff",border:"none",borderRadius:"10px",cursor:"pointer",fontFamily:"inherit",fontSize:"13px",fontWeight:700,flexShrink:0}}>
            Cómo hacerlo
          </button>
          <button type="button" onClick={dismissInstall} style={{border:"none",background:"none",fontSize:"20px",color:"var(--muted)",cursor:"pointer",flexShrink:0,lineHeight:1,padding:"4px"}} aria-label="Cerrar">×</button>
        </div>
      )}

      {/* Modal guía iOS */}
      {showIOSGuide && (
        <div className="modal-overlay-anim" style={{position:"fixed",inset:0,zIndex:10000,background:"rgba(0,0,0,0.5)",overflowY:"auto",WebkitOverflowScrolling:"touch"}}>
          <div className="modal-card-anim" style={{background:"#fff",borderRadius:"20px",padding:"28px 24px 40px",width:"min(480px,100%)",margin:"auto",marginTop:"40px",marginBottom:"40px"}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"20px"}}>
              <h3 style={{margin:0,fontSize:"18px"}}>Instalar MamaCEO 🌸</h3>
              <button type="button" onClick={() => { setShowIOSGuide(false); dismissInstall(); }} style={{border:"none",background:"none",fontSize:"22px",color:"var(--muted)",cursor:"pointer",lineHeight:1}} aria-label="Cerrar">×</button>
            </div>
            <div style={{display:"grid",gap:"16px"}}>
              {[
                { num:"1", icon:"⬆️", title:"Toca el botón compartir", desc:'El ícono de cuadrado con flecha, al pie de Safari.' },
                { num:"2", icon:"➕", title:'"Agregar a pantalla de inicio"', desc:'Baja en el menú hasta encontrar esta opción.' },
                { num:"3", icon:"✅", title:'Toca "Agregar"', desc:'En la esquina superior derecha. ¡Listo!' },
              ].map(step => (
                <div key={step.num} style={{display:"flex",alignItems:"flex-start",gap:"14px",padding:"14px 16px",background:"#fdf9f6",borderRadius:"12px",border:"1px solid #f0e8e0"}}>
                  <div style={{width:"32px",height:"32px",borderRadius:"50%",background:"#EFA576",color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",fontWeight:800,fontSize:"14px",flexShrink:0}}>{step.num}</div>
                  <div>
                    <p style={{margin:"0 0 3px",fontWeight:700,fontSize:"14px",color:"var(--ink)"}}>{step.icon} {step.title}</p>
                    <p style={{margin:0,fontSize:"13px",color:"var(--muted)"}}>{step.desc}</p>
                  </div>
                </div>
              ))}
            </div>
            <p style={{margin:"20px 0 0",textAlign:"center",fontSize:"13px",color:"var(--muted)"}}>Después de instalada, ábrela desde tu pantalla de inicio como cualquier app 🌸</p>
          </div>
        </div>
      )}
      {showProfileModal && (
        <div className="profile-modal-overlay">
          <div className="profile-modal">
            <div className="profile-modal-header">
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
                <h2>{profileSetup ? "Editar mi perfil ✏️" : "Antes de comenzar... ✨"}</h2>
                {profileSetup && (
                  <button type="button" onClick={() => { setShowProfileModal(false); window.localStorage.setItem('profile-modal-done','true'); }}
                    style={{border:"none",background:"none",fontSize:"24px",cursor:"pointer",color:"var(--muted)",lineHeight:1,padding:"0 4px"}}>×</button>
                )}
              </div>
              <p>{profileSetup ? "Actualiza tu información cuando quieras." : "Configuremos tu perfil para que la app trabaje para ti desde el primer día."}</p>
            </div>
            <form className="profile-modal-form" onSubmit={saveProfile}>
              <div className="profile-photo-row">
                <div className="profile-photo-preview">
                  {profileForm.photo
                    ? <img src={profileForm.photo} alt="Foto de perfil" />
                    : <span>{profileForm.name ? profileForm.name.charAt(0).toUpperCase() : "M"}</span>
                  }
                </div>
                <div>
                  <input type="file" accept="image/*" id="profilePhotoInput" style={{display:"none"}} onChange={handleProfilePhotoChange} />
                  <div style={{display:"flex",gap:"8px",flexWrap:"wrap"}}>
                    <button type="button" className="profile-photo-btn" onClick={() => document.getElementById('profilePhotoInput').click()}>
                      {profileForm.photo ? "Cambiar foto" : "📷 Agregar foto"}
                    </button>
                    {profileForm.photo && (
                      <button type="button" className="profile-photo-remove" onClick={() => setProfileForm(c => ({ ...c, photo: "" }))}>Quitar</button>
                    )}
                  </div>
                  {profilePhotoError && <p style={{margin:"6px 0 0",fontSize:"12px",color:"#EFA576",fontWeight:600}}>{profilePhotoError}</p>}
                </div>
              </div>

              <label>
                ¿Cómo te llamamos?
                <input placeholder="Tu nombre" value={profileForm.name} onChange={(e) => setProfileForm((c) => ({ ...c, name: e.target.value }))} required />
              </label>

              <label>
                ¿En qué moneda quieres usar la app?
                <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                  <option value="USD">USD — Dólar</option>
                  <option value="COP">COP — Peso colombiano</option>
                  <option value="MXN">MXN — Peso mexicano</option>
                  <option value="EUR">EUR — Euro</option>
                </select>
                {!profileSetup && <small style={{display:"block",marginTop:"4px",color:"var(--muted)",fontSize:"12px"}}>Todas tus cifras se mostrarán en esta moneda — elígela con calma, no convertimos montos si la cambias después.</small>}
              </label>

              {/* Tipo de cuenta — arriba para que controle los campos siguientes */}
              {profileSetup && (
                <div style={{padding:"14px",background:"#faf7f5",borderRadius:"12px",border:"1px solid var(--line)"}}>
                  <p style={{margin:"0 0 10px",fontSize:"13px",fontWeight:700,color:"var(--ink)"}}>¿Qué quieres hacer con Mamá CEO?</p>
                  <div style={{display:"grid",gap:"8px"}}>
                    {[
                      { mode: "mama",         icon: "🌸", label: "Solo organizarme", plan: "mama",         planLabel: "Plan Mamá" },
                      { mode: "emprendedora", icon: "💼", label: "Solo mi negocio",  plan: "emprendedora", planLabel: "Plan CEO" },
                      { mode: "ambas",        icon: "✨", label: "Hogar y negocio",  plan: "emprendedora", planLabel: "Plan CEO" },
                    ].map(({ mode, icon, label, plan, planLabel }) => {
                      const needsUpgrade = !planMeetsMinimum(effectivePlan, plan);
                      return (
                        <button key={mode} type="button" onClick={() => setUserMode(mode)}
                          style={{display:"flex",alignItems:"center",gap:"10px",padding:"10px 14px",border:`2px solid ${userMode===mode?"var(--pink)":"var(--line)"}`,borderRadius:"10px",background:userMode===mode?"rgba(212,104,122,0.06)":"#fff",cursor:"pointer",fontFamily:"inherit",fontSize:"13px",fontWeight:userMode===mode?700:400,color:"var(--ink)"}}>
                          <span>{icon}</span>
                          <span style={{flex:1}}>{label}</span>
                          {needsUpgrade
                            ? <span style={{fontSize:"11px",fontWeight:700,color:"#fff",background:"var(--purple)",padding:"2px 8px",borderRadius:"20px",whiteSpace:"nowrap"}}>{planLabel}</span>
                            : userMode===mode && <span style={{color:"var(--pink)"}}>✓</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Campos de negocio — solo si NO es modo "Solo organizarme" */}
              {userMode !== "mama" && (
                <>
                  <label>
                    Nombre de tu negocio
                    <input placeholder="Ej: Coaching con Ana" value={profileForm.businessName} onChange={(e) => setProfileForm((c) => ({ ...c, businessName: e.target.value }))} required={userMode !== "mama"} />
                  </label>
                  <label>
                    Tipo de negocio
                    <select value={profileForm.businessType} onChange={(e) => setProfileForm((c) => ({ ...c, businessType: e.target.value }))}>
                      <option>Servicios 1:1</option>
                      <option>Coaching o mentoría</option>
                      <option>Productos digitales</option>
                      <option>E-commerce</option>
                      <option>Membresías / Recurrente</option>
                      <option>Otro</option>
                    </select>
                  </label>
                  {profileForm.businessType === "Otro" && (
                    <label>
                      ¿A qué se dedica tu negocio?
                      <input placeholder="Cuéntanos a qué te dedicas" value={profileForm.businessTypeOther || ""}
                        onChange={(e) => setProfileForm((c) => ({ ...c, businessTypeOther: e.target.value }))}
                        required={userMode !== "mama"} />
                    </label>
                  )}
                  <label>
                    ¿En qué etapa está tu negocio?
                    <select value={profileForm.stage} onChange={(e) => setProfileForm((c) => ({ ...c, stage: e.target.value }))}>
                      <option>Comenzando</option>
                      <option>Creciendo</option>
                      <option>Escalando</option>
                    </select>
                  </label>
                  <label>
                    Meta de ingresos mensual
                    <MoneyAmountInput placeholder="Ej: 3000" value={profileForm.monthlyGoalSetup} onChange={(v) => setProfileForm((c) => ({ ...c, monthlyGoalSetup: v }))} required={userMode !== "mama"} />
                  </label>
                  <label>
                    Tu mayor reto ahora mismo
                    <select value={profileForm.mainChallenge} onChange={(e) => setProfileForm((c) => ({ ...c, mainChallenge: e.target.value }))}>
                      <option>Conseguir clientes</option>
                      <option>Organizar mis finanzas</option>
                      <option>Tener más tiempo</option>
                      <option>Escalar mi negocio</option>
                      <option>Equilibrar negocio y hogar</option>
                    </select>
                  </label>
                </>
              )}
              {/* Recordatorios */}
              <div style={{padding:"14px",background:"#faf7f5",borderRadius:"12px",border:"1px solid var(--line)"}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:reminderEnabled?"12px":"0"}}>
                  <div>
                    <p style={{margin:"0 0 2px",fontSize:"13px",fontWeight:700,color:"var(--ink)"}}>🔔 Recordatorios diarios</p>
                    <p style={{margin:0,fontSize:"12px",color:"var(--muted)"}}>Aviso con tus citas del día y mañana.</p>
                  </div>
                  <button type="button" onClick={() => setReminderEnabled(v => !v)}
                    style={{padding:"6px 14px",borderRadius:"20px",border:`2px solid ${reminderEnabled?"var(--pink)":"var(--line)"}`,background:reminderEnabled?"rgba(212,104,122,0.08)":"#fff",cursor:"pointer",fontFamily:"inherit",fontSize:"12px",fontWeight:700,color:reminderEnabled?"var(--pink)":"var(--muted)",flexShrink:0}}>
                    {reminderEnabled ? "Activos ✓" : "Inactivos"}
                  </button>
                </div>
                {reminderEnabled && (
                  <div style={{display:"flex",alignItems:"center",gap:"10px"}}>
                    <label style={{fontSize:"13px",color:"var(--ink)",fontWeight:600,flexShrink:0}}>¿A qué hora?</label>
                    <input type="time" value={reminderTime} onChange={e => setReminderTime(e.target.value)}
                      style={{flex:1,padding:"8px 12px",border:"1px solid var(--line)",borderRadius:"8px",font:"inherit",fontSize:"14px",background:"#fff",fontWeight:700}} />
                    <button type="button" onClick={playChime}
                      style={{padding:"8px 14px",background:"var(--line)",border:"none",borderRadius:"8px",cursor:"pointer",fontFamily:"inherit",fontSize:"12px",fontWeight:700,flexShrink:0}}>
                      🔔 Probar
                    </button>
                  </div>
                )}
              </div>

              <button className="primary-button" type="submit" style={{marginTop:"8px"}}>{profileSetup ? "Guardar cambios" : "Guardar y comenzar ?"}</button>
              {profileSetup && (
                <button type="button" onClick={() => setConfirmModal({
                  msg: "¿Eliminar tu cuenta y todos tus datos? Esta acción no se puede deshacer.",
                  danger: true,
                  onConfirm: deleteMyAccount
                })}
                style={{marginTop:"8px",width:"100%",padding:"12px",border:"1px solid #e05a4e",background:"#fff5f4",color:"#e05a4e",borderRadius:"8px",cursor:"pointer",fontSize:"13px",fontWeight:700}}>
                  Eliminar mi cuenta y todos mis datos
                </button>
              )}
            </form>
          </div>
        </div>
      )}

      {profileSaved && (
        <div className="profile-toast">
          <span>🎉</span>
          <div>
            <strong>¡Todo listo, {profileSetup?.name || "Mamá CEO"}!</strong>
            <p>Tu perfil está guardado. La app ya trabaja para ti.</p>
          </div>
        </div>
      )}

      {showUpgradeModal && (
        <div className="profile-modal-overlay">
          <div className="profile-modal" style={{maxWidth:"500px"}}>
            <div className="profile-modal-header">
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
                <h2>🚀 Desbloquea todo tu potencial</h2>
                <button type="button" onClick={() => setShowUpgradeModal(false)}
                  style={{border:"none",background:"none",fontSize:"24px",cursor:"pointer",color:"var(--muted)",lineHeight:1,padding:"0 4px"}}>×</button>
              </div>
              <p style={{marginTop:"8px",fontSize:"15px",color:"var(--purple)"}}>{upgradeReason}</p>
            </div>
            <div style={{padding:"24px"}}>
              <div style={{background:"linear-gradient(135deg, rgba(212,104,122,0.1), rgba(201,169,110,0.1))",border:"2px solid var(--purple)",borderRadius:"16px",padding:"24px",marginBottom:"20px"}}>
                {(() => {
                  // Recomienda el siguiente plan real (antes decía "Plan Premium $29.900", que no existe).
                  const nextId = nextPlanFor(effectivePlan) || "ceo";
                  const nb = PLAN_BENEFITS[nextId];
                  return (
                    <>
                      <h3 style={{margin:"0 0 16px",fontSize:"20px",color:"var(--purple)"}}>{nb.emoji} Plan {nb.name}</h3>
                      <div style={{display:"grid",gap:"12px",marginBottom:"16px"}}>
                        {nb.features.slice(0, 5).map((f) => (
                          <div key={f} style={{display:"flex",alignItems:"center",gap:"10px"}}>
                            <span style={{fontSize:"20px"}}>✅</span>
                            <span>{f}</span>
                          </div>
                        ))}
                      </div>
                      <div style={{borderTop:"1px solid var(--line)",paddingTop:"16px",textAlign:"center"}}>
                        <div style={{fontSize:"32px",fontWeight:800,color:"var(--purple)",lineHeight:1}}>{PLAN_PRICES[nextId].cop} COP</div>
                        <div style={{fontSize:"14px",color:"var(--muted)",marginTop:"4px"}}>por mes</div>
                      </div>
                    </>
                  );
                })()}
              </div>
              <button className="primary-button" onClick={() => { setShowUpgradeModal(false); setActiveView('pricing'); }} style={{width:"100%",padding:"14px",fontSize:"16px"}}>Ver planes y precios</button>
              <button type="button" onClick={() => setShowUpgradeModal(false)} style={{width:"100%",marginTop:"10px",padding:"12px",border:"1px solid var(--line)",background:"#fff",borderRadius:"8px",cursor:"pointer",fontSize:"14px",fontWeight:700}}>Ahora no</button>
            </div>
          </div>
        </div>
      )}

      {showWeeklyDump && (
        <WeeklyDump
          onClose={dismissWeeklyDump}
          callGemini={callGemini}
          onDistribute={distributeWeeklyDump}
        />
      )}

      <aside className="sidebar">
        <div className="brand">
          <Logo width={120} />
        </div>

        {/* Botón hamburguesa solo en móvil */}
        <button
          className={`mobile-menu-toggle${mobileMenuOpen ? " mobile-menu-toggle--open" : ""}`}
          onClick={() => setMobileMenuOpen(v => !v)}
          aria-label="Menú" aria-expanded={mobileMenuOpen}>
          <span className="mobile-menu-toggle-icon">
            <span /><span /><span />
          </span>
          <span className="mobile-menu-toggle-label">Menú</span>
          {!mobileMenuOpen && activeLabel && (
            <span className="mobile-menu-toggle-active">{activeLabel}</span>
          )}
        </button>

        {mobileMenuOpen && <div className="mobile-menu-backdrop" onClick={() => setMobileMenuOpen(false)} />}
        <div className={`mobile-menu-wrap${mobileMenuOpen ? " mobile-menu-wrap--open" : ""}`}>
        <p className="mobile-menu-section-label">Navegación</p>
        <nav className="main-menu" aria-label="Navegacion principal">
          {menu.map((item) => {
            const locked = isToolLocked(effectivePlan, item.id);
            return (
              <button className={activeView === item.id ? "menu-item active" : "menu-item"} key={item.id}
                title={item.label}
                onClick={() => {
                  if (locked) { setUpgradeModal({ feature: item.label, plan: planLabel(toolMinPlan(item.id)) }); setMobileMenuOpen(false); return; }
                  setActiveView(item.id); setMobileMenuOpen(false);
                }}>
                <span className="menu-icon">{item.icon}</span>
                <span className="menu-label">{item.label}</span>
                {locked && <span className="menu-lock">🔒</span>}
              </button>
            );
          })}
        </nav>

        {/* Mini Apps — Studio y Facturas viven acá (siguen en desarrollo,
            se sacaron del menú principal para no competir con lo que ya
            está terminado: Inicio/Hogar/Negocio/Clientes). Son todas
            herramientas de negocio — no tienen sentido en plan solo-hogar. */}
        <div className="sidebar-tools">
          {userMode !== "mama" && (
          <>
          <div className="sidebar-miniapps-divider">
            <span className="sidebar-miniapps-label">Mini Apps</span>
          </div>
          <button
            className="sidebar-tool-btn sidebar-miniapp-btn"
            onClick={() => {
              if (isToolLocked(effectivePlan, "studio")) { setUpgradeModal({ feature: "Studio ✦", plan: planLabel(toolMinPlan("studio")) }); return; }
              setActiveView("studio"); setMobileMenuOpen(false);
            }}
            title="Studio — Guiones, hooks e ideas con IA">
            <span className="sidebar-tool-icon">🎬</span>
            <span className="sidebar-tool-label">
              Studio ✦
              <span className="sidebar-miniapp-sub">Guiones, hooks e ideas con IA</span>
            </span>
            {isToolLocked(effectivePlan, "studio") ? <span className="menu-lock">🔒</span> : <span className="sidebar-miniapp-arrow">↗</span>}
          </button>
          <button
            className="sidebar-tool-btn sidebar-miniapp-btn"
            onClick={() => {
              if (isToolLocked(effectivePlan, "editor")) { setUpgradeModal({ feature: "ReelCut ✦", plan: planLabel(toolMinPlan("editor")) }); return; }
              window.open("/editor", "_blank", "noopener,noreferrer");
              setMobileMenuOpen(false);
            }}
            title="ReelCut — Corta silencios y extrae Reels con IA">
            <span className="sidebar-tool-icon">✂️</span>
            <span className="sidebar-tool-label">
              ReelCut ✦
              <span className="sidebar-miniapp-sub">Corta silencios y saca tus Reels con IA</span>
            </span>
            {isToolLocked(effectivePlan, "editor") ? <span className="menu-lock">🔒</span> : <span className="sidebar-miniapp-arrow">↗</span>}
          </button>
          <button
            className="sidebar-tool-btn sidebar-miniapp-btn"
            onClick={() => {
              if (isToolLocked(effectivePlan, "invoicing")) { setUpgradeModal({ feature: "Cotizaciones ✦", plan: planLabel(toolMinPlan("invoicing")) }); return; }
              setActiveView("invoicing"); setMobileMenuOpen(false);
            }}
            title="Cotizaciones — Crea cotizaciones con tu logo y descárgalas en PDF">
            <span className="sidebar-tool-icon">🧾</span>
            <span className="sidebar-tool-label">
              Cotizaciones ✦
              <span className="sidebar-miniapp-sub">Crea cotizaciones con tu logo en PDF</span>
            </span>
            {isToolLocked(effectivePlan, "invoicing") ? <span className="menu-lock">🔒</span> : <span className="sidebar-miniapp-arrow">↗</span>}
          </button>
          <a
            className="sidebar-tool-btn sidebar-miniapp-btn"
            href="/businessplan"
            target="_blank"
            rel="noopener noreferrer"
            title="UMP Business Plan — Construye tu plan de negocio gratis">
            <span className="sidebar-tool-icon">📋</span>
            <span className="sidebar-tool-label">
              UMP Business Plan
              <span className="sidebar-miniapp-sub">Construye tu plan de negocio gratis</span>
            </span>
            <span className="sidebar-miniapp-arrow">↗</span>
          </a>
          <a
            className="sidebar-tool-btn sidebar-miniapp-btn"
            href="/visionboard"
            target="_blank"
            rel="noopener noreferrer"
            title="Vision Board 2027 — Tu mapa de sueños">
            <span className="sidebar-tool-icon">🌟</span>
            <span className="sidebar-tool-label">
              Vision Board 2027
              <span className="sidebar-miniapp-sub">Tu mapa de sueños y fondo de pantalla</span>
            </span>
            <span className="sidebar-miniapp-arrow">↗</span>
          </a>
          <a
            className="sidebar-tool-btn sidebar-miniapp-btn"
            href="https://www.creanautas.co"
            target="_blank"
            rel="noopener noreferrer"
            title="Creanautas — Organiza el homeschool y las rutinas de tus hijos">
            <span className="sidebar-tool-icon">🧑‍🚀</span>
            <span className="sidebar-tool-label">
              Creanautas
              <span className="sidebar-miniapp-sub">Organiza el homeschool y las rutinas de tus hijos</span>
            </span>
            <span className="sidebar-miniapp-arrow">↗</span>
          </a>
          <a
            className="sidebar-tool-btn sidebar-miniapp-btn"
            href="https://academy.unamamaconproposito.co"
            target="_blank"
            rel="noopener noreferrer"
            title="UMP Academy — Aprende a monetizar tu negocio">
            <span className="sidebar-tool-icon">🎓</span>
            <span className="sidebar-tool-label">
              UMP Academy
              <span className="sidebar-miniapp-sub">Aprende a monetizar tu conocimiento</span>
            </span>
            <span className="sidebar-miniapp-arrow">↗</span>
          </a>
          </>
          )}

          {/* Herramientas */}
          <div className="sidebar-miniapps-divider">
            <span className="sidebar-miniapps-label">Herramientas</span>
          </div>
          <button
            className={`sidebar-tool-btn${pomodoroRunning ? " sidebar-tool-btn--active" : ""}${pomodoroOpen ? " sidebar-tool-btn--on" : ""}`}
            onClick={() => setPomodoroOpen(v => !v)}
            title="Temporizador de foco">
            <span className="sidebar-tool-icon">⏱️</span>
            <span className="sidebar-tool-label">Temporizador</span>
            {pomodoroRunning && <span className="sidebar-tool-badge">{String(pomodoroMinutes).padStart(2,"0")}:{String(pomodoroSeconds).padStart(2,"0")}</span>}
          </button>
          <button
            className="sidebar-tool-btn"
            onClick={() => { setShowCalendar(true); setCalMorningDismissed(true); }}
            title="Calendario">
            <span className="sidebar-tool-icon">📅</span>
            <span className="sidebar-tool-label">Calendario</span>
          </button>
          <button
            className="sidebar-tool-btn"
            onClick={() => setShowCalcModal(true)}
            title="Calculadora & Reinversión">
            <span className="sidebar-tool-icon">🧮</span>
            <span className="sidebar-tool-label">Calculadora</span>
          </button>
          {"Notification" in window && (
            <button
              className={`sidebar-tool-btn${pushEnabled ? " sidebar-tool-btn--on" : ""}`}
              onClick={togglePushSubscription}
              disabled={pushLoading}
              title={pushEnabled ? "Recordatorio diario activo — clic para desactivar" : "Activar recordatorio diario"}>
              <span className="sidebar-tool-icon">{pushEnabled ? "🔔" : "🔕"}</span>
              <span className="sidebar-tool-label">
                {pushLoading ? "Activando…" : pushEnabled ? "Recordatorio diario" : "Activar recordatorio"}
              </span>
              {pushEnabled && <span className="sidebar-tool-badge" style={{background:"#2f9f70"}}>ON</span>}
            </button>
          )}

          {/* Mi Plan */}
          <div className="sidebar-miniapps-divider">
            <span className="sidebar-miniapps-label">Mi Plan</span>
          </div>
          <button
            className="sidebar-tool-btn"
            onClick={() => setActiveView("pricing")}
            title="Mi Plan">
            <span className="sidebar-tool-icon">✨</span>
            <span className="sidebar-tool-label">{effectivePlan === "ceo" ? "Plan CEO" : effectivePlan === "emprendedora" ? "Plan Emprendedora" : effectivePlan === "mama" ? "Plan Mamá" : "Actualizar Plan"}</span>
          </button>
        </div>
        </div>{/* /mobile-menu-wrap */}

        <div className="quote-card">
          <p>{promesas[(new Date().getDate() - 1) % promesas.length]}</p>
        </div>
      </aside>

      <main className="dashboard">
        <header className="topbar">
          <div>
            <p className="view-label">{activeLabel}</p>
            <h1>{clockNow.getHours() < 12 ? "Buenos días" : clockNow.getHours() < 19 ? "Buenas tardes" : "Buenas noches"}, {(profileSetup?.name || user?.user_metadata?.full_name || user?.email?.split("@")[0] || "Mamá").split(" ")[0]}</h1>
            <p>
              {clockNow.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" })}
              {profileSetup?.businessName && <> · <span style={{color:"var(--purple)",fontWeight:600}}>{profileSetup.businessName}</span></>}
            </p>
          </div>
          <div className="profile-area">
            <button type="button" className="profile-avatar-btn" title="Descarga mental con Abi" onClick={() => setShowWeeklyDump(true)} style={{fontSize:"18px"}}>
              🧠
            </button>
            {isSyncing && <div className="status-chip syncing">Guardando…</div>}
            {(!awsActive || !remoteStorageEnabled) && !isSyncing && <div className="status-chip" title="Tus datos se guardan en este dispositivo">Solo en este dispositivo</div>}
            <button className="profile-avatar-btn" onClick={() => { if (profileSetup) setProfileForm(profileSetup); setShowProfileModal(true); }} title="Editar perfil">
              {profileSetup?.photo
                ? <img className="profile-edit-avatar profile-edit-avatar--photo" src={profileSetup.photo} alt="" />
                : <span className="profile-edit-avatar">{profileSetup?.name ? profileSetup.name.charAt(0).toUpperCase() : "M"}</span>
              }
            </button>
            {awsActive && user && (
              <button className="signout-icon-btn" onClick={signOut} title="Cerrar sesión">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
              </button>
            )}
          </div>
        </header>

        {!awsActive && !localWarnDismissed && (
          <div style={{display:"flex",alignItems:"center",gap:"12px",padding:"10px 20px",background:"#FFFBEB",borderBottom:"1px solid rgba(202,138,4,0.25)"}}>
            <span style={{fontSize:"18px",flexShrink:0}}>⚠️</span>
            <p style={{margin:0,fontSize:"13px",color:"#92400e",lineHeight:1.4,flex:1}}>
              <strong>Tus datos se guardan solo en este dispositivo.</strong> Si borras el historial del navegador o cambias de dispositivo, perderás tu información.
            </p>
            <button onClick={() => { setLocalWarnDismissed(true); localStorage.setItem("localWarnDismissed","1"); }} style={{border:"none",background:"none",fontSize:"20px",color:"#b45309",cursor:"pointer",flexShrink:0,lineHeight:1,padding:"4px"}} aria-label="Cerrar">×</button>
          </div>
        )}
        {syncError && (
          <div className="local-banner">
            <strong>Sincronización segura pendiente</strong> • {syncError}
          </div>
        )}

        {/* Código de la incubadora / Academia por vencer (la prueba de 7 días
            tiene su propio aviso fijo arriba: TrialBanner). */}
        {isBetaCodeUser && trialDaysLeft !== null && trialDaysLeft <= 7 && (
          <div className="beta-banner">
            <span>⏰</span><div>
              <strong>Tu acceso con código termina en {trialDaysLeft} día{trialDaysLeft !== 1 ? "s" : ""}</strong>
              <p>Elige tu plan para no quedarte sin acceso — tu información se queda guardada.</p>
              <div className="beta-banner-actions">
                <button className="beta-banner-btn" onClick={() => setActiveView("pricing")}>Ver planes →</button>
              </div>
            </div>
          </div>
        )}

        {activeView === "dashboard" && renderDashboard()}
        {activeView === "business" && renderBusiness()}
        {activeView === "clients" && renderClients()}
        {activeView === "home" && renderHome()}
        {/* report tab merged into business */}
        {activeView === "pricing" && renderPricing()}
        {activeView === "terminos" && <Legal documentoInicial="terminos" onVolver={() => setActiveView('dashboard')} />}
        {activeView === "privacidad" && <Legal documentoInicial="privacidad" onVolver={() => setActiveView('dashboard')} />}

        {/* Backdrop — oscurece el fondo cuando el hub de herramientas está abierto */}
        <div className={`tools-fab-backdrop${toolsFabOpen ? " tools-fab-backdrop--open" : ""}`} onClick={() => setToolsFabOpen(false)} />

        {/* Pomodoro — FAB fijo + panel */}
        {(function() {
          const _todayISO = new Date().toISOString().slice(0, 10);
          // maternalTasks/wellnessTasks ya se copian a homeTasks al cargar
          // (mergeMaternalWellnessIntoHome) — se filtran aquí por título para
          // no mostrar la tarea duplicada dos veces en el selector.
          const _homeFocusTitles = new Set(homeTasks.filter(t => !t.done).map(t => t.title));
          const _focusOptions = [
            ...homeTasks.filter(t => !t.done).map(t => ({ id: t.id, type: "home", title: t.title })),
            ...maternalTasks.filter(t => !t.done && !_homeFocusTitles.has(t.title)).map(t => ({ id: t.id, type: "maternal", title: t.title })),
            ...wellnessTasks.filter(t => !t.done && !_homeFocusTitles.has(t.title)).map(t => ({ id: t.id, type: "wellness", title: t.title })),
            ...tasks.filter(t => !t.done && (!t.dueDate || t.dueDate <= _todayISO)).map(t => ({ id: t.id, type: "biz", title: t.text })),
          ];
          const _total = pomodoroMode === "work" ? pomodoroWorkDuration * 60 : pomodoroBreakDuration * 60;
          const _elapsed = _total - (pomodoroMinutes * 60 + pomodoroSeconds);
          const _progress = isFreeFocus ? 1 : (_total > 0 ? (_elapsed / _total) : 0);
          const R = 32; const _circ = 2 * Math.PI * R;
          const _msgs = ["Excelente sesion!", "Eres imparable.", "Pura concentracion.", "Que consistencia!"];
          const _mm = String(pomodoroMinutes).padStart(2,"0");
          const _ss = String(pomodoroSeconds).padStart(2,"0");
          const _hasFree = effectivePlan === "free";
          return (
            <>
              {/* Panel — abre hacia arriba */}
              {pomodoroOpen && (
                <div className={`pomo-panel${pomodoroRunning && pomodoroMode === "work" ? " pomo-panel--focus" : pomodoroMode === "break" ? " pomo-panel--break" : ""}`}
                  style={{ bottom: "256px" }}>
                  <div className="pomo-panel-head">
                    <span className="pomo-label">{pomodoroMode === "break" ? "Descanso" : "Temporizador de foco"}</span>
                    <button className="pomo-tog" onClick={() => setPomodoroOpen(false)}>&#x00D7;</button>
                  </div>
                  <div className="pomo-body">
                    {pomodoroCelebrating ? (
                      <div className="pomo-party">
                        <div className="pomo-party-ico">&#x1F389;</div>
                        <p className="pomo-party-title">{_msgs[(pomodoroBlocks - 1) % _msgs.length]}</p>
                        <p className="pomo-party-sub">{pomodoroBlocks} {pomodoroBlocks === 1 ? "sesi\xF3n" : "sesiones"} completada{pomodoroBlocks !== 1 ? "s" : ""} hoy</p>
                        <p className="pomo-party-stars">{Array.from({length: Math.min(pomodoroBlocks, 8)}).map((_x,i) => <span key={i}>&#x2B50;</span>)}</p>
                      </div>
                    ) : (
                      <>
                        {pomodoroMode === "work" && (
                          pomodoroFocusTask ? (
                            <div className="pomo-focus-task">
                              <span className="pomo-focus-task-label">Enfocada en:</span>
                              <span className="pomo-focus-task-title">{pomodoroFocusTask.title}</span>
                              {!pomodoroRunning && (
                                <button className="pomo-focus-task-clear" onClick={() => setPomodoroFocusTask(null)} title="Quitar tarea">&#x00D7;</button>
                              )}
                            </div>
                          ) : (
                            _focusOptions.length > 0 && (
                              <select className="pomo-task-picker" defaultValue=""
                                onChange={(e) => {
                                  const opt = _focusOptions.find(o => String(o.id) === e.target.value);
                                  if (opt) setPomodoroFocusTask(opt);
                                }}>
                                <option value="" disabled>¿En qué tarea te vas a enfocar?</option>
                                {_focusOptions.map(o => (
                                  <option key={`${o.type}-${o.id}`} value={o.id}>{o.type === "biz" ? "💼" : o.type === "maternal" ? "👶" : o.type === "wellness" ? "💆" : "🌸"} {o.title}</option>
                                ))}
                              </select>
                            )
                          )
                        )}
                        <div className="pomo-ring-wrap">
                          <svg viewBox="0 0 80 80" className="pomo-ring-svg">
                            <circle cx="40" cy="40" r={R} className="pomo-ring-bg" />
                            <circle cx="40" cy="40" r={R} className={`pomo-ring-fg${isFreeFocus ? " pomo-ring-fg--free" : ""}`}
                              strokeDasharray={_circ}
                              strokeDashoffset={_circ * (1 - _progress)}
                              transform="rotate(-90 40 40)"
                            />
                          </svg>
                          <div className="pomo-time-disp">{_mm}:{_ss}</div>
                        </div>
                        {isFreeFocus && (
                          <p className="pomo-free-hint">Sesión libre — sin límite de tiempo. Dale "Terminar" cuando quieras parar.</p>
                        )}
                        <div className="pomo-ctrls">
                          <button
                            className={`pomo-main-btn${pomodoroRunning ? " pomo-main-btn--pause" : " pomo-main-btn--start"}`}
                            onClick={() => { setPomodoroRunning(r => !r); requestNotificationPermission(); }}
                          >
                            {pomodoroRunning ? "Pausar" : pomodoroMode === "break" ? "Descansar" : "Iniciar foco"}
                          </button>
                          {pomodoroRunning && pomodoroMode === "work" && (pomodoroFocusTask || isFreeFocus) && (
                            <button className="pomo-finish-btn" onClick={finishFocusNow} title={pomodoroFocusTask ? "Marcar la tarea como hecha ahora" : "Terminar esta sesión"}>
                              &#x2713; {pomodoroFocusTask ? "Terminar ahora" : "Terminar"}
                            </button>
                          )}
                          <button className="pomo-reset-btn" onClick={pomodoroReset} title="Reiniciar">&#x21BA;</button>
                        </div>
                        <div className="pomo-durations">
                          <select value={pomodoroWorkDuration} onChange={(e) => { const v=Number(e.target.value); setPomodoroWorkDuration(v); if(!pomodoroRunning&&pomodoroMode==="work"){ setPomodoroMinutes(v); setPomodoroSeconds(0);} }}>
                            <option value={15}>15 min</option><option value={25}>25 min</option><option value={45}>45 min</option><option value={60}>60 min</option><option value={0}>Libre (sin límite)</option>
                          </select>
                          <span className="pomo-dur-sep">&#x2022;</span>
                          <select value={pomodoroBreakDuration} onChange={(e) => { const v=Number(e.target.value); setPomodoroBreakDuration(v); if(!pomodoroRunning&&pomodoroMode==="break") setPomodoroMinutes(v); }}>
                            <option value={5}>5 min</option><option value={10}>10 min</option><option value={15}>15 min</option>
                          </select>
                        </div>
                        {pomodoroBlocks > 0 && (
                          <p className="pomo-blocks-row">{Array.from({length: Math.min(pomodoroBlocks, 8)}).map((_x,i) => <span key={i}>&#x2B50;</span>)} {pomodoroBlocks} {pomodoroBlocks === 1 ? "sesi\xF3n" : "sesiones"} hoy</p>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
              {/* Calculadora FAB */}
              <div className={`tools-fab-row tools-fab-item${toolsFabOpen ? " tools-fab-item--open" : ""}`} style={{ position: "fixed", bottom: "196px", right: "28px", zIndex: 1400 }}>
                <span className="tools-fab-tag">Calculadora</span>
                <button type="button" className="calc-hub-fab" onClick={() => { setShowCalcModal(true); setToolsFabOpen(false); }} title="Calculadora & Reinversión" tabIndex={toolsFabOpen ? 0 : -1}>🧮</button>
              </div>
            </>
          );
        }())}
        {/* Calendar FAB */}
        {(() => {
          const showMorningPrompt = !calMorningDismissed && clockNow.getHours() >= 6 && clockNow.getHours() < 12;
          return (
            <div className={`cal-fab-wrapper tools-fab-item${toolsFabOpen ? " tools-fab-item--open" : ""}`} style={{ bottom: "140px", right: "28px" }}>
              <div className="tools-fab-row">
                <span className="tools-fab-tag">Calendario</span>
                <button type="button"
                  onClick={() => { setShowCalendar(true); setCalMorningDismissed(true); }}
                  className={`cal-fab${showMorningPrompt ? " cal-fab--morning" : ""}`}
                  title="Ver calendario"
                  tabIndex={toolsFabOpen ? 0 : -1}>
                  📅
                  {showMorningPrompt && <span className="cal-fab-dot" />}
                </button>
              </div>
            </div>
          );
        })()}

        {/* Plan FAB */}
        <button
          className={`upgrade-fab tools-fab-item${toolsFabOpen ? " tools-fab-item--open" : ""}`}
          style={{ bottom: "84px", ...(effectivePlan !== "free" ? { background: "var(--purple)", color: "#fff", border: "none" } : {}) }}
          onClick={() => setActiveView("pricing")}
          tabIndex={toolsFabOpen ? 0 : -1}
        >
          🚀 Upgrade
        </button>

        {/* Tools hub — abre/cierra los 3 widgets */}
        <div className="tools-hub-wrap">
          {!toolsFabOpen && <span className="tools-hub-orbit-ring" />}
          <button
            type="button"
            className={`tools-hub-fab${toolsFabOpen ? " tools-hub-fab--open" : ""}`}
            onClick={() => setToolsFabOpen(v => !v)}
            title={toolsFabOpen ? "Cerrar herramientas" : "Más herramientas"}
          >
            {toolsFabOpen ? "✕" : "⋮"}
          </button>
        </div>

        {/* Calendar overlay */}
        {showCalendar && (() => {
          const year  = calendarMonth.getFullYear();
          const month = calendarMonth.getMonth();
          const MONTH_NAMES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
          const today = new Date(); today.setHours(0,0,0,0);
          const firstDay = new Date(year, month, 1);
          const lastDay  = new Date(year, month+1, 0);
          const startOffset = (firstDay.getDay() + 6) % 7;
          const totalCells  = Math.ceil((startOffset + lastDay.getDate()) / 7) * 7;
          const t0 = new Date(year, month, 1);
          const tEnd = new Date(year, month+1, 0); tEnd.setHours(23,59,59,999);
          const CAL_TRABAJO = new Set(["Trabajo", "Reunión"]);
          const CAL_TYPES_HOGAR   = ["Médico","Cita","Colegio","Dentista","Extracurricular","Iglesia","Pago","Cumpleaños","Familia","Limpieza","Arreglos","Compras","Otro"];
          const CAL_TYPES_TRABAJO = ["Reunión","Trabajo"];
          const allMonthAppts = expandAppts(appointments, 400).filter(a => { const d = new Date(a.date+"T00:00:00"); return d >= t0 && d <= tEnd; });
          const monthAppts = calTab === "hogar"   ? allMonthAppts.filter(a => !CAL_TRABAJO.has(a.type))
                           : calTab === "trabajo" ? allMonthAppts.filter(a =>  CAL_TRABAJO.has(a.type))
                           : allMonthAppts;
          const apptsByDay = {};
          monthAppts.forEach(a => { const d = new Date(a.date+"T00:00:00").getDate(); if (!apptsByDay[d]) apptsByDay[d] = []; apptsByDay[d].push(a); });
          // Ordenar cada día de mañana a noche — antes quedaban en el orden
          // en que se crearon (insertion order), no por hora.
          Object.values(apptsByDay).forEach(list => list.sort((a, b) => (a.time || "").localeCompare(b.time || "")));
          // Mismos colores que las categorías de tareas del hogar (HOGAR_SCHED_COLORS)
          // + los tipos de trabajo, que no aplican en Mi Hogar.
          const TYPE_COLORS = { ...HOGAR_SCHED_COLORS, "Reunión":"#1D9E75", "Trabajo":"#0EA5E9" };
          const CAL_TYPES = calTab === "hogar" ? CAL_TYPES_HOGAR : calTab === "trabajo" ? CAL_TYPES_TRABAJO : ["Médico","Cita","Colegio","Dentista","Extracurricular","Iglesia","Reunión","Trabajo","Pago","Cumpleaños","Otro"];
          const defaultType = calTab === "trabajo" ? "Reunión" : "Médico";
          const REC_OPTS = [["none","No se repite"],["weekly","Cada semana"],["monthly","Cada mes"],["yearly","Cada año"]];
          const isMobile = window.innerWidth < 700;
          const inp = {border:"1px solid var(--line)",borderRadius:"10px",padding:"10px 12px",fontSize:"14px",fontFamily:"inherit",outline:"none",width:"100%",boxSizing:"border-box",background:"#fff"};

          const STANDARD_TYPES = new Set(["Médico","Cita","Colegio","Dentista","Extracurricular","Iglesia","Pago","Cumpleaños","Reunión","Trabajo","Otro"]);
          const showToast = (msg) => { setCalToast(msg); setTimeout(() => setCalToast(null), 2800); };

          const saveCalendarAppt = () => {
            if (!calendarNewAppt.title.trim()) return;
            const typeVal = calendarNewAppt.type === "Otro" && calendarNewAppt.customType?.trim()
              ? calendarNewAppt.customType.trim() : calendarNewAppt.type;
            const durationVal = Number(calendarNewAppt.duration) || APPT_TYPE_DURATION[typeVal] || DEFAULT_APPT_DURATION;
            setAppointments(prev => [...prev, { id: Date.now(), title: calendarNewAppt.title.trim(), date: calendarAddDate, time: calendarNewAppt.time, type: typeVal, recurrence: calendarNewAppt.recurrence || "none", duration: durationVal }]);
            setCalendarAddDate(null);
            setCalendarNewAppt({ title: "", type: defaultType, time: "", recurrence: "none", customType: "", duration: "" });
            showToast("¡Listo! Evento guardado ✓");
          };

          const saveCalendarEdit = () => {
            if (!calendarEditAppt?.title.trim()) return;
            const typeVal = calendarEditAppt.type === "Otro" && calendarEditAppt.customType?.trim()
              ? calendarEditAppt.customType.trim() : calendarEditAppt.type;
            const durationVal = Number(calendarEditAppt.duration) || APPT_TYPE_DURATION[typeVal] || DEFAULT_APPT_DURATION;
            setAppointments(prev => prev.map(a => a.id === calendarEditAppt.id ? { ...calendarEditAppt, type: typeVal, duration: durationVal } : a));
            setCalendarEditAppt(null);
            showToast("¡Cambios guardados ✓");
          };

          const deleteCalAppt = (id) => {
            setAppointments(prev => prev.filter(a => a.id !== id));
            setCalendarEditAppt(null);
            showToast("Evento eliminado");
          };

          const openEdit = (a) => {
            const isStd = STANDARD_TYPES.has(a.type);
            setCalendarEditAppt({ ...a, type: isStd ? a.type : "Otro", customType: isStd ? "" : a.type });
          };

          return (
            <>
              <style>{`
                @keyframes _calIn { from { opacity:0; transform:translateY(24px) scale(0.97); } to { opacity:1; transform:none; } }
                @keyframes _calFade { from { opacity:0; } to { opacity:1; } }
                @keyframes _miniIn { from { opacity:0; transform:scale(0.93) translateY(-8px); } to { opacity:1; transform:none; } }
                ._cal-panel { animation: _calIn 0.28s cubic-bezier(.32,.72,0,1); }
                ._cal-back  { animation: _calFade 0.22s ease; }
                ._cal-mini  { animation: _miniIn 0.2s cubic-bezier(.32,.72,0,1); }
                ._cal-day:hover { filter: brightness(0.96); }
                ._cal-chip:hover { opacity:0.85; }
              `}</style>

              {/* Backdrop */}
              <div className="_cal-back" onClick={e => { if (e.target===e.currentTarget) { setShowCalendar(false); setCalendarAddDate(null); } }}
                style={{position:"fixed",inset:0,zIndex:9000,background:isMobile?"#fff":"rgba(15,15,25,0.55)",display:"flex",alignItems:isMobile?"stretch":"center",justifyContent:"center",backdropFilter:isMobile?"none":"blur(2px)"}}>

                {/* Calendar panel */}
                <div className="_cal-panel"
                  style={{background:"#fff",width:"100%",maxWidth:isMobile?"100%":"860px",height:isMobile?"100dvh":"92vh",borderRadius:isMobile?"0":"20px",display:"flex",flexDirection:"column",overflow:"hidden",boxShadow:isMobile?"none":"0 32px 80px rgba(0,0,0,0.22)"}}>

                  {/* Header — pure flex, no absolute. paddingTop respeta el notch/Dynamic
                      Island en iPhone: el panel es full-screen (inset:0) en móvil, así
                      que sin esto las flechas de mes quedaban pegadas al status bar. */}
                  <div style={{display:"flex",alignItems:"center",gap:"8px",padding:"14px 16px",paddingTop:"calc(14px + env(safe-area-inset-top, 0px))",borderBottom:"1px solid var(--line)",flexShrink:0}}>
                    <button type="button" onClick={() => { setCalendarMonth(new Date(year,month-1,1)); setCalendarAddDate(null); }}
                      style={{border:"none",background:"var(--line)",borderRadius:"10px",width:"38px",height:"38px",cursor:"pointer",fontSize:"20px",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>‹</button>
                    <div style={{flex:1,textAlign:"center"}}>
                      <span style={{fontSize:"18px",fontWeight:800,color:"var(--ink)"}}>{MONTH_NAMES[month]} {year}</span>
                    </div>
                    <button type="button" onClick={() => { setCalendarMonth(new Date(year,month+1,1)); setCalendarAddDate(null); }}
                      style={{border:"none",background:"var(--line)",borderRadius:"10px",width:"38px",height:"38px",cursor:"pointer",fontSize:"20px",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>›</button>
                    <button type="button" onClick={() => { setShowCalendar(false); setCalendarAddDate(null); }}
                      style={{border:"none",background:"var(--line)",borderRadius:"10px",width:"38px",height:"38px",cursor:"pointer",fontSize:"16px",color:"var(--ink)",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,fontWeight:700}}>✕</button>
                  </div>

                  {/* Tab bar: Todos / Hogar / Trabajo */}
                  <div style={{display:"flex",gap:"4px",padding:"8px 14px 0",flexShrink:0,borderBottom:"1px solid var(--line)"}}>
                    {[["all","Todos"],["hogar","🏠 Hogar"],["trabajo","💼 Trabajo"]].map(([id,label]) => (
                      <button key={id} type="button" onClick={() => { setCalTab(id); setCalendarAddDate(null); }}
                        style={{padding:"7px 14px",borderRadius:"8px 8px 0 0",border:"none",cursor:"pointer",fontFamily:"inherit",fontSize:"13px",fontWeight:calTab===id?700:500,
                          background:calTab===id?"#fff":"transparent",color:calTab===id?"var(--ink)":"var(--muted)",
                          borderBottom:calTab===id?"2px solid #EFA576":"2px solid transparent",transition:"all 0.15s"}}>
                        {label}
                      </button>
                    ))}
                  </div>

                  {/* Day labels — single letters to avoid Sunday clip */}
                  <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",padding:"8px 4px 2px",flexShrink:0}}>
                    {["L","M","X","J","V","S","D"].map(d => (
                      <div key={d} style={{textAlign:"center",fontSize:"11px",fontWeight:800,color:"var(--muted)",letterSpacing:"0.5px"}}>{d}</div>
                    ))}
                  </div>

                  {/* Grid — no horizontal padding to prevent Sunday clip */}
                  <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:"2px",padding:"2px 4px 4px",flex:1,alignContent:"stretch",minHeight:0}}>
                    {Array.from({length:totalCells}).map((_,i) => {
                      const dayNum = i - startOffset + 1;
                      const isThisMonth = dayNum >= 1 && dayNum <= lastDay.getDate();
                      const dateStr = isThisMonth ? `${year}-${String(month+1).padStart(2,"0")}-${String(dayNum).padStart(2,"0")}` : null;
                      const isToday = isThisMonth && new Date(year,month,dayNum).toDateString() === today.toDateString();
                      const isSelected = !!dateStr && dateStr === calendarAddDate;
                      const dayAppts = isThisMonth ? (apptsByDay[dayNum] || []) : [];
                      return (
                        <div key={i} className={isThisMonth?"_cal-day":""} onClick={() => { if (!isThisMonth) return; setCalendarAddDate(isSelected?null:dateStr); if (!isSelected) setCalendarNewAppt(p => ({...p, type: defaultType})); }}
                          style={{borderRadius:"8px",padding:"4px 3px",background:isSelected?"rgba(239,165,118,0.11)":isToday?"#FEF3E0":"transparent",border:isSelected?"2px solid #EFA576":"2px solid transparent",display:"flex",flexDirection:"column",gap:"2px",overflow:"hidden",cursor:isThisMonth?"pointer":"default",transition:"all 0.12s"}}>
                          {isThisMonth && (<>
                            <span style={{fontSize:"13px",fontWeight:isToday||isSelected?800:500,color:isSelected?"#EFA576":isToday?"#A0722A":"var(--ink)",alignSelf:"center",lineHeight:1.3}}>{dayNum}</span>
                            {dayAppts.slice(0,3).map((a,ai) => (
                              <div key={ai} className="_cal-chip"
                                onClick={e => { e.stopPropagation(); openEdit(a); }}
                                title={`Editar: ${a.title}`}
                                style={{fontSize:"9px",fontWeight:700,color:"#fff",background:TYPE_COLORS[a.type]||"#6B7280",borderRadius:"3px",padding:"2px 3px",overflow:"hidden",whiteSpace:"nowrap",textOverflow:"ellipsis",lineHeight:1.4,cursor:"pointer",transition:"opacity 0.1s"}}>
                                {a.time && <span style={{opacity:0.9}}>{a.time} </span>}{a.title}
                              </div>
                            ))}
                            {dayAppts.length > 3 && <span style={{fontSize:"9px",color:"var(--muted)",textAlign:"center",fontWeight:700}}>+{dayAppts.length-3}</span>}
                          </>)}
                        </div>
                      );
                    })}
                  </div>

                  {/* Legend */}
                  <div style={{padding:"6px 12px",borderTop:"1px solid var(--line)",display:"flex",gap:"6px",flexWrap:"wrap",justifyContent:"center",alignItems:"center",flexShrink:0,paddingBottom:"max(8px,env(safe-area-inset-bottom))"}}>
                    <span style={{fontSize:"10px",color:"var(--muted)",width:"100%",textAlign:"center"}}>Toca un día para agregar · Toca un evento para editarlo</span>
                    {Object.entries(TYPE_COLORS).filter(([t])=>t!=="Cita").map(([type,color]) => (
                      <span key={type} style={{display:"flex",alignItems:"center",gap:"3px",fontSize:"10px",color:"var(--muted)"}}>
                        <span style={{width:"8px",height:"8px",borderRadius:"2px",background:color,flexShrink:0,display:"inline-block"}}></span>{type}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Add event modal */}
                {calendarAddDate && (
                  <div className="_cal-back" onClick={e => { if(e.target===e.currentTarget) setCalendarAddDate(null); }}
                    style={{position:"absolute",inset:0,display:"flex",alignItems:"center",justifyContent:"center",background:"rgba(0,0,0,0.22)",zIndex:10}}>
                    <div className="_cal-mini" style={{background:"#fff",borderRadius:"20px",width:"min(380px,92vw)",boxShadow:"0 24px 64px rgba(0,0,0,0.2)",overflow:"hidden"}}>
                      <div style={{background:"linear-gradient(135deg,#EFA576,#BF573C)",padding:"18px 20px 16px",color:"#fff",display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:"8px"}}>
                        <div>
                          <p style={{margin:"0 0 3px",fontSize:"11px",fontWeight:700,opacity:0.8,textTransform:"uppercase",letterSpacing:"0.8px"}}>Nuevo evento</p>
                          <p style={{margin:0,fontSize:"16px",fontWeight:800,textTransform:"capitalize",lineHeight:1.2}}>
                            {new Date(calendarAddDate+"T00:00:00").toLocaleDateString("es-CO",{weekday:"long",day:"numeric",month:"long"})}
                          </p>
                        </div>
                        <button type="button" onClick={() => setCalendarAddDate(null)}
                          style={{border:"none",background:"rgba(255,255,255,0.22)",borderRadius:"8px",width:"30px",height:"30px",cursor:"pointer",fontSize:"15px",color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>✕</button>
                      </div>
                      <div style={{padding:"18px 20px",display:"flex",flexDirection:"column",gap:"12px"}}>
                        <input autoFocus placeholder="¿Qué tienes ese día?" value={calendarNewAppt.title}
                          onChange={e => setCalendarNewAppt(p => ({...p, title:e.target.value}))}
                          onKeyDown={e => e.key==="Enter" && saveCalendarAppt()}
                          style={{...inp,fontWeight:500}} />
                        <div style={{display:"grid",gridTemplateColumns:"1fr auto",gap:"8px",alignItems:"start"}}>
                          <div style={{display:"flex",flexDirection:"column",gap:"4px"}}>
                            <label style={{fontSize:"10px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px"}}>Tipo</label>
                            <select value={calendarNewAppt.type} onChange={e => setCalendarNewAppt(p => ({...p, type:e.target.value, customType:""}))} style={{...inp}}>
                              <optgroup label="🏠 Hogar">
                                {["Médico","Cita","Colegio","Dentista","Extracurricular","Iglesia","Pago","Cumpleaños"].map(t => <option key={t}>{t}</option>)}
                              </optgroup>
                              <optgroup label="💼 Trabajo">
                                {["Reunión","Trabajo"].map(t => <option key={t}>{t}</option>)}
                              </optgroup>
                              <option value="Otro">✏️ Otro…</option>
                            </select>
                            {calendarNewAppt.type === "Otro" && (
                              <input placeholder="¿Qué tipo de evento?" value={calendarNewAppt.customType||""}
                                onChange={e => setCalendarNewAppt(p => ({...p, customType:e.target.value}))}
                                style={{...inp,fontSize:"13px"}} />
                            )}
                          </div>
                          <div style={{display:"flex",flexDirection:"column",gap:"4px"}}>
                            <label style={{fontSize:"10px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px"}}>Hora</label>
                            <input type="time" value={calendarNewAppt.time}
                              onChange={e => setCalendarNewAppt(p => ({...p, time:e.target.value}))}
                              style={{...inp,width:"108px"}} />
                          </div>
                        </div>
                        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"8px"}}>
                          <div style={{display:"flex",flexDirection:"column",gap:"4px"}}>
                            <label style={{fontSize:"10px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px"}}>Repetición</label>
                            <select value={calendarNewAppt.recurrence} onChange={e => setCalendarNewAppt(p => ({...p, recurrence:e.target.value}))} style={{...inp}}>
                              {REC_OPTS.map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                            </select>
                          </div>
                          <div style={{display:"flex",flexDirection:"column",gap:"4px"}}>
                            <label style={{fontSize:"10px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px"}}>Duración (min)</label>
                            <input type="number" min="0" step="5"
                              placeholder={`Auto: ${APPT_TYPE_DURATION[calendarNewAppt.type]||DEFAULT_APPT_DURATION}`}
                              value={calendarNewAppt.duration} onChange={e => setCalendarNewAppt(p => ({...p, duration:e.target.value}))}
                              style={{...inp}} />
                          </div>
                        </div>
                        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"8px",marginTop:"2px"}}>
                          <button type="button" onClick={() => setCalendarAddDate(null)}
                            style={{border:"1px solid var(--line)",background:"#fff",borderRadius:"12px",padding:"11px",fontSize:"14px",fontWeight:600,cursor:"pointer",color:"var(--ink)"}}>Cancelar</button>
                          <button type="button" onClick={saveCalendarAppt}
                            style={{border:"none",background:"#EFA576",borderRadius:"12px",padding:"11px",fontSize:"14px",fontWeight:700,cursor:"pointer",color:"#fff"}}>Guardar evento</button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Edit event modal */}
                {calendarEditAppt && (
                  <div className="_cal-back" onClick={e => { if(e.target===e.currentTarget) setCalendarEditAppt(null); }}
                    style={{position:"absolute",inset:0,display:"flex",alignItems:"center",justifyContent:"center",background:"rgba(0,0,0,0.22)",zIndex:10}}>
                    <div className="_cal-mini" style={{background:"#fff",borderRadius:"20px",width:"min(380px,92vw)",boxShadow:"0 24px 64px rgba(0,0,0,0.2)",overflow:"hidden"}}>
                      <div style={{background:"linear-gradient(135deg,#4B5563,#374151)",padding:"18px 20px 16px",color:"#fff",display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:"8px"}}>
                        <div>
                          <p style={{margin:"0 0 3px",fontSize:"11px",fontWeight:700,opacity:0.8,textTransform:"uppercase",letterSpacing:"0.8px"}}>Editar evento</p>
                          <p style={{margin:0,fontSize:"16px",fontWeight:800,textTransform:"capitalize",lineHeight:1.2}}>
                            {new Date(calendarEditAppt.date+"T00:00:00").toLocaleDateString("es-CO",{weekday:"long",day:"numeric",month:"long"})}
                          </p>
                        </div>
                        <button type="button" onClick={() => setCalendarEditAppt(null)}
                          style={{border:"none",background:"rgba(255,255,255,0.22)",borderRadius:"8px",width:"30px",height:"30px",cursor:"pointer",fontSize:"15px",color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>✕</button>
                      </div>
                      <div style={{padding:"18px 20px",display:"flex",flexDirection:"column",gap:"12px"}}>
                        <input autoFocus placeholder="¿Qué tienes ese día?" value={calendarEditAppt.title}
                          onChange={e => setCalendarEditAppt(p => ({...p, title:e.target.value}))}
                          onKeyDown={e => e.key==="Enter" && saveCalendarEdit()}
                          style={{...inp,fontWeight:500}} />
                        <div style={{display:"grid",gridTemplateColumns:"1fr auto",gap:"8px",alignItems:"start"}}>
                          <div style={{display:"flex",flexDirection:"column",gap:"4px"}}>
                            <label style={{fontSize:"10px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px"}}>Tipo</label>
                            <select value={calendarEditAppt.type} onChange={e => setCalendarEditAppt(p => ({...p, type:e.target.value, customType:""}))} style={{...inp}}>
                              <optgroup label="🏠 Hogar">
                                {["Médico","Cita","Colegio","Dentista","Extracurricular","Iglesia","Pago","Cumpleaños"].map(t => <option key={t}>{t}</option>)}
                              </optgroup>
                              <optgroup label="💼 Trabajo">
                                {["Reunión","Trabajo"].map(t => <option key={t}>{t}</option>)}
                              </optgroup>
                              <option value="Otro">✏️ Otro…</option>
                            </select>
                            {calendarEditAppt.type === "Otro" && (
                              <input placeholder="¿Qué tipo de evento?" value={calendarEditAppt.customType||""}
                                onChange={e => setCalendarEditAppt(p => ({...p, customType:e.target.value}))}
                                style={{...inp,fontSize:"13px"}} />
                            )}
                          </div>
                          <div style={{display:"flex",flexDirection:"column",gap:"4px"}}>
                            <label style={{fontSize:"10px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px"}}>Hora</label>
                            <input type="time" value={calendarEditAppt.time||""}
                              onChange={e => setCalendarEditAppt(p => ({...p, time:e.target.value}))}
                              style={{...inp,width:"108px"}} />
                          </div>
                        </div>
                        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"8px"}}>
                          <div style={{display:"flex",flexDirection:"column",gap:"4px"}}>
                            <label style={{fontSize:"10px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px"}}>Repetición</label>
                            <select value={calendarEditAppt.recurrence||"none"} onChange={e => setCalendarEditAppt(p => ({...p, recurrence:e.target.value}))} style={{...inp}}>
                              {REC_OPTS.map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                            </select>
                          </div>
                          <div style={{display:"flex",flexDirection:"column",gap:"4px"}}>
                            <label style={{fontSize:"10px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px"}}>Duración (min)</label>
                            <input type="number" min="0" step="5"
                              placeholder={`Auto: ${APPT_TYPE_DURATION[calendarEditAppt.type]||DEFAULT_APPT_DURATION}`}
                              value={calendarEditAppt.duration||""} onChange={e => setCalendarEditAppt(p => ({...p, duration:e.target.value}))}
                              style={{...inp}} />
                          </div>
                        </div>
                        <div style={{display:"grid",gridTemplateColumns:"auto 1fr 1fr",gap:"8px",marginTop:"2px"}}>
                          <button type="button" onClick={() => deleteCalAppt(calendarEditAppt.id)}
                            style={{border:"1px solid #FECACA",background:"#FEF2F2",borderRadius:"12px",padding:"11px 14px",fontSize:"16px",cursor:"pointer"}} title="Eliminar evento">🗑</button>
                          <button type="button" onClick={() => setCalendarEditAppt(null)}
                            style={{border:"1px solid var(--line)",background:"#fff",borderRadius:"12px",padding:"11px",fontSize:"14px",fontWeight:600,cursor:"pointer",color:"var(--ink)"}}>Cancelar</button>
                          <button type="button" onClick={saveCalendarEdit}
                            style={{border:"none",background:"#EFA576",borderRadius:"12px",padding:"11px",fontSize:"14px",fontWeight:700,cursor:"pointer",color:"#fff"}}>Guardar</button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Toast notification */}
                {calToast && (
                  <div style={{position:"absolute",bottom:"20px",left:"50%",transform:"translateX(-50%)",background:"#1C1C1E",color:"#fff",borderRadius:"24px",padding:"11px 22px",fontSize:"13px",fontWeight:600,zIndex:20,whiteSpace:"nowrap",boxShadow:"0 8px 32px rgba(0,0,0,0.3)",display:"flex",alignItems:"center",gap:"8px",animation:"_calFade 0.25s ease",pointerEvents:"none"}}>
                    {calToast}
                  </div>
                )}
              </div>
            </>
          );
        })()}

        <footer className="app-footer">
          <span>Hecho por Una mamá con propósito® · Todos los derechos reservados UMP S.A.S 2026</span>
          <span>
            <a href="#" onClick={(e) => { e.preventDefault(); setActiveView('terminos'); }} style={{color:"inherit",textDecoration:"underline",cursor:"pointer"}}>Términos</a>
            {" • "}
            <a href="#" onClick={(e) => { e.preventDefault(); setActiveView('privacidad'); }} style={{color:"inherit",textDecoration:"underline",cursor:"pointer"}}>Privacidad</a>
          </span>
        </footer>

        {/* Barra de navegación inferior — solo mobile */}
        <nav className="mobile-bottom-nav">
          {menu.slice(0, 5).map((item) => {
            const locked = isToolLocked(effectivePlan, item.id);
            return (
              <button key={item.id} className={`mobile-bottom-nav-item${activeView === item.id ? " active" : ""}`}
                onClick={() => {
                  if (locked) { setUpgradeModal({ feature: item.label, plan: planLabel(toolMinPlan(item.id)) }); return; }
                  setActiveView(item.id);
                }}>
                <span className="mobile-bottom-nav-icon">{item.icon}</span>
                <span className="mobile-bottom-nav-label">{item.label.split(" ")[0]}</span>
                {locked && <span className="mobile-bottom-nav-lock">🔒</span>}
              </button>
            );
          })}
          {userMode !== "mama" && (
            <button className={`mobile-bottom-nav-item${activeView === "studio" ? " active" : ""}`}
              onClick={() => {
                if (isToolLocked(effectivePlan, "studio")) { setUpgradeModal({ feature: "Studio ✦", plan: planLabel(toolMinPlan("studio")) }); return; }
                setActiveView("studio");
              }}>
              <span className="mobile-bottom-nav-icon">🎬</span>
              <span className="mobile-bottom-nav-label">Studio</span>
              {isToolLocked(effectivePlan, "studio") && <span className="mobile-bottom-nav-lock">🔒</span>}
            </button>
          )}
          <button className={`mobile-bottom-nav-item${activeView === "pricing" ? " active" : ""}`}
            onClick={() => setActiveView("pricing")}>
            <span className="mobile-bottom-nav-icon">⭐</span>
            <span className="mobile-bottom-nav-label">Planes</span>
          </button>
        </nav>
      </main>

      {/* Modal de upgrade */}
      {upgradeModal && (() => {
        const upgradeId = upgradeModal.plan === "CEO" ? "ceo" : upgradeModal.plan === "Mamá" ? "mama" : "emprendedora";
        const planPerks = PLAN_BENEFITS[upgradeId].features.filter((f) => !f.startsWith("Todo lo del")).slice(0, 4).map((f) => `✓ ${f}`);
        return (
          <div className="modal-overlay-anim" onClick={() => setUpgradeModal(null)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.45)",zIndex:9999,display:"flex",alignItems:"center",justifyContent:"center",padding:"20px"}}>
            <div className="modal-card-anim" onClick={e => e.stopPropagation()} style={{background:"#fff",borderRadius:"22px",padding:"28px 24px",maxWidth:"360px",width:"100%",boxShadow:"0 12px 50px rgba(0,0,0,0.2)"}}>
              <p style={{margin:"0 0 6px",fontSize:"11px",fontWeight:800,textTransform:"uppercase",letterSpacing:"0.8px",color:"var(--muted)"}}>Plan {upgradeModal.plan}</p>
              <h3 style={{margin:"0 0 6px",fontSize:"20px",color:"var(--ink)",fontWeight:800,lineHeight:1.25}}>
                ✨ {upgradeModal.feature} te espera
              </h3>
              <p style={{margin:"0 0 16px",color:"var(--muted)",fontSize:"13px",lineHeight:1.5}}>
                Esta función es parte del Plan {upgradeModal.plan}. Aquí lo que desbloqueas:
              </p>
              <div style={{background:"#faf5ff",borderRadius:"12px",padding:"14px 16px",marginBottom:"20px",display:"grid",gap:"9px"}}>
                {planPerks.map(p => (
                  <div key={p} style={{display:"flex",gap:"8px",fontSize:"13px",color:"var(--ink)",lineHeight:1.4,alignItems:"flex-start"}}>
                    <span style={{flexShrink:0}}>{p}</span>
                  </div>
                ))}
              </div>
              <button onClick={() => { setActiveView("pricing"); setUpgradeModal(null); }}
                style={{width:"100%",padding:"14px",borderRadius:"12px",border:"none",background:"var(--purple)",color:"#fff",fontWeight:700,fontSize:"15px",cursor:"pointer",marginBottom:"10px"}}>
                Ver mi plan →
              </button>
              <button onClick={() => setUpgradeModal(null)}
                style={{width:"100%",padding:"10px",borderRadius:"12px",border:"1px solid var(--line)",background:"none",color:"var(--muted)",fontSize:"14px",cursor:"pointer"}}>
                Ahora no
              </button>
            </div>
          </div>
        );
      })()}

      {/* ── Calculadora Modal ── */}
      {showCalcModal && (()=>{
        const fmt = (n) => {
          if (n === null || n === undefined) return "";
          const str = String(n);
          const [int, dec] = str.split(".");
          const intFmt = Number(int).toLocaleString("es-CO");
          return dec !== undefined ? `${intFmt}.${dec}` : intFmt;
        };
        const calcCompute = (a, b, op) => {
          const x = parseFloat(a), y = parseFloat(b);
          if (op === "+") return x + y;
          if (op === "-") return x - y;
          if (op === "×") return x * y;
          if (op === "÷") return y !== 0 ? x / y : "Error";
          return y;
        };
        const pressDigit = (d) => {
          if (calcNewNum) {
            setCalcDisplay(d === "." ? "0." : d);
            setCalcNewNum(false);
          } else {
            if (d === "." && calcDisplay.includes(".")) return;
            setCalcDisplay(p => p === "0" && d !== "." ? d : p + d);
          }
        };
        const pressOp = (op) => {
          const cur = parseFloat(calcDisplay);
          if (calcPrev !== null && !calcNewNum && calcOp) {
            const res = calcCompute(calcPrev, cur, calcOp);
            setCalcDisplay(String(res));
            setCalcPrev(res);
          } else {
            setCalcPrev(cur);
          }
          setCalcOp(op);
          setCalcNewNum(true);
        };
        const pressEqual = () => {
          if (calcPrev === null || calcNewNum) return;
          const res = calcCompute(calcPrev, parseFloat(calcDisplay), calcOp);
          setCalcDisplay(String(res));
          setCalcPrev(null);
          setCalcOp(null);
          setCalcNewNum(true);
        };
        const pressC = () => { setCalcDisplay("0"); setCalcPrev(null); setCalcOp(null); setCalcNewNum(true); };
        const pressPct = () => { setCalcDisplay(p => String(parseFloat(p) / 100)); };
        const pressPlusMinus = () => { setCalcDisplay(p => String(-parseFloat(p))); };
        const pressBack = () => {
          if (calcNewNum) return;
          setCalcDisplay(p => { const s = p.slice(0,-1); return s === "" || s === "-" ? "0" : s; });
        };
        const reinvAmt = parseFloat(calcReinvInput.replace(/[^0-9.]/g,"")) || 0;
        const reinvValue = Math.round(reinvAmt * calcReinvPct / 100);
        const reinvRest = Math.max(0, reinvAmt - reinvValue);
        const BTN = ({label, type="num", wide=false, onClick}) => (
          <button type="button"
            className={`calc-btn calc-btn--${type}${wide?" calc-btn--wide":""}`}
            onClick={onClick}>{label}</button>
        );
        return (
          <div className="calc-backdrop" onClick={e => { if(e.target===e.currentTarget) setShowCalcModal(false); }}>
            <div className="calc-modal">
              {/* Header */}
              <div className="calc-header">
                <div className="calc-tabs">
                  <button className={`calc-tab${calcMode==="calc"?" active":""}`} onClick={()=>setCalcMode("calc")}>🔢 Calculadora</button>
                  <button className={`calc-tab${calcMode==="reinv"?" active":""}`} onClick={()=>setCalcMode("reinv")}>💸 Reinversión</button>
                </div>
                <button className="calc-close" onClick={()=>setShowCalcModal(false)} aria-label="Cerrar">✕</button>
              </div>

              {calcMode === "calc" && (
                <div className="calc-body">
                  {/* Display */}
                  <div className="calc-display">
                    {calcPrev !== null && <span className="calc-display-prev">{fmt(calcPrev)} {calcOp}</span>}
                    <span className="calc-display-main">{fmt(calcDisplay) || "0"}</span>
                  </div>
                  {/* Grid 4×5 — filas exactas, sin overflow */}
                  <div className="calc-grid">
                    <BTN label="C"  type="func"  onClick={pressC} />
                    <BTN label="⌫" type="func"  onClick={pressBack} />
                    <BTN label="%"  type="func"  onClick={pressPct} />
                    <BTN label="÷"  type="op"    onClick={()=>pressOp("÷")} />
                    <BTN label="7"  onClick={()=>pressDigit("7")} />
                    <BTN label="8"  onClick={()=>pressDigit("8")} />
                    <BTN label="9"  onClick={()=>pressDigit("9")} />
                    <BTN label="×"  type="op"    onClick={()=>pressOp("×")} />
                    <BTN label="4"  onClick={()=>pressDigit("4")} />
                    <BTN label="5"  onClick={()=>pressDigit("5")} />
                    <BTN label="6"  onClick={()=>pressDigit("6")} />
                    <BTN label="−"  type="op"    onClick={()=>pressOp("-")} />
                    <BTN label="1"  onClick={()=>pressDigit("1")} />
                    <BTN label="2"  onClick={()=>pressDigit("2")} />
                    <BTN label="3"  onClick={()=>pressDigit("3")} />
                    <BTN label="+"  type="op"    onClick={()=>pressOp("+")} />
                    <BTN label="0"  wide onClick={()=>pressDigit("0")} />
                    <BTN label="."  onClick={()=>pressDigit(".")} />
                    <BTN label="="  type="eq"    onClick={pressEqual} />
                  </div>
                  <p style={{margin:"12px 0 0",textAlign:"center",fontSize:"11px",color:"var(--muted)"}}>
                    Tip: Pasa a <strong style={{cursor:"pointer",color:"var(--accent)"}} onClick={()=>setCalcMode("reinv")}>Reinversión</strong> para calcular cuánto separar de esta venta.
                  </p>
                </div>
              )}

              {calcMode === "reinv" && (
                <div className="calc-body">
                  <p style={{fontSize:"13px",color:"var(--muted)",marginBottom:"14px",lineHeight:1.5}}>
                    Ingresa el monto de una venta o pago recibido y te digo cuánto reinvertir en tu negocio 💡
                  </p>
                  <label style={{display:"block",marginBottom:"14px"}}>
                    <span style={{fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px"}}>Monto recibido</span>
                    <input
                      type="text" inputMode="decimal"
                      className="calc-reinv-input"
                      placeholder="Ej: 500000"
                      value={calcReinvInput}
                      onChange={e => setCalcReinvInput(e.target.value.replace(/[^0-9.]/g,""))}
                    />
                  </label>

                  <div style={{marginBottom:"18px"}}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"8px"}}>
                      <span style={{fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px"}}>% a reinvertir</span>
                      <span style={{fontSize:"18px",fontWeight:800,color:"var(--accent)"}}>{calcReinvPct}%</span>
                    </div>
                    <input type="range" min="5" max="50" step="5" value={calcReinvPct}
                      onChange={e=>setCalcReinvPct(Number(e.target.value))}
                      className="calc-reinv-slider" />
                    <div style={{display:"flex",gap:"6px",marginTop:"8px",flexWrap:"wrap"}}>
                      {[10,15,20,25,30].map(p=>(
                        <button key={p} type="button"
                          className={`calc-pct-chip${calcReinvPct===p?" active":""}`}
                          onClick={()=>setCalcReinvPct(p)}>{p}%</button>
                      ))}
                    </div>
                    {calcReinvPct === 10 && <p style={{fontSize:"11px",color:"#1D9E75",marginTop:"6px",fontWeight:600}}>✓ Mínimo recomendado por Mamá CEO</p>}
                  </div>

                  {reinvAmt > 0 ? (
                    <div className="calc-reinv-result">
                      <div className="calc-reinv-row calc-reinv-row--invest">
                        <span>💼 Reinvierte</span>
                        <strong>{money.format(reinvValue)}</strong>
                      </div>
                      <div className="calc-reinv-row calc-reinv-row--keep">
                        <span>🏠 Te queda</span>
                        <strong>{money.format(reinvRest)}</strong>
                      </div>
                      <div style={{marginTop:"12px",paddingTop:"12px",borderTop:"1px solid var(--line)",fontSize:"12px",color:"var(--muted)",lineHeight:1.5}}>
                        Usa los <strong style={{color:"var(--ink)"}}>{money.format(reinvValue)}</strong> en publicidad medible, contenido que venda, email list o herramientas que traigan clientes. No los mezcles con gastos personales.
                      </div>
                    </div>
                  ) : (
                    <div style={{padding:"20px",textAlign:"center",color:"var(--muted)",fontSize:"13px",borderRadius:"12px",background:"rgba(0,0,0,0.03)"}}>
                      Ingresa un monto para ver el cálculo ↑
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {confirmModal && (
        <div className="confirm-overlay" onClick={() => setConfirmModal(null)}>
          <div className="confirm-modal" onClick={e => e.stopPropagation()}>
            <div className="confirm-icon">{confirmModal.danger ? "⚠️" : "🗑️"}</div>
            <p className="confirm-msg">{confirmModal.msg}</p>
            <div className="confirm-actions">
              <button className="confirm-cancel" onClick={() => setConfirmModal(null)}>Cancelar</button>
              <button
                className={confirmModal.danger ? "confirm-ok confirm-ok--danger" : "confirm-ok"}
                onClick={() => { confirmModal.onConfirm(); setConfirmModal(null); }}>
                {confirmModal.danger ? "Sí, eliminar" : "Eliminar"}
              </button>
            </div>
          </div>
        </div>
      )}
      {pushNotice && (
        <div className="confirm-overlay" onClick={() => setPushNotice(null)}>
          <div className="confirm-modal" onClick={e => e.stopPropagation()}>
            <div className="confirm-icon">{pushNotice === "iphone-instalar" ? "📲" : "🔕"}</div>
            <p className="confirm-msg">
              {pushNotice === "iphone-instalar" && "En iPhone, Apple solo permite activar notificaciones si instalas la app primero: toca el botón Compartir de Safari → \"Agregar a inicio\", abre Mamá CEO desde ese ícono y vuelve aquí para activarlas."}
              {pushNotice === "no-soportado" && "Tu navegador no admite notificaciones push. Probá desde Chrome, Edge o Safari actualizado."}
              {pushNotice === "bloqueado" && "Tienes las notificaciones bloqueadas para este sitio. Actívalas desde los ajustes de permisos de tu navegador y vuelve a intentar."}
              {pushNotice === "error-generico" && "No pudimos activar las notificaciones. Revisa que tu navegador permita notificaciones para este sitio y vuelve a intentar."}
            </p>
            <div className="confirm-actions">
              <button className="confirm-ok" onClick={() => setPushNotice(null)}>Entendido</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Dictado a Abi (desde Finanzas o desde el dashboard) ── */}
      {voiceMoneyOpen && (
        <VoiceMoneyModal onClose={()=>setVoiceMoneyOpen(false)} callAi={callGemini} budgetCats={budgetCats}
          debts={homeDebts.filter(d => (Number(d.total)||0) > (Number(d.paid)||0))}
          findDuplicate={findDuplicateForVoice}
          onConfirm={confirmVoiceMoneyItems}/>
      )}

      {/* ── Aviso: movimientos que entraron solos del correo ── */}
      {emailToast && (
        <div className="hf-toast" role="status">
          <span>📧 {emailToast.count === 1 ? "Llegó 1 movimiento" : `Llegaron ${emailToast.count} movimientos`} de tu correo</span>
          <button type="button" onClick={()=>{setActiveView("home");setHomeTab(3);setEmailToast(null);}}>Ver</button>
          <button type="button" onClick={undoEmailToast}>Deshacer</button>
        </div>
      )}

      {/* ── Modal global: Agregar/editar deuda (Hogar y Negocio) ── */}
      {debtModal && (()=>{
        const isHome = debtModal.type === "home";
        const isEdit = !!debtModal.item;
        const saveDebt = (e) => {
          e.preventDefault();
          const total = Number(debtForm.total);
          const paid  = Math.min(Number(debtForm.paid)||0, total);
          if (!debtForm.name.trim() || !total) return;
          const entry = { ...(debtModal.item || {}), id: debtModal.item?.id || Date.now(), name: debtForm.name.trim(), total, paid };
          if (isHome) {
            const payDay = Math.round(Number(debtForm.payDay) || 0);
            entry.monthlyPayment = Number(debtForm.monthlyPayment) || 0;
            entry.rate = Math.max(0, Number(debtForm.rate) || 0);
            entry.payDay = payDay >= 1 && payDay <= 31 ? payDay : null;
          }
          if (isHome) setHomeDebts(prev => isEdit ? prev.map(x => x.id===entry.id?entry:x) : [entry,...prev]);
          else        setBizDebts(prev  => isEdit ? prev.map(x => x.id===entry.id?entry:x) : [entry,...prev]);
          setModalSaving("debt");
          setTimeout(() => { setDebtModal(null); setModalSaving(null); }, 500);
        };
        return (
          <div className="modal-overlay-anim" style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",zIndex:8000,overflowY:"auto",WebkitOverflowScrolling:"touch"}}>
            <div style={{display:"flex",minHeight:"100%",alignItems:"center",justifyContent:"center",padding:"20px 16px"}} onClick={e=>e.target===e.currentTarget&&setDebtModal(null)}>
              <div className="modal-card-anim" style={{background:"#fff",borderRadius:"20px",width:"min(480px,100%)",boxShadow:"0 20px 60px rgba(0,0,0,0.25)"}}>
                <div style={{background:"linear-gradient(135deg,#EFA576,#BF573C)",padding:"20px 22px 18px",color:"#fff",borderRadius:"20px 20px 0 0",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                  <p style={{margin:0,fontSize:"18px",fontWeight:800}}>{isEdit?"Editar deuda":"Nueva deuda"}</p>
                  <button type="button" onClick={()=>setDebtModal(null)} style={{border:"none",background:"rgba(255,255,255,0.2)",borderRadius:"10px",width:"32px",height:"32px",cursor:"pointer",color:"#fff",fontSize:"16px",display:"flex",alignItems:"center",justifyContent:"center"}} aria-label="Cerrar">✕</button>
                </div>
                <form onSubmit={saveDebt} style={{padding:"22px",display:"flex",flexDirection:"column",gap:"12px"}}>
                  <div>
                    <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"7px"}}>Nombre de la deuda</label>
                    <input placeholder="Ej: Tarjeta VISA, Préstamo banco..." autoFocus value={debtForm.name} onChange={e=>setDebtForm(c=>({...c,name:e.target.value}))}
                      style={{width:"100%",padding:"11px 14px",border:"1px solid var(--line)",borderRadius:"10px",font:"inherit",fontSize:"14px",background:"#faf7f5",outline:"none",boxSizing:"border-box"}}/>
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"10px"}}>
                    <div>
                      <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"7px"}}>Total de la deuda</label>
                      <MoneyAmountInput placeholder="$ 0" value={debtForm.total} onChange={v=>setDebtForm(c=>({...c,total:v}))}/>
                    </div>
                    <div>
                      <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"7px"}}>Ya abonado</label>
                      <MoneyAmountInput placeholder="$ 0" value={debtForm.paid} onChange={v=>setDebtForm(c=>({...c,paid:v}))}/>
                    </div>
                  </div>
                  {isHome&&(
                    <fieldset className="debt-extra">
                      <legend>Opcional · para saber cuándo quedas libre</legend>
                      <div className="debt-extra-grid">
                        <label>Cuota mensual
                          <MoneyAmountInput placeholder="$ 0" value={debtForm.monthlyPayment??""} onChange={v=>setDebtForm(c=>({...c,monthlyPayment:v}))}/>
                        </label>
                        <label>Interés % mensual
                          <input type="text" inputMode="decimal" placeholder="Ej: 2.1" value={debtForm.rate??""} onChange={e=>setDebtForm(c=>({...c,rate:e.target.value.replace(/[^0-9.]/g,"")}))}/>
                        </label>
                        <label>Día de pago
                          <input type="number" inputMode="numeric" min="1" max="31" placeholder="Ej: 15" value={debtForm.payDay??""} onChange={e=>setDebtForm(c=>({...c,payDay:e.target.value}))}/>
                        </label>
                      </div>
                    </fieldset>
                  )}
                  <button type="submit" className={modalSaving==="debt"?"btn-success":""} style={{padding:"14px",background:"#EFA576",color:"#fff",border:"none",borderRadius:"12px",cursor:"pointer",fontFamily:"inherit",fontSize:"15px",fontWeight:700,marginTop:"2px"}}>{modalSaving==="debt"?"✓ Guardado":"Guardar deuda"}</button>
                </form>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Modal global: Registrar abono (Hogar y Negocio) ── */}
      {abonoModal && (()=>{
        const isHome = abonoModal.type === "home";
        const debts  = isHome ? homeDebts : bizDebts;
        const debt   = debts.find(d => d.id === abonoModal.debtId);
        if (!debt) { setAbonoModal(null); return null; }
        const saveAbono = (e) => {
          e.preventDefault();
          const amt = Number(abonoModal.abonoAmt);
          if (!amt) return;
          const setter = isHome ? setHomeDebts : setBizDebts;
          setter(prev => prev.map(d => d.id === debt.id ? {...d, paid: Math.min(d.total, d.paid + amt)} : d));
          // Un abono es dinero real que salió del bolsillo — registrarlo también como
          // movimiento del hogar para que cuente en "Gastado"/"Disponible" del presupuesto,
          // igual que un abono hecho desde "Registrar movimiento" con deuda vinculada.
          if (isHome) {
            const today = getTodayInputValue();
            setHomeBudget(current => [{
              id: Date.now(), type: "Deuda", description: `Abono ${debt.name}`, amount: amt,
              dueDate: today, createdAt: timestampFromInputDate(today), linkedDebtId: debt.id, catKey: "hogar",
            }, ...current]);
          }
          setModalSaving("abono");
          setTimeout(() => { setAbonoModal(null); setModalSaving(null); }, 500);
        };
        return (
          <div className="modal-overlay-anim" style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",zIndex:8000,overflowY:"auto",WebkitOverflowScrolling:"touch"}}>
            <div style={{display:"flex",minHeight:"100%",alignItems:"center",justifyContent:"center",padding:"20px 16px"}} onClick={e=>e.target===e.currentTarget&&setAbonoModal(null)}>
              <div className="modal-card-anim" style={{background:"#fff",borderRadius:"20px",width:"min(480px,100%)",boxShadow:"0 20px 60px rgba(0,0,0,0.25)",padding:"24px 22px"}}>
                <p style={{margin:"0 0 4px",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase"}}>Registrar abono</p>
                <p style={{margin:"0 0 18px",fontSize:"18px",fontWeight:800}}>{debt.name}</p>
                <p style={{margin:"0 0 14px",fontSize:"13px",color:"var(--muted)"}}>Falta por pagar: <strong style={{color:"#DC2626"}}>{money.format(Math.max(0, debt.total - debt.paid))}</strong></p>
                <form onSubmit={saveAbono} style={{display:"flex",flexDirection:"column",gap:"12px"}}>
                  <div>
                    <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"7px"}}>Monto del abono</label>
                    <MoneyAmountInput placeholder="$ 0" value={abonoModal.abonoAmt} onChange={v=>setAbonoModal(c=>({...c,abonoAmt:v}))} autoFocus/>
                  </div>
                  <div style={{display:"flex",gap:"8px"}}>
                    <button type="button" onClick={()=>setAbonoModal(null)} style={{flex:1,padding:"14px",background:"var(--line)",color:"var(--ink)",border:"none",borderRadius:"12px",cursor:"pointer",fontFamily:"inherit",fontSize:"14px",fontWeight:600}}>Cancelar</button>
                    <button type="submit" className={modalSaving==="abono"?"btn-success":""} style={{flex:2,padding:"14px",background:"#EFA576",color:"#fff",border:"none",borderRadius:"12px",cursor:"pointer",fontFamily:"inherit",fontSize:"15px",fontWeight:700}}>{modalSaving==="abono"?"✓ Guardado":"Guardar abono"}</button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Modal global: Agregar pago recurrente (Hogar y Negocio) ── */}
      {paymentModal && (()=>{
        const isHome = paymentModal.type === "home";
        const savePmt = (e) => {
          e.preventDefault();
          const amount = Number(paymentForm.amount);
          const day    = Number(paymentForm.dayOfMonth);
          if (!paymentForm.name.trim() || !amount || !day || day < 1 || day > 31) return;
          // catKey solo tiene efecto real en pagos del hogar (alimenta spentByCat de Mis
          // Finanzas) — el negocio no tiene presupuesto por categoría, así que no se guarda.
          // La frecuencia (quincenal/semanal) también es solo del hogar.
          const freq = isHome && PAY_FREQS.some(f => f.key === paymentForm.frequency) ? paymentForm.frequency : "mensual";
          const day2 = freq === "quincenal" && Number(paymentForm.day2) >= 1 && Number(paymentForm.day2) <= 31 ? Number(paymentForm.day2) : null;
          const startMonth = isHome && /^\d{4}-\d{2}$/.test(paymentForm.startMonth || "") && paymentForm.startMonth > _currentMonthKey ? paymentForm.startMonth : null;
          const fields = { name: paymentForm.name.trim(), amount, dayOfMonth: day, ...(isHome ? { startMonth } : {}),
            ...(isHome ? { catKey: paymentForm.catKey || "hogar", frequency: freq, day2,
              // Solo se guarda si ella lo cambió; si no, se adivina por el nombre.
              ...(typeof paymentForm.essential === "boolean" ? { essential: paymentForm.essential } : {}) } : {}) };
          const editing = paymentModal.item;
          if (editing) {
            // Si cambia la frecuencia, lo pagado de este mes se vuelve a marcar desde cero.
            const freqChanged = isHome && payFreq(editing) !== freq;
            const upd = (x) => x.id === editing.id ? { ...x, ...fields, ...(freqChanged ? { paidOcc: {}, lastPaidMonth: null } : {}) } : x;
            if (isHome) setHomePayments(prev => prev.map(upd)); else setBizPayments(prev => prev.map(upd));
          } else {
            const entry = { id: Date.now(), ...fields, lastPaidMonth: null };
            if (isHome) setHomePayments(prev => [entry, ...prev]);
            else        setBizPayments(prev  => [entry, ...prev]);
          }
          setModalSaving("payment");
          setTimeout(() => { setPaymentModal(null); setModalSaving(null); }, 500);
        };
        return (
          <div className="modal-overlay-anim" style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",zIndex:8000,overflowY:"auto",WebkitOverflowScrolling:"touch"}}>
            <div style={{display:"flex",minHeight:"100%",alignItems:"center",justifyContent:"center",padding:"20px 16px"}} onClick={e=>e.target===e.currentTarget&&setPaymentModal(null)}>
              <div className="modal-card-anim" style={{background:"#fff",borderRadius:"20px",width:"min(480px,100%)",boxShadow:"0 20px 60px rgba(0,0,0,0.25)"}}>
                <div style={{background:"linear-gradient(135deg,#EFA576,#BF573C)",padding:"20px 22px 18px",color:"#fff",borderRadius:"20px 20px 0 0",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                  <p style={{margin:0,fontSize:"18px",fontWeight:800}}>{paymentModal.item?"Editar pago fijo":"Nuevo pago del mes"}</p>
                  <button type="button" onClick={()=>setPaymentModal(null)} style={{border:"none",background:"rgba(255,255,255,0.2)",borderRadius:"10px",width:"32px",height:"32px",cursor:"pointer",color:"#fff",fontSize:"16px",display:"flex",alignItems:"center",justifyContent:"center"}} aria-label="Cerrar">✕</button>
                </div>
                <form onSubmit={savePmt} style={{padding:"22px",display:"flex",flexDirection:"column",gap:"12px"}}>
                  <div>
                    <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"7px"}}>Nombre del pago</label>
                    <input placeholder="Ej: Netflix, Arriendo, Internet..." autoFocus value={paymentForm.name} onChange={e=>setPaymentForm(c=>({...c,name:e.target.value}))}
                      style={{width:"100%",padding:"11px 14px",border:"1px solid var(--line)",borderRadius:"10px",font:"inherit",fontSize:"14px",background:"#faf7f5",outline:"none",boxSizing:"border-box"}}/>
                  </div>
                  {isHome && (
                    <div>
                      <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"7px"}}>Categoría presupuesto</label>
                      <select value={paymentForm.catKey} onChange={e=>setPaymentForm(c=>({...c,catKey:e.target.value}))}
                        style={{width:"100%",padding:"11px 14px",border:"1px solid var(--line)",borderRadius:"10px",font:"inherit",fontSize:"14px",background:"#faf7f5",outline:"none",boxSizing:"border-box"}}>
                        {budgetCats.map(c=><option key={c.key} value={c.key}>{c.emoji} {c.label}</option>)}
                      </select>
                    </div>
                  )}
                  {isHome && (
                    <div>
                      <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"7px"}}>¿Cada cuánto se paga?</label>
                      <div className="hf-seg hf-seg--wrap" role="group" aria-label="Frecuencia del pago">
                        {PAY_FREQS.map(f=>(
                          <button key={f.key} type="button" aria-pressed={(paymentForm.frequency||"mensual")===f.key}
                            className={(paymentForm.frequency||"mensual")===f.key?"hf-seg-on":""}
                            onClick={()=>setPaymentForm(c=>({...c,frequency:f.key}))}>{f.label}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"10px"}}>
                    <div>
                      <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"7px"}}>{isHome&&(paymentForm.frequency||"mensual")!=="mensual"?"Monto de cada pago":"Monto mensual"}</label>
                      <MoneyAmountInput placeholder="$ 0" value={paymentForm.amount} onChange={v=>setPaymentForm(c=>({...c,amount:v}))}/>
                    </div>
                    <div>
                      <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"7px"}}>{isHome&&paymentForm.frequency==="semanal"?"Primer día del mes":isHome&&paymentForm.frequency==="quincenal"?"Primer pago (día)":"Día del mes"}</label>
                      <input type="number" min="1" max="31" placeholder="Ej: 15" value={paymentForm.dayOfMonth} onChange={e=>setPaymentForm(c=>({...c,dayOfMonth:e.target.value}))}
                        style={{width:"100%",padding:"11px 14px",border:"1px solid var(--line)",borderRadius:"10px",font:"inherit",fontSize:"14px",background:"#faf7f5",outline:"none",boxSizing:"border-box"}}/>
                    </div>
                  </div>
                  {isHome && paymentForm.frequency==="quincenal" && (
                    <div>
                      <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"7px"}}>Segundo pago (día)</label>
                      <input type="number" min="1" max="31" placeholder={paymentForm.dayOfMonth?`Ej: ${Number(paymentForm.dayOfMonth)<=15?Math.min(30,Number(paymentForm.dayOfMonth)+15):Number(paymentForm.dayOfMonth)-15}`:"Ej: 30"}
                        value={paymentForm.day2||""} onChange={e=>setPaymentForm(c=>({...c,day2:e.target.value}))}
                        style={{width:"100%",padding:"11px 14px",border:"1px solid var(--line)",borderRadius:"10px",font:"inherit",fontSize:"14px",background:"#faf7f5",outline:"none",boxSizing:"border-box"}}/>
                      <p style={{margin:"6px 0 0",fontSize:"12px",color:"var(--muted)"}}>Si lo dejas vacío, es 15 días después del primero. En el mes suma {Number(paymentForm.amount)>0?money.format(Number(paymentForm.amount)*2):"el doble"}.</p>
                    </div>
                  )}
                  {isHome && (()=>{
                    const opts=[];
                    let [yy,mm]=_currentMonthKey.split("-").map(Number);
                    for(let i=0;i<7;i++){
                      const key=`${yy}-${String(mm).padStart(2,"0")}`;
                      const label=new Date(yy,mm-1,1).toLocaleDateString("es-CO",{month:"long",year:"numeric"});
                      opts.push({key:i===0?"":key,label:i===0?`Desde este mes (${label})`:`Desde ${label}`});
                      mm++; if(mm>12){mm=1;yy++;}
                    }
                    const cur=paymentForm.startMonth&&paymentForm.startMonth>_currentMonthKey?paymentForm.startMonth:"";
                    return (
                      <div>
                        <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"7px"}}>¿Desde cuándo lo pagas?</label>
                        <select value={cur} onChange={e=>setPaymentForm(c=>({...c,startMonth:e.target.value}))}
                          style={{width:"100%",padding:"11px 14px",border:"1px solid var(--line)",borderRadius:"10px",font:"inherit",fontSize:"14px",background:"#faf7f5",outline:"none",boxSizing:"border-box"}}>
                          {opts.map(o=><option key={o.key||"now"} value={o.key}>{o.label}</option>)}
                        </select>
                        {cur&&<p style={{margin:"6px 0 0",fontSize:"12px",color:"var(--muted)"}}>Antes de ese mes no cuenta en tus fijos ni en tus totales.</p>}
                      </div>
                    );
                  })()}
                  {isHome && (()=>{
                    const auto=essentialRank({name:paymentForm.name,catKey:paymentForm.catKey})>=0;
                    const checked=typeof paymentForm.essential==="boolean"?paymentForm.essential:auto;
                    return (
                      <label style={{display:"flex",alignItems:"flex-start",gap:"8px",fontSize:"13px",color:"var(--ink)",cursor:"pointer"}}>
                        <input type="checkbox" checked={checked} onChange={e=>setPaymentForm(c=>({...c,essential:e.target.checked}))} style={{marginTop:"3px"}}/>
                        <span><strong>Es esencial</strong> · va primero en tu plan del mes (arriendo, servicios, mercado, salud, colegio, mascotas)</span>
                      </label>
                    );
                  })()}
                  {isHome && paymentForm.frequency==="semanal" && Number(paymentForm.amount)>0 && Number(paymentForm.dayOfMonth)>0 && (
                    <p style={{margin:0,fontSize:"12px",color:"var(--muted)"}}>Este mes toca {paymentOccurrences({dayOfMonth:paymentForm.dayOfMonth,frequency:"semanal"},_currentMonthKey).length} veces: {money.format(Number(paymentForm.amount)*paymentOccurrences({dayOfMonth:paymentForm.dayOfMonth,frequency:"semanal"},_currentMonthKey).length)}.</p>
                  )}
                  <button type="submit" className={modalSaving==="payment"?"btn-success":""} style={{padding:"14px",background:"#EFA576",color:"#fff",border:"none",borderRadius:"12px",cursor:"pointer",fontFamily:"inherit",fontSize:"15px",fontWeight:700,marginTop:"2px"}}>{modalSaving==="payment"?"✓ Guardado":"Guardar pago"}</button>
                </form>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );

  function renderDashboard() {
    const todayStr = clockNow.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });
    const timeStr = clockNow.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
    const todayDay = ["D","L","M","X","J","V","S"][new Date().getDay()];
    const urgentLeads = clients.filter((c) => c.status === "Lead caliente");
    const lastPublished = contentItems.filter((i) => i.status === "Publicado" && i.createdAt).sort((a, b) => b.createdAt - a.createdAt)[0];
    const daysSincePublish = lastPublished ? Math.floor((Date.now() - lastPublished.createdAt) / 86400000) : null;
    const urgentHomeTasks = homeTasks.filter((t) => !t.done && t.priority === "Importante");
    const hasAlerts = urgentLeads.length > 0 || (daysSincePublish !== null && daysSincePublish > 3) || urgentHomeTasks.length > 0;

    // ── Gating por modo / trial ──
    const trialActive = isTrialActive; // según el servidor
    const showNegocioPareto = trialActive || !userMode || userMode === "ambas" || userMode === "emprendedora";
    const showHogarPareto   = trialActive || !userMode || userMode === "ambas" || userMode === "mama";

    // ── Pareto Negocio: 80/20 de ingresos ──
    const wonClients = clients.filter((c) => c.status === "Venta ganada" && c.amount > 0).sort((a, b) => b.amount - a.amount);
    const totalWonAmount = wonClients.reduce((s, c) => s + c.amount, 0);
    let paretoCount = 0, paretoCumulative = 0;
    for (const c of wonClients) {
      paretoCumulative += c.amount;
      paretoCount++;
      if (paretoCumulative >= totalWonAmount * 0.8) break;
    }
    const paretoTopClients = wonClients.slice(0, Math.max(paretoCount, 1));
    const paretoPct = wonClients.length ? Math.round((paretoTopClients.length / wonClients.length) * 100) : 0;
    const paretoShareOfIncome = totalWonAmount > 0 ? Math.round((paretoTopClients.reduce((s, c) => s + c.amount, 0) / totalWonAmount) * 100) : 0;

    // ── Top servicios/productos: movements agrupados por clasificación ──
    const incomeByClassification = movements
      .filter(m => m.type === "income" && m.classification)
      .reduce((acc, m) => { acc[m.classification] = (acc[m.classification] || 0) + m.amount; return acc; }, {});
    const topServices = Object.entries(incomeByClassification).sort((a, b) => b[1] - a[1]).slice(0, 5);

    // ── Citas de hoy en el calendario ──
    // Usar fecha local (no UTC) para evitar desfase de timezone
    const _tn = new Date();
    const todayISO = `${_tn.getFullYear()}-${String(_tn.getMonth()+1).padStart(2,"0")}-${String(_tn.getDate()).padStart(2,"0")}`;
    const focusTasks = tasks.filter((t) => !t.done && t.dueDate && t.dueDate <= todayISO).sort((a, b) => taskUrgencyScore(b) - taskUrgencyScore(a)).slice(0, 3);
    const isTodayAppt = (appt) => {
      if (!appt.date) return false;
      const orig = new Date(appt.date + "T00:00:00");
      const tod  = new Date(todayISO  + "T00:00:00");
      if (orig > tod) return false;
      if (!appt.recurrence || appt.recurrence === "none") return appt.date === todayISO;
      if (appt.recurrence === "weekly")  return Math.round((tod - orig) / 86400000) % 7 === 0;
      if (appt.recurrence === "monthly") return orig.getDate() === tod.getDate();
      if (appt.recurrence === "yearly")  return orig.getDate() === tod.getDate() && orig.getMonth() === tod.getMonth();
      return false;
    };
    const TRABAJO_TYPES = new Set(["Trabajo", "Reunión"]);
    const APPT_ICONS = { "Médico":"🩺","Cita":"📋","Colegio":"🎒","Dentista":"🦷","Extracurricular":"⚽","Iglesia":"🙏","Reunión":"🤝","Trabajo":"💼","Pago":"💳","Cumpleaños":"🎂","Otro":"📌" };
    const todayCalAppts = appointments.filter(isTodayAppt).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
    const todayHogar    = todayCalAppts.filter(a => !TRABAJO_TYPES.has(a.type));
    const todayTrabajo  = todayCalAppts.filter(a =>  TRABAJO_TYPES.has(a.type));
    const hasTodayCal   = todayCalAppts.length > 0;

    // ── Carga del día: minutos estimados (sin pedirte nada extra) ──
    const trackWork = userMode !== "mama";
    const trackHome = userMode !== "emprendedora";
    // Sin fecha = rutina de siempre, cuenta para hoy. Con fecha, solo cuenta
    // si ya se cumplió o está por cumplirse (igual que las tareas de negocio).
    const pendingHomeAll = homeTasks.filter(t => !t.done && (!t.dueDate || t.dueDate <= todayISO));
    const pendingBizAll = tasks.filter(t => !t.done && t.dueDate && t.dueDate <= todayISO);
    const homeTaskMinutes = pendingHomeAll.reduce((s,t)=>s+homeTaskEstDuration(t),0);
    const bizTaskMinutes = pendingBizAll.reduce((s,t)=>s+bizTaskEstDuration(t),0);
    const todayHogarMinutes = todayHogar.reduce((s,a)=>s+apptEstDuration(a),0);
    const todayTrabajoMinutes = todayTrabajo.reduce((s,a)=>s+apptEstDuration(a),0);
    const totalHomeMinutes = trackHome ? homeTaskMinutes + todayHogarMinutes : 0;
    const totalWorkMinutes = trackWork ? bizTaskMinutes + todayTrabajoMinutes : 0;
    const totalLoadMinutes = totalHomeMinutes + totalWorkMinutes;
    const freeMinutes = Math.max(0, AWAKE_MINUTES_PER_DAY - totalLoadMinutes);
    const loadPct = Math.min(100, Math.round((totalLoadMinutes / AWAKE_MINUTES_PER_DAY) * 100));
    const dayState = loadPct < 30
      ? { label: "Libre", emoji: "🌿", color: "#1D9E75", bg: "rgba(29,158,117,0.07)", msg: "Tienes el día despejado. Aprovecha para agendar algo pendiente o simplemente disfrutar." }
      : loadPct < 60
      ? { label: "Equilibrada", emoji: "😊", color: "#C9A96E", bg: "rgba(201,169,110,0.08)", msg: "Tienes una carga razonable hoy. Vas bien." }
      : loadPct < 85
      ? { label: "Ocupada", emoji: "💪", color: "#e87b1e", bg: "rgba(232,123,30,0.08)", msg: "Hoy requiere enfoque, pero es manejable. Prueba el temporizador Pomodoro para avanzar sin agobiarte." }
      : { label: "Saturada", emoji: "😮‍💨", color: "#EFA576", bg: "rgba(239,165,118,0.08)", msg: "Tu día está muy cargado. Considera delegar algo o mover lo que pueda esperar a otro día." };

    // ── Progreso de hoy: hechas vs. no hechas + tiempo real por tarea ──
    const isToday = (ts) => ts && new Date(ts).toISOString().slice(0, 10) === todayISO;
    const todayDoneHome = homeTasks.filter((t) => t.done && isToday(t.completedAt));
    const todayDoneBiz  = tasks.filter((t) => t.done && isToday(t.completedAt));
    const todayDoneCount = todayDoneHome.length + todayDoneBiz.length;
    const todayPendingCount = pendingHomeAll.length + pendingBizAll.length;
    // Plan solo-hogar: sin negocio, el progreso de la semana se limita a
    // tareas del hogar (por si quedó algún registro viejo de negocio de
    // antes de cambiar de plan, no debería mezclarse aquí).
    const weekTimeLogs = taskTimeLogs.filter((l) => timestampFromInputDate(l.date) >= weekStart && (userMode !== "mama" || l.taskType !== "biz"));

    // ── Hogar: "Tus 3 de hoy" ──
    const pendingHome = homeTasks.filter((t) => !t.done);
    // Las sugeridas automáticamente sí deben respetar la fecha (igual que
    // Negocio) — si no, "Tus 3 de hoy" mostraba las 3 de más prioridad de
    // TODA la lista, sin importar si su fecha era futura. El swap manual y
    // el override siguen viendo pendingHome completo a propósito, porque ahí
    // la usuaria elige explícitamente qué mostrar hoy sin importar la fecha.
    const pendingHomeDueToday = pendingHome.filter((t) => !t.dueDate || t.dueDate <= todayISO);
    const homePriorityRank = { "Importante": 0, "Normal": 1, "Sin afán": 2 };
    const sortHomePool = (list) => [...list].sort((a, b) => (homePriorityRank[a.priority || "Normal"] - homePriorityRank[b.priority || "Normal"]) || (a.id - b.id));
    const autoTop3 = sortHomePool(pendingHomeDueToday).slice(0, 3);
    const validOverrideIds = (homeFocusOverride && homeFocusOverride.date === todayISO)
      ? homeFocusOverride.ids.filter((id) => pendingHome.some((t) => t.id === id))
      : [];
    let focusHomeTasks = validOverrideIds.length
      ? pendingHome.filter((t) => validOverrideIds.includes(t.id))
      : autoTop3;
    if (focusHomeTasks.length < 3) {
      const extra = autoTop3.filter((t) => !focusHomeTasks.some((f) => f.id === t.id));
      focusHomeTasks = [...focusHomeTasks, ...extra].slice(0, 3);
    }
    const isCustomFocus = validOverrideIds.length > 0;
    const swapHomeFocusTask = (taskId) => {
      const currentIds = focusHomeTasks.map((t) => t.id);
      const candidates = sortHomePool(pendingHome.filter((t) => !currentIds.includes(t.id)));
      if (!candidates.length) return;
      const newIds = currentIds.map((id) => (id === taskId ? candidates[0].id : id));
      setHomeFocusOverride({ date: todayISO, ids: newIds });
    };

    return (
      <section className="panel workspace-panel">
        <div className="db-wrap">

          {/* ── Barra superior ── */}
          <div className="db-top-bar">
            {todayDoneCount > 0 ? (
              <span className="db-top-done-chip">✓ {todayDoneCount} completada{todayDoneCount !== 1 ? "s" : ""} hoy</span>
            ) : (
              <span className="db-top-done-chip db-top-done-chip--empty">Empieza marcando tu primera tarea</span>
            )}
            <button className="db-focus-shortcut" onClick={() => { setPomodoroOpen(true); setToolsFabOpen(false); }}>
              ⏱ Enfocarme ahora
            </button>
          </div>

          {/* ── Registra tus gastos de hoy ── */}
          {(() => {
            const todayRows = homeBudget.filter(r => r.dueDate === todayISO);
            const inToday = todayRows.filter(r => r.type === "Ingreso").reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
            // Una deuda nueva sin abono no es dinero que salió (igual que en Mis Finanzas).
            const outToday = todayRows.filter(r => r.type !== "Ingreso" && r.type !== "Ahorro" && !(r.type === "Deuda" && !r.linkedDebtId))
              .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
            const fromEmail = todayRows.filter(r => r.source === "correo").length;
            const toReview = emailSync.pending.length;
            return (
              <section className="hf-today" aria-labelledby="hf-today-title">
                <div className="hf-today-head">
                  <div>
                    <h3 id="hf-today-title" className="hf-today-title">💸 Registra tus gastos de hoy</h3>
                    <p className="hf-today-sub">
                      {emailSync.connected
                        ? "Lo del banco llega solo. Dicta lo que pagaste en efectivo o te pagaron en mano."
                        : "Dile a Abi en qué gastaste y qué te entró. Toma 10 segundos."}
                    </p>
                  </div>
                </div>
                <div className="hf-today-nums">
                  <div className="hf-today-num"><span>↑ Entró hoy</span><strong className="hf-text-good">{money.format(inToday)}</strong></div>
                  <div className="hf-today-num"><span>↓ Salió hoy</span><strong>{money.format(outToday)}</strong></div>
                </div>
                {(fromEmail > 0 || toReview > 0) && (
                  <p className="hf-today-note">
                    {fromEmail > 0 && `📧 ${fromEmail} ${fromEmail === 1 ? "llegó" : "llegaron"} de tu correo hoy. `}
                    {toReview > 0 && `${toReview} por revisar.`}
                  </p>
                )}
                <div className="hf-today-actions">
                  <button type="button" className="hf-today-mic" onClick={() => setVoiceMoneyOpen(true)}>🎙️ Dictar a Abi</button>
                  <button type="button" className="hf-today-link" onClick={() => { setActiveView("home"); setHomeTab(3); }}>
                    {emailSync.active && !emailSync.connected ? "Conectar mi correo" : "Ver mis finanzas"}
                  </button>
                </div>
              </section>
            );
          })()}

          {/* ── Por revisar del correo: se decide desde el inicio (Hogar o Negocio) ── */}
          <PendingMovementsPanel variant="dashboard" sync={emailSync} money={money} currency={currency} budgetCats={budgetCats}
            onConfirmToHome={confirmPendingToHome} onConfirmToBusiness={confirmPendingToBusiness}
              debts={homeDebts.filter(d => (Number(d.paid) || 0) < (Number(d.total) || 0))} payments={homePayments}
            onSeeAll={() => { setActiveView("home"); setHomeTab(3); }}/>

          {/* ── Carga del día ── */}
          <div className="db-load-grid">
            <div className="db-load-card" style={{background:dayState.bg}}>
              <span className="db-load-card-ico">{dayState.emoji}</span>
              <p className="db-load-card-label">Hoy estás</p>
              <p className="db-load-card-val" style={{color:dayState.color}}>{dayState.label}</p>
              <p className="db-load-card-msg">{dayState.msg}</p>
            </div>
            {trackWork && (
              <div className="db-load-card">
                <span className="db-load-card-ico">💼</span>
                <p className="db-load-card-label">Negocio</p>
                <p className="db-load-card-val">{fmtHrs(totalWorkMinutes)}</p>
                <p className="db-load-card-msg">{pendingBizAll.length+todayTrabajo.length===0?"Nada pendiente hoy":`para cumplir con lo de hoy`}</p>
              </div>
            )}
            {trackHome && (
              <div className="db-load-card">
                <span className="db-load-card-ico">🏠</span>
                <p className="db-load-card-label">Hogar</p>
                <p className="db-load-card-val">{fmtHrs(totalHomeMinutes)}</p>
                <p className="db-load-card-msg">{pendingHomeAll.length+todayHogar.length===0?"Nada pendiente hoy":`para cumplir con lo de hoy`}</p>
              </div>
            )}
            <div className="db-load-card db-load-card--free">
              <span className="db-load-card-ico">🌸</span>
              <p className="db-load-card-label">Tiempo libre</p>
              <p className="db-load-card-val" style={{color:"#1D9E75"}}>{fmtHrs(freeMinutes)}</p>
              <p className="db-load-card-msg">para tu familia o para ti</p>
            </div>
          </div>

          {/* ── Progreso de la semana + tiempo por tarea ── */}
          <div className="db-today-panel">
            <p className="db-today-heading">Progreso de la semana</p>
            {weekTimeLogs.length === 0 ? (
              <div className="db-focus-discover db-focus-discover--compact">
                <span className="db-focus-discover-ico">⏱️</span>
                <div className="db-focus-discover-text">
                  <p className="db-focus-discover-title">¿Cuánto tardas en cada tarea?</p>
                  <p className="db-focus-discover-desc">Activa el Temporizador y vincula una tarea para ver tus tiempos reales aquí.</p>
                </div>
                <button className="db-focus-discover-btn" onClick={() => setPomodoroOpen(true)}>⏱️ Activar</button>
              </div>
            ) : (
              <>
                <p className="db-progress-time-label">Tiempo promedio por tarea</p>
                <DonutFocusChart logs={weekTimeLogs} />
              </>
            )}
          </div>

          {/* ── Panel de Hoy ── */}
          <div className="db-today-panel">
            <p className="db-today-heading">Tu día de hoy</p>
            <div className={`db-today-grid${userMode === "mama" || userMode === "emprendedora" ? " db-today-grid--2col" : ""}`}>

              {/* Agenda */}
              <div className="db-today-col">
                <p className="db-today-label">📅 Agenda</p>
                {todayCalAppts.map(a => (
                  <div key={a.id} className="db-today-appt-row">
                    {a.time && <span className="db-today-appt-time">{a.time}</span>}
                    <span className="db-today-appt-name">{a.title}</span>
                  </div>
                ))}
                {!hasTodayCal && (
                  <p className="db-today-nil">Sin citas hoy</p>
                )}
              </div>

              {/* Hogar */}
              {userMode !== "emprendedora" && (
                <div className="db-today-col">
                  <div className="db-today-col-head">
                    <p className="db-today-label">🌸 Hogar</p>
                    {isCustomFocus && pendingHome.length > 0 && <button type="button" className="db-today-reset-btn" onClick={() => setHomeFocusOverride(null)} title="Reiniciar">↺</button>}
                  </div>
                  {pendingHome.length === 0 && homeTasks.length > 0
                    ? null
                    : homeTasks.length === 0
                    ? null
                    : focusHomeTasks.map(task => (
                        <div key={task.id} className="db-today-task-row">
                          <input type="checkbox" className="check-sm" checked={task.done} onChange={() => toggleHomeTask(task.id)} style={{accentColor:"var(--green)"}} />
                          <span className={`db-today-task-title${task.done ? " db-today-task--done" : ""}`}>{task.title}</span>
                          <button type="button" className="db-today-swap-btn" onClick={() => swapHomeFocusTask(task.id)} title="Cambiar">↻</button>
                        </div>
                      ))
                  }
                  {todayHogar.filter(a => ["Limpieza","Arreglos","Compras"].includes(a.type)).map((a, i) => {
                    const _apptDone = (a.doneApptDates || []).includes(todayISO);
                    return (
                      <div key={a.id} className="db-today-task-row" style={{marginTop: i === 0 && focusHomeTasks.length > 0 ? "8px" : 0}}>
                        <input type="checkbox" className="check-sm" checked={_apptDone} onChange={() => toggleHogarApptDone(a.id, todayISO)} style={{accentColor:"var(--green)"}} />
                        <span className={`db-today-task-title${_apptDone ? " db-today-task--done" : ""}`}>{a.title}</span>
                      </div>
                    );
                  })}
                  {upcomingHomePayments.map((p, i) => {
                    const daysLeft = p.dayOfMonth - _currentDay;
                    const label = daysLeft < 0 ? "Vencido" : daysLeft === 0 ? "Hoy" : `en ${daysLeft} día${daysLeft > 1 ? "s" : ""}`;
                    return (
                      <div key={i} className="db-today-task-row" style={{marginTop: i === 0 ? "8px" : "4px"}}>
                        <span style={{fontSize:"14px",lineHeight:1}}>💳</span>
                        <div style={{minWidth:0,flex:1}}>
                          <span className="db-today-task-title">{p.name}</span>
                          <span style={{display:"block",fontSize:"11px",color: daysLeft <= 0 ? "var(--purple)" : "var(--muted)",marginTop:"2px"}}>{money.format(p.amount)} · {label}</span>
                        </div>
                      </div>
                    );
                  })}
                  {homeTasks.length === 0 && !todayHogar.some(a => a.type === "Limpieza") && upcomingHomePayments.length === 0 && (
                    <button type="button" className="db-today-cta-link" onClick={() => { setActiveView("home"); }}>Agregar tarea del hogar →</button>
                  )}
                </div>
              )}

              {/* Negocio */}
              {userMode !== "mama" && (
                <div className="db-today-col">
                  <p className="db-today-label">💼 Negocio</p>
                  {focusTasks.length === 0
                    ? (tasks.filter(t => !t.done).length > 0
                        ? <p className="db-today-done">✅ Nada urgente para hoy en tu negocio</p>
                        : <button type="button" className="db-today-cta-link" onClick={() => setActiveView("business")}>Agregar tarea de negocio →</button>)
                    : <>
                        {focusTasks.map(task => (
                          <div key={task.id} className="db-today-task-row">
                            <input type="checkbox" className="check-sm" checked={task.done} onChange={() => toggleTask(task.id)} style={{accentColor:"var(--green)"}} />
                            <span className={`db-today-task-title${task.done ? " db-today-task--done" : ""}`}>{task.text}</span>
                            {task.priority === "Importante" && <span className="db-today-urgente">Importante</span>}
                          </div>
                        ))}
                        <button type="button" className="db-today-see-more" onClick={() => setActiveView("business")}>Ver negocio →</button>
                      </>
                  }
                </div>
              )}

            </div>

            {/* Menú de hoy strip */}
            {(()=>{const tm=weekMenu[["D","L","M","X","J","V","S"][new Date().getDay()]]; const hasMenu=tm&&(typeof tm==="string"?tm:Object.values(tm).some(Boolean)); const d=tm&&(typeof tm==="string"?{almuerzo:tm}:tm)||{};
              const MEALS=[["desayuno","🌅","Desayuno"],["almuerzo","🍽️","Almuerzo"],["cena","🌙","Cena"],["snack","🍎","Snack"]];
              return (
                <div className="db-menu-strip">
                  <div className="db-menu-strip-head">
                    <span className="db-menu-strip-title">🍽️ Hoy comerás</span>
                    <button type="button" className="db-menu-strip-cta" onClick={()=>setActiveView("home")}>
                      {hasMenu?"Ver menú →":"Planear con Abi →"}
                    </button>
                  </div>
                  {hasMenu?(
                    <div className="db-menu-items">
                      {MEALS.filter(([key])=>d[key]).map(([key,ico,label])=>(
                        <div key={key} className="db-menu-item">
                          <span className="db-menu-item-ico">{ico}</span>
                          <div className="db-menu-item-text">
                            <span className="db-menu-item-label">{label}</span>
                            <span className="db-menu-item-val">{d[key]}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ):(
                    <p className="db-menu-empty">Aún no planeas qué comer hoy — Abi te ayuda en segundos.</p>
                  )}
                </div>
              );
            })()}
          </div>

          {/* ── Pagos próximos ── */}
          {allUpcomingPayments.length > 0 && (
            <div className="db-payments-alert">
              <div className="db-payments-alert-head">
                <span className="db-payments-alert-icon">💳</span>
                <span className="db-payments-alert-title">Pagos próximos</span>
              </div>
              <div className="db-payments-alert-list">
                {allUpcomingPayments.map((p, i) => {
                  const daysLeft = p.dayOfMonth - _currentDay;
                  const label = daysLeft < 0 ? "Vencido" : daysLeft === 0 ? "Hoy" : `En ${daysLeft} día${daysLeft > 1 ? "s" : ""}`;
                  const isUrgent = daysLeft <= 0;
                  return (
                    <div key={i} className={`db-payments-alert-row${isUrgent ? " urgent" : ""}`}>
                      <div className="db-payments-alert-info">
                        <span className="db-payments-alert-name">{p.name}</span>
                        <span className="db-payments-alert-src">{p.src}</span>
                      </div>
                      <div className="db-payments-alert-right">
                        <span className="db-payments-alert-amt">{money.format(p.amount)}</span>
                        <span className={`db-payments-alert-due${isUrgent ? " urgent" : ""}`}>{label}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Meta del mes + Semana */}
          <div className="db-meta-row">
            <div className="db-meta-card">
              <div className="db-meta-top">
                <span className="db-section-label">Meta del mes</span>
                <span className="db-meta-pct" style={{color: monthlyProgress >= 75 ? "var(--green)" : monthlyProgress >= 50 ? "var(--orange)" : "var(--pink)"}}>{monthlyProgress}%</span>
              </div>
              <div className="db-meta-numbers">
                <strong className="db-meta-income">{money.format(totals.income)}</strong>
                <span className="db-meta-goal">de {money.format(monthlyGoal)}</span>
              </div>
              <Progress value={monthlyProgress} tone={monthlyProgress >= 75 ? "green" : monthlyProgress >= 50 ? "orange" : "pink"} />
              <p className="db-meta-msg">
                {monthlyProgress >= 100 ? "Meta cumplida. &#x1F3C6;" : monthlyProgress >= 75 ? "Vas muy bien, sigue as\xED." : monthlyProgress >= 50 ? "Mitad del camino, t\xFA puedes!" : monthlyProgress >= 25 ? "Buen comienzo, acelera." : "Empieza hoy con una acci\xF3n concreta."}
              </p>
              {recurringMonthlyTotal > 0 && predictedProgress > monthlyProgress && (
                <div className="db-prediction-wrap">
                  <div className="db-prediction-top">
                    <span className="db-prediction-label">💡 Predicción con recurrentes</span>
                    <span className="db-prediction-pct" style={{color: predictedProgress >= 100 ? "var(--green)" : "var(--orange)"}}>{predictedProgress}%</span>
                  </div>
                  <div className="db-prediction-bar-bg">
                    <div className="db-prediction-bar-fill" style={{width:`${predictedProgress}%`}} />
                    <div className="db-prediction-bar-current" style={{left:`${monthlyProgress}%`}} />
                  </div>
                  <p className="db-prediction-msg">
                    {predictedProgress >= 100
                      ? `🎉 Con tus cobros recurrentes llegas a la meta — faltan ${money.format(Math.max(0, monthlyGoal - totals.income))} por cobrar`
                      : `Con cobros recurrentes podrías llegar a ${money.format(predictedIncome)} — te faltan ${money.format(Math.max(0, monthlyGoal - predictedIncome))} para la meta`}
                  </p>
                </div>
              )}
            </div>
            <div className="db-week-card">
              <div className="week-ring" style={{"--value": monthWeekInfo.progress}}>
                <span>Semana</span>
                <strong>{monthWeekInfo.current} de {monthWeekInfo.total}</strong>
                <small>{monthWeekInfo.month}</small>
              </div>
              <p className="db-week-balance" style={{color: totals.profit >= 0 ? "var(--green)" : "var(--pink)"}}>
                {totals.profit >= 0 ? "+" : ""}{money.format(totals.profit)}
              </p>
              <span className="db-week-balance-label">balance del mes</span>
            </div>
          </div>

          {/* Alertas */}
          {hasAlerts && (
            <div className="db-nudges">
              {urgentLeads.length > 0 && (() => {
                const topHotLead = [...urgentLeads].sort((a, b) => (a.lastContact || 0) - (b.lastContact || 0))[0];
                const days = topHotLead.lastContact ? Math.floor((Date.now() - topHotLead.lastContact) / 86400000) : null;
                return (
                  <button className="db-nudge db-nudge--purple" onClick={() => setActiveView("clients")}>
                    🔥 {topHotLead.name}{days !== null ? ` lleva ${days} día${days === 1 ? "" : "s"} sin contacto` : ""} — ábrelo en Mis Clientes
                  </button>
                );
              })()}
              {daysSincePublish !== null && daysSincePublish > 5 && (
                <button className="db-nudge db-nudge--neutral" onClick={() => setActiveView("studio")}>
                  ✦ {daysSincePublish} días sin publicar
                </button>
              )}
              {urgentHomeTasks.length > 0 && (
                <button className="db-nudge db-nudge--neutral" onClick={() => setActiveView("home")}>
                  🏠 {urgentHomeTasks.length} tarea{urgentHomeTasks.length > 1 ? "s" : ""} urgente{urgentHomeTasks.length > 1 ? "s" : ""} en hogar
                </button>
              )}
            </div>
          )}

        </div>
      </section>
    );
  }

  function renderBusiness() {
    const brandComplete = !!(brandProfile.queOfreces && brandProfile.transformacion);

    // Salud del mes — un solo numero + una frase humana + una accion
    const healthColor = totals.profit >= 0 && monthlyProgress >= 75 ? "#2DBE8C"
      : totals.profit >= 0 || monthlyProgress >= 50 ? "#e87b1e" : "#EFA576";
    const heroStatus = totals.profit >= 0 && monthlyProgress >= 75
      ? { emoji: "💚", msg: "Vas muy bien este mes. Sigue así." }
      : totals.profit >= 0
      ? { emoji: "⚠️", msg: "Vas en positivo, pero aún no llegas a tu meta del mes." }
      : { emoji: "🚨", msg: "Este mes vas en números rojos. Vale la pena revisar en qué se está yendo el dinero." };

    // Semana actual vs anterior
    const weekBounds = (offset) => {
      const now = new Date();
      const day = now.getDay();
      const mon = new Date(now); mon.setDate(now.getDate() - (day === 0 ? 6 : day - 1) + offset * 7); mon.setHours(0,0,0,0);
      const sun = new Date(mon); sun.setDate(mon.getDate() + 6); sun.setHours(23,59,59,999);
      return { start: mon.getTime(), end: sun.getTime() };
    };
    const thisWeek = weekBounds(0);
    const lastWeek = weekBounds(-1);
    const inWeek = (m, w) => { const ts = timestampFromInputDate(m.date || m.createdAt); return ts >= w.start && ts <= w.end; };
    const twMovs = sortedMovements.filter(m => inWeek(m, thisWeek));
    const lwMovs = sortedMovements.filter(m => inWeek(m, lastWeek));
    const twIncome  = twMovs.filter(m => m.type === "income").reduce((s,m) => s + m.amount, 0);
    const lwIncome  = lwMovs.filter(m => m.type === "income").reduce((s,m) => s + m.amount, 0);
    const twChange  = lwIncome > 0 ? Math.round(((twIncome - lwIncome) / lwIncome) * 100) : null;
    const twWon     = clients.filter(c => c.status === "Venta ganada" && inWeek({date: c.updatedAt || c.lastContact || c.createdAt}, thisWeek)).length;
    const twContacts = Object.values(contactLog).filter(e => { const ts = timestampFromInputDate(e.date); return ts >= thisWeek.start && ts <= thisWeek.end; }).length;

    // Racha de registro — días consecutivos con al menos un movimiento
    const streakDays = (() => {
      const datesWithMovs = new Set(movements.map(m => inputDateFromValue(m.date || m.createdAt)));
      let count = 0;
      const d = new Date(); d.setHours(0,0,0,0);
      while (datesWithMovs.has(d.toISOString().slice(0,10))) { count++; d.setDate(d.getDate()-1); }
      return count;
    })();

    // Buenas noticias primero, lo que necesita atención después — siempre con accion
    const hotLeads = clients.filter(c => c.status === "Lead caliente").length;
    const goodNews = [];
    if (streakDays >= 3)             goodNews.push({ msg: `🔥 Llevas ${streakDays} días seguidos registrando — gran constancia.` });
    if (hotLeads >= 3)               goodNews.push({ msg: `✨ Tienes ${hotLeads} leads calientes esperando seguimiento.`, action: "clients", actionLabel: "Ir a Clientes →" });
    if (twChange !== null && twChange >= 0) goodNews.push({ msg: `📈 Esta semana vendiste ${twChange}% más que la anterior.` });

    const attention = [];
    if (twIncome < weeklyGoal * 0.5) attention.push({ tone: "red",    msg: `Ingresos de la semana por debajo del 50% de tu meta (${money.format(twIncome)} de ${money.format(weeklyGoal)})` });
    if (twContacts < 3)              attention.push({ tone: "orange", msg: `Solo ${twContacts} contactos esta semana. Apunta a 5+ para mantener el pipeline activo.` });

    // Insights automáticos
    const autoInsights = [];
    const incomeByDay = {};
    twMovs.filter(m => m.type === "income").forEach(m => {
      const d = (parseDateValue(m.date || m.createdAt) || new Date()).toLocaleDateString("es", { weekday: "long" });
      incomeByDay[d] = (incomeByDay[d] || 0) + m.amount;
    });
    const bestDay = Object.entries(incomeByDay).sort((a,b) => b[1]-a[1])[0];
    if (bestDay) autoInsights.push(`Mejor día esta semana: ${bestDay[0]} con ${money.format(bestDay[1])}.`);
    const srcCounts = clients.reduce((acc,c) => { const s = c.source||"Sin fuente"; acc[s]=(acc[s]||0)+1; return acc; }, {});
    const topSrc = Object.entries(srcCounts).sort((a,b)=>b[1]-a[1])[0];
    if (topSrc) autoInsights.push(`Tu fuente top de clientes: ${topSrc[0]} (${topSrc[1]} ${topSrc[1]===1?"cliente":"clientes"}).`);

    // Fuentes de ingreso — conectadas via category, con meta sugerida si no hay una puesta
    const incomeBySource = incomeSources.map(src => {
      const srcMovs = movements.filter(m => m.type==="income" && m.category===src.name);
      const actual = srcMovs.reduce((s,m)=>s+m.amount,0);
      let goal = src.monthlyGoal, isAutoGoal = false;
      if (!goal) {
        const monthsSeen = new Set(srcMovs.map(m => (m.date||"").slice(0,7))).size;
        if (monthsSeen > 0) { goal = Math.round(actual / monthsSeen); isAutoGoal = true; }
      }
      const progress = goal > 0 ? Math.min(Math.round((actual/goal)*100),100) : 0;
      return { ...src, actual, progress, goal, isAutoGoal };
    });

    // Meta de ventas
    const salesGoalProgress = salesGoal > 0 ? Math.min(Math.round((wonSalesTotal/salesGoal)*100),100) : 0;

    // Gastos por categoría — "En qué se va el dinero"
    const expensesByCategory = {};
    movements.filter(m => m.type==="expense").forEach(m => { const c=m.category||"Sin categoría"; expensesByCategory[c]=(expensesByCategory[c]||0)+m.amount; });
    const topExpenseCategories = Object.entries(expensesByCategory).sort((a,b)=>b[1]-a[1]).slice(0,5);

    // Top / bottom fuente de ingreso — el servicio que mas y el que menos genera
    const rankedSources = incomeBySource.filter(s => s.actual > 0).sort((a,b) => b.actual - a.actual);
    const topSource = rankedSources[0] || null;
    const bottomSource = rankedSources.length > 1 ? rankedSources[rankedSources.length - 1] : null;

    const inp = { border:"1px solid var(--line)", borderRadius:"8px", padding:"8px 12px", fontSize:"14px", fontFamily:"inherit", outline:"none", background:"#fff", width:"100%" };
    const TABS_BIZ = ["Hoy", "Tareas", "Revenue"];
    const sortedBizTasks = [...tasks].sort((a, b) => (a.done === b.done ? taskUrgencyScore(b) - taskUrgencyScore(a) : a.done ? 1 : -1));
    const pendingBizTasksCount = tasks.filter(t => !t.done).length;

    // ── Hoy: tareas de hoy, agenda de hoy, ingreso de hoy ──
    const _tnBiz = new Date();
    const todayISOBiz = `${_tnBiz.getFullYear()}-${String(_tnBiz.getMonth()+1).padStart(2,"0")}-${String(_tnBiz.getDate()).padStart(2,"0")}`;
    const todayBizTasks = sortedBizTasks.filter(t => !t.done && t.dueDate === todayISOBiz);
    const overdueBizTasks = sortedBizTasks.filter(t => !t.done && t.dueDate && t.dueDate < todayISOBiz);
    const TRABAJO_TYPES_BIZ = new Set(["Trabajo", "Reunión"]);
    const isTodayApptBiz = (appt) => {
      if (!appt.date) return false;
      const orig = new Date(appt.date + "T00:00:00");
      const tod  = new Date(todayISOBiz + "T00:00:00");
      if (orig > tod) return false;
      if (!appt.recurrence || appt.recurrence === "none") return appt.date === todayISOBiz;
      if (appt.recurrence === "weekly")  return Math.round((tod - orig) / 86400000) % 7 === 0;
      if (appt.recurrence === "monthly") return orig.getDate() === tod.getDate();
      if (appt.recurrence === "yearly")  return orig.getDate() === tod.getDate() && orig.getMonth() === tod.getMonth();
      return false;
    };
    const todayBizAppts = appointments.filter(a => TRABAJO_TYPES_BIZ.has(a.type) && isTodayApptBiz(a)).sort((a,b) => (a.time||"").localeCompare(b.time||""));
    const todayMovs = movements.filter(m => inputDateFromValue(m.date || m.createdAt) === todayISOBiz);
    const todayIncome = todayMovs.filter(m => m.type==="income").reduce((s,m)=>s+m.amount,0);
    const todayExpense = todayMovs.filter(m => m.type==="expense").reduce((s,m)=>s+m.amount,0);

    // ── Semana: tareas + reuniones por área, solo la semana actual (no tareas a >30 días) ──
    const APPT_TYPE_TO_BIZ_CAT = { "Reunión": "Ventas y clientes", "Trabajo": "Operación y servicio" };
    const apptInWeek = (a, week) => {
      if (!a.date) return false;
      const orig = new Date(a.date + "T00:00:00");
      for (let t = week.start; t <= week.end; t += 86400000) {
        const d = new Date(t);
        if (orig > d) continue;
        if ((!a.recurrence || a.recurrence === "none") && a.date === inputDateFromValue(t)) return true;
        if (a.recurrence === "weekly" && Math.round((d - orig) / 86400000) % 7 === 0) return true;
        if (a.recurrence === "monthly" && orig.getDate() === d.getDate()) return true;
        if (a.recurrence === "yearly" && orig.getDate() === d.getDate() && orig.getMonth() === d.getMonth()) return true;
      }
      return false;
    };
    const weekApptsByCat = {};
    appointments.filter(a => APPT_TYPE_TO_BIZ_CAT[a.type] && apptInWeek(a, thisWeek)).forEach(a => {
      const cat = APPT_TYPE_TO_BIZ_CAT[a.type];
      (weekApptsByCat[cat] = weekApptsByCat[cat] || []).push(a);
    });
    const weekTasksByCat = {};
    tasks.filter(t => !t.done && t.dueDate && timestampFromInputDate(t.dueDate) >= thisWeek.start && timestampFromInputDate(t.dueDate) <= thisWeek.end).forEach(t => {
      const cat = t.category || "Otro";
      (weekTasksByCat[cat] = weekTasksByCat[cat] || []).push(t);
    });

    return (
      <section className="panel workspace-panel">
        <div className="section-title">
          <h2>Mi Negocio 💼</h2>
          <p>Tu negocio, en una sola mirada.</p>
        </div>

        {/* Sub-tab nav */}
        <div className="biz-tab-nav" style={{"--tab-idx": businessTab}}>
          {TABS_BIZ.map((label,i) => (
            <button key={i} type="button" onClick={() => setBusinessTab(i)} style={{
              flex:1, padding:"9px 0", borderRadius:"8px", border:"none",
              background: "transparent",
              cursor:"pointer", fontFamily:"inherit", fontSize:"13px",
              fontWeight: businessTab===i ? 700 : 400,
              color: businessTab===i ? "var(--ink)" : "var(--muted)",
              boxShadow: "none",
              transition:"all 0.15s ease",
            }}>{label}</button>
          ))}
        </div>

        {/* ── HOY ── */}
        {businessTab === 0 && (
          <div key="biz-tab-0" className="tab-content-anim">
            <div className="home-today-grid">
              <div className="home-today-card">
                <span className="home-today-card-ico">📋</span>
                <p className="home-today-card-label">Tareas de hoy</p>
                {(todayBizTasks.length + overdueBizTasks.length) === 0 ? (
                  <p className="home-today-card-empty">Sin tareas para hoy</p>
                ) : (
                  <div style={{display:"grid",gap:"4px"}}>
                    {[...overdueBizTasks, ...todayBizTasks].slice(0,4).map(task => (
                      <label key={task.id} style={{display:"flex",alignItems:"center",gap:"6px",cursor:"pointer"}}>
                        <input type="checkbox" checked={task.done} onChange={() => toggleTask(task.id)} style={{accentColor:"#1D9E75",flexShrink:0}} />
                        <span style={{flex:1,minWidth:0,fontSize:"13px",color:"var(--ink)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{task.text}</span>
                        <span style={{flexShrink:0,fontSize:"11px",fontWeight:700,color:"var(--muted)",background:"rgba(0,0,0,0.05)",padding:"2px 7px",borderRadius:"10px"}}>{fmtHrs(bizTaskEstDuration(task))}</span>
                      </label>
                    ))}
                  </div>
                )}
                <button type="button" className="home-today-card-btn" style={{color:"#1D9E75"}} onClick={() => setBusinessTab(1)}>Ver tareas →</button>
              </div>

              <div className="home-today-card">
                <span className="home-today-card-ico">📅</span>
                <p className="home-today-card-label">Agenda de hoy</p>
                {todayBizAppts.length === 0 ? (
                  <p className="home-today-card-empty">Sin reuniones hoy</p>
                ) : (
                  <div style={{display:"grid",gap:"4px"}}>
                    {todayBizAppts.slice(0,4).map(a => (
                      <p key={a.id} style={{margin:0,fontSize:"13px",color:"var(--ink)"}}>{a.time && <strong>{a.time} · </strong>}{a.title}</p>
                    ))}
                  </div>
                )}
                <button type="button" className="home-today-card-btn" style={{color:"#0EA5E9"}} onClick={() => setShowCalendar(true)}>Ver calendario →</button>
              </div>

              <div className="home-today-card home-today-card--revenue">
                <div className="home-today-card-menu-top">
                  <span className="home-today-card-ico">💰</span>
                </div>
                <p className="home-today-card-label" style={{color:"rgba(255,255,255,0.75)"}}>Ingreso de hoy</p>
                <p className="home-today-card-val" style={{color:"#fff"}}>{money.format(todayIncome)}</p>
                {todayExpense > 0 && <p style={{margin:0,fontSize:"12px",color:"rgba(255,255,255,0.75)"}}>Gastos hoy: {money.format(todayExpense)}</p>}
                <button type="button" className="home-today-card-menu-cta" onClick={() => setShowMovementModal(true)}>+ Registrar movimiento</button>
              </div>
            </div>

            {upcomingPayments.length > 0 && (
              <div className="biz-upcoming-payments">
                <p className="biz-upcoming-title">💳 Cobros próximos (7 días)</p>
                {upcomingPayments.map(c => {
                  const day = Number(c.paymentDay) || 1;
                  const daysUntil = day - _currentDay;
                  return (
                    <div key={c.id} className="biz-upcoming-row">
                      <div>
                        <span className="biz-upcoming-name">{c.name}</span>
                        <span className="biz-upcoming-service"> · {c.service}</span>
                      </div>
                      <div style={{display:"flex",gap:"8px",alignItems:"center"}}>
                        <span className="biz-upcoming-amount">{money.format(c.amount)}</span>
                        <span className="biz-upcoming-day" style={{color: daysUntil === 0 ? "#EFA576" : daysUntil <= 2 ? "#D97706" : "#1D9E75"}}>
                          {daysUntil === 0 ? "Hoy" : daysUntil === 1 ? "Mañana" : `Día ${day}`}
                        </span>
                      </div>
                    </div>
                  );
                })}
                <p className="biz-upcoming-total">Total a cobrar: <strong>{money.format(upcomingPayments.reduce((s,c)=>s+c.amount,0))}</strong></p>
              </div>
            )}
            <RecentProgressCard doneItems={tasks.filter(t => t.done && t.completedAt)} color="#1D9E75" />
          </div>
        )}

        {/* ── SEMANA ── */}
        {/* ── TAREAS ── */}
        {businessTab === 1 && (
          <div key="biz-tab-1" className="tab-content-anim">
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"16px",flexWrap:"wrap",gap:"8px"}}>
              <div>
                <h3 style={{margin:"0 0 2px"}}>Tareas por área</h3>
                <p className="helper-copy" style={{margin:0}}>Las áreas que toda emprendedora que arranca sola debe atender.</p>
              </div>
              <button type="button" className="fin-add-btn" onClick={() => setShowBizTaskModal(true)}>+ Nueva tarea</button>
            </div>

            {pendingBizTasksCount === 0 ? (
              <div className="card" style={{padding:"28px",textAlign:"center",background:"linear-gradient(135deg,#fdf9f6,#fef4f0)",border:"2px dashed #e8d5c4"}}>
                <p style={{fontSize:"32px",margin:"0 0 10px"}}>🌱</p>
                <h3 style={{margin:"0 0 6px",fontSize:"16px"}}>Sin tareas pendientes</h3>
                <p style={{margin:"0 0 16px",fontSize:"13px",color:"var(--muted)"}}>Agrega tu primera tarea por área de tu negocio.</p>
                <button type="button" className="fin-add-btn" onClick={() => setShowBizTaskModal(true)}>+ Nueva tarea</button>
              </div>
            ) : (
              <div className="biz-task-area-grid">
                {BIZ_CAT_CONFIG.map(cat => {
                  const catTasks = sortedBizTasks.filter(t => (t.category || "Otro") === cat.key);
                  if (!catTasks.length) return null;
                  const catDone = catTasks.filter(t => t.done).length;
                  return (
                    <div key={cat.key} className="biz-task-area-card" style={{background:cat.bg, borderColor:`${cat.color}26`}}>
                      <div className="biz-task-area-head">
                        <span style={{fontSize:"20px"}}>{cat.emoji}</span>
                        <span className="biz-task-area-count" style={{color:cat.color, background:`${cat.color}1c`}}>{catDone}/{catTasks.length}</span>
                      </div>
                      <p className="biz-task-area-title">{cat.key}</p>
                      <div className="biz-task-area-list">
                        {catTasks.map(task => {
                          const days = task.dueDate ? Math.floor((timestampFromInputDate(task.dueDate) - Date.now()) / 86400000) : null;
                          const dueColor = days === null ? "var(--muted)" : days < 0 ? "#EFA576" : days === 0 ? "#e87b1e" : "var(--muted)";
                          const dueLabel = days === null ? null : days < 0 ? `Vencida ${Math.abs(days)}d` : days === 0 ? "Hoy" : days === 1 ? "Mañana" : `En ${days}d`;
                          return (
                            <div key={task.id} className="biz-task-area-row">
                              <input type="checkbox" checked={task.done} onChange={() => toggleTask(task.id)} style={{accentColor:cat.color, flexShrink:0}} />
                              <div style={{flex:1, minWidth:0}}>
                                <span style={{fontSize:"13px", fontWeight:600, color:task.done?"var(--muted)":"var(--ink)", textDecoration:task.done?"line-through":"none"}}>{task.text}</span>
                                <div style={{display:"flex",gap:"6px",flexWrap:"wrap"}}>
                                  {task.priority === "Importante" && <small style={{color:"#EFA576",fontWeight:700}}>⭐</small>}
                                  {dueLabel && <small style={{color:dueColor,fontWeight:600}}>{dueLabel}</small>}
                                  {task.recurrence && task.recurrence !== "none" && <small style={{color:"var(--muted)",fontWeight:600}}>↻ {task.recurrence === "weekly" ? "semanal" : "mensual"}</small>}
                                </div>
                              </div>
                              <button type="button" onClick={() => openEditTask(task)} title="Editar tarea"
                                style={{border:"none",background:"none",color:"var(--muted)",cursor:"pointer",fontSize:"13px",flexShrink:0,padding:"0 2px"}}>✎</button>
                              <button type="button" onClick={() => confirmDelete("¿Eliminar esta tarea?", () => deleteTask(task.id))}
                                style={{border:"none",background:"none",color:"var(--muted)",cursor:"pointer",fontSize:"15px",flexShrink:0,padding:"0 2px"}}>×</button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* ── Modal: Nueva/Editar tarea ── */}
            {showBizTaskModal && (
              <div className="app-modal-backdrop" onClick={e => e.target===e.currentTarget && (setShowBizTaskModal(false),setEditingTaskId(null),setTaskForm(blankTaskForm))}>
                <div className="app-modal-card" style={{width:"min(440px,100%)"}}>
                  <div className="app-modal-head">
                    <div>
                      <p className="app-modal-head-eyebrow">Mi Negocio</p>
                      <p className="app-modal-head-title">{editingTaskId ? "Editar tarea" : "Nueva tarea"}</p>
                    </div>
                    <button type="button" className="app-modal-close" onClick={() => {setShowBizTaskModal(false);setEditingTaskId(null);setTaskForm(blankTaskForm);}} aria-label="Cerrar">✕</button>
                  </div>
                  <form onSubmit={addTask} style={{padding:"20px 22px",display:"flex",flexDirection:"column",gap:"14px"}}>
                    <div>
                      <label className="app-form-label">Tarea</label>
                      <input autoFocus placeholder="¿Qué necesitas hacer?" value={taskForm.text}
                        onChange={e => updateTaskForm("text", e.target.value)}
                        className="app-form-input" />
                    </div>
                    <div>
                      <label className="app-form-label">Área</label>
                      <select value={taskForm.category} onChange={e => updateTaskForm("category", e.target.value)} className="app-form-input">
                        {BIZ_CAT_CONFIG.map(c => <option key={c.key} value={c.key}>{c.emoji} {c.key}</option>)}
                      </select>
                    </div>

                    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"10px"}}>
                      <div>
                        <label className="app-form-label">Fecha <span style={{fontWeight:400,textTransform:"none"}}>(opcional)</span></label>
                        <input type="date" value={taskForm.dueDate} onChange={e => updateTaskForm("dueDate", e.target.value)} className="app-form-input" />
                      </div>
                      <div>
                        <label className="app-form-label">¿Se repite?</label>
                        <select value={taskForm.recurrence} onChange={e => updateTaskForm("recurrence", e.target.value)} className="app-form-input">
                          <option value="none">No se repite</option>
                          <option value="weekly">Cada semana</option>
                          <option value="monthly">Cada mes</option>
                        </select>
                      </div>
                    </div>
                    {taskForm.recurrence!=="none"&&taskForm.dueDate&&(
                      <p className="helper-copy" style={{margin:"-8px 0 0"}}>
                        ↻ Se repite cada {WEEKDAY_NAMES[new Date(taskForm.dueDate+"T12:00:00").getDay()]}{taskForm.recurrence==="monthly"?" del mes":""}.
                      </p>
                    )}

                    <div>
                      <label className="app-form-label">Prioridad</label>
                      <div style={{display:"flex",gap:"6px"}}>
                        {[["Importante","⭐","#EFA576"],["Normal","🟡","#D97706"],["Sin afán","🌿","#1D9E75"]].map(([p,ico,color])=>(
                          <button key={p} type="button" onClick={()=>updateTaskForm("priority",p)}
                            style={{flex:1,padding:"9px 4px",borderRadius:"10px",border:`2px solid ${taskForm.priority===p?color:"var(--line)"}`,background:taskForm.priority===p?`${color}14`:"#fff",cursor:"pointer",fontFamily:"inherit",fontSize:"11px",fontWeight:600,display:"flex",flexDirection:"column",alignItems:"center",gap:"3px",transition:"all 0.15s"}}>
                            <span>{ico}</span><span style={{color:taskForm.priority===p?color:"var(--muted)",textAlign:"center"}}>{p}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="app-form-label">Duración estimada <span style={{fontWeight:400,textTransform:"none"}}>(opcional)</span></label>
                      <div className="dur-pills">
                        {[
                          {label:"15 min",val:15},{label:"30 min",val:30},{label:"45 min",val:45},
                          {label:"1 h",val:60},{label:"2 h",val:120},
                        ].map(({label,val})=>(
                          <button key={label} type="button"
                            className={`dur-pill${taskForm.duration===val?" dur-pill--sel":""}`}
                            onClick={()=>updateTaskForm("duration", taskForm.duration===val?"":val)}>
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button type="submit" className="app-modal-submit">{editingTaskId ? "Guardar cambios" : "Guardar tarea"}</button>
                  </form>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── REVENUE ── */}
        {businessTab === 2 && (
          <div key="biz-tab-2" className="tab-content-anim">{(()=>{
            const bizPaymentsBudget = bizPayments.reduce((s,p)=>s+p.amount,0);
            const incomeTarget = monthlyGoal;
            const incomeProgress2 = incomeTarget>0?Math.min(100,Math.round((totals.income/incomeTarget)*100)):0;
            const spendProgress2 = bizPaymentsBudget>0?Math.min(100,Math.round((totals.expenses/bizPaymentsBudget)*100)):0;
            const incomeBarColor2 = incomeProgress2>=75?"#1D9E75":incomeProgress2>=40?"#D97706":"#EFA576";
            const spendBarColor2 = spendProgress2>=100?"#DC2626":spendProgress2>=85?"#D97706":"#1D9E75";
            const projBalance = incomeTarget>0&&bizPaymentsBudget>0 ? incomeTarget-bizPaymentsBudget : null;
            return (<>

            {/* ── Presupuesto del negocio ── */}
            <div className="card" style={{padding:"20px",marginBottom:"14px"}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:"16px",flexWrap:"wrap",gap:"8px"}}>
                <div>
                  <h3 style={{margin:"0 0 2px",fontSize:"15px",fontWeight:700}}>📊 Presupuesto del negocio</h3>
                  <p style={{margin:0,fontSize:"12px",color:"var(--muted)"}}>Proyección vs lo registrado este mes</p>
                </div>
                <div style={{display:"flex",gap:"8px",alignItems:"center",flexWrap:"wrap"}}>
                  {streakDays>0&&<span className="biz-streak-badge">🔥 {streakDays}d registrando</span>}
                  <button type="button" className="fin-add-btn fin-add-btn--green" onClick={()=>setShowMovementModal(true)}>+ Registrar</button>
                </div>
              </div>

              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"12px"}}>
                {/* Ingresos */}
                <div style={{padding:"14px",background:"rgba(47,159,112,0.05)",borderRadius:"12px",border:"1px solid rgba(47,159,112,0.18)"}}>
                  <p style={{margin:"0 0 10px",fontSize:"10px",fontWeight:700,color:"#1D9E75",textTransform:"uppercase",letterSpacing:"0.6px"}}>↑ Ingresos</p>
                  <p style={{margin:"0 0 2px",fontSize:"22px",fontWeight:800,color:"#1D9E75",lineHeight:1}}>{money.format(totals.income)}</p>
                  <p style={{margin:"0 0 10px",fontSize:"11px",color:"var(--muted)"}}>registrado este mes</p>
                  {incomeTarget>0?(
                    <>
                      <div style={{height:"6px",background:"rgba(0,0,0,0.07)",borderRadius:"3px",overflow:"hidden",marginBottom:"5px"}}>
                        <div style={{height:"100%",width:`${incomeProgress2}%`,background:incomeBarColor2,borderRadius:"3px",transition:"width 0.5s"}}/>
                      </div>
                      <div style={{display:"flex",justifyContent:"space-between",fontSize:"11px"}}>
                        <span style={{color:"var(--muted)"}}>Meta: {money.format(incomeTarget)}</span>
                        <span style={{fontWeight:700,color:incomeBarColor2}}>{incomeProgress2}%</span>
                      </div>
                      {totals.income<incomeTarget&&(
                        <p style={{margin:"6px 0 0",fontSize:"11px",color:"#D97706",fontWeight:600}}>Falta {money.format(incomeTarget-totals.income)}</p>
                      )}
                    </>
                  ):(
                    <p style={{margin:"4px 0 0",fontSize:"11px",color:"var(--muted)",fontStyle:"italic"}}>Define tu meta en configuración.</p>
                  )}
                </div>

                {/* Gastos */}
                <div style={{padding:"14px",background:"rgba(220,38,38,0.03)",borderRadius:"12px",border:"1px solid rgba(220,38,38,0.12)"}}>
                  <p style={{margin:"0 0 10px",fontSize:"10px",fontWeight:700,color:"#DC2626",textTransform:"uppercase",letterSpacing:"0.6px"}}>↓ Gastos</p>
                  <p style={{margin:"0 0 2px",fontSize:"22px",fontWeight:800,color:"#DC2626",lineHeight:1}}>{money.format(totals.expenses)}</p>
                  <p style={{margin:"0 0 10px",fontSize:"11px",color:"var(--muted)"}}>registrado este mes</p>
                  {bizPaymentsBudget>0?(
                    <>
                      <div style={{height:"6px",background:"rgba(0,0,0,0.07)",borderRadius:"3px",overflow:"hidden",marginBottom:"5px"}}>
                        <div style={{height:"100%",width:`${spendProgress2}%`,background:spendBarColor2,borderRadius:"3px",transition:"width 0.5s"}}/>
                      </div>
                      <div style={{display:"flex",justifyContent:"space-between",fontSize:"11px"}}>
                        <span style={{color:"var(--muted)"}}>Presupuesto fijo: {money.format(bizPaymentsBudget)}</span>
                        <span style={{fontWeight:700,color:spendBarColor2}}>{spendProgress2}%</span>
                      </div>
                      {totals.expenses>bizPaymentsBudget&&(
                        <p style={{margin:"6px 0 0",fontSize:"11px",color:"#DC2626",fontWeight:600}}>Excedido en {money.format(totals.expenses-bizPaymentsBudget)}</p>
                      )}
                    </>
                  ):(
                    <p style={{margin:"4px 0 0",fontSize:"11px",color:"var(--muted)",fontStyle:"italic"}}>Agrega pagos fijos para ver presupuesto.</p>
                  )}
                </div>
              </div>

              {/* Balance */}
              <div style={{marginTop:"14px",paddingTop:"14px",borderTop:"1px solid var(--line)",display:"flex",flexWrap:"wrap",gap:"10px",justifyContent:"space-between",alignItems:"center"}}>
                {projBalance!==null&&(
                  <div style={{display:"flex",alignItems:"center",gap:"6px"}}>
                    <span style={{fontSize:"12px",color:"var(--muted)"}}>Balance proyectado:</span>
                    <strong style={{fontSize:"14px",color:projBalance>=0?"#1D9E75":"#DC2626"}}>{projBalance>=0?"+":""}{money.format(projBalance)}</strong>
                  </div>
                )}
                <div style={{display:"flex",alignItems:"center",gap:"6px"}}>
                  <span style={{fontSize:"12px",color:"var(--muted)"}}>Ganancia real:</span>
                  <strong style={{fontSize:"14px",color:totals.profit>=0?"#1D9E75":"#DC2626"}}>{totals.profit>=0?"+":""}{money.format(totals.profit)}</strong>
                </div>
                <div style={{display:"flex",alignItems:"center",gap:"6px"}}>
                  <span style={{fontSize:"11px",padding:"3px 8px",borderRadius:"6px",background:totals.profit>=0&&monthlyProgress>=75?"rgba(29,158,117,0.1)":totals.profit>=0?"rgba(216,119,6,0.1)":"rgba(220,38,38,0.07)",color:healthColor,fontWeight:600}}>{heroStatus.emoji} {heroStatus.msg}</span>
                </div>
              </div>
            </div>

            </>);
          })()}

            {/* ── Tus movimientos ── */}
            <div className="card movement-card" style={{marginBottom:"14px"}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"14px",flexWrap:"wrap",gap:"8px"}}>
                <h3 style={{margin:0}}>Tus movimientos</h3>
                <div style={{display:"flex",gap:"8px"}}>
                  <button type="button" onClick={exportMovementsToExcel}
                    style={{padding:"6px 14px",border:"1px solid var(--line)",background:"#fff",borderRadius:"8px",cursor:"pointer",fontFamily:"inherit",fontSize:"12px",fontWeight:700}}>📊 Excel</button>
                  <button type="button" onClick={exportMovementsToPdf}
                    style={{padding:"6px 14px",border:"1px solid var(--line)",background:"#fff",borderRadius:"8px",cursor:"pointer",fontFamily:"inherit",fontSize:"12px",fontWeight:700}}>📄 PDF</button>
                </div>
              </div>
              {sortedMovements.length === 0 && <p style={{color:"var(--muted)",fontSize:"14px"}}>Sin movimientos registrados aún.</p>}
              {sortedMovements.slice(0, bizHistoryLimit).map(m => (
                <div className="movement-row" key={m.id}>
                  <span className={m.type}>{m.type==="income"?"+":"-"}</span>
                  <div>
                    <strong>{m.description}</strong>
                    <small>{m.classification} · {m.category} · {m.bank||"Sin banco"}</small>
                    <small>Fecha: {formatShortDate(m.date||m.createdAt)}</small>
                    {bizNoteEdit?.id===m.id ? (
                      <form className="biz-note-form" onSubmit={e=>{e.preventDefault();const note=bizNoteEdit.text.trim().slice(0,140);setMovements(c=>c.map(i=>i.id===m.id?{...i,note}:i));setBizNoteEdit(null);}}>
                        <input className="hf-movs-note" autoFocus value={bizNoteEdit.text} maxLength={140} placeholder="Nota: factura, cliente, proveedor…"
                          aria-label={`Nota de ${m.description}`} onChange={e=>setBizNoteEdit(n=>({...n,text:e.target.value}))}/>
                        <button type="submit" className="hf-btn hf-btn--accent">Guardar</button>
                        <button type="button" className="hf-link" onClick={()=>setBizNoteEdit(null)}>Cancelar</button>
                      </form>
                    ) : (
                      <button type="button" className="biz-note-btn" onClick={()=>setBizNoteEdit({id:m.id,text:m.note||""})}>
                        {m.note ? `📝 ${m.note}` : "📝 Agregar nota"}
                      </button>
                    )}
                  </div>
                  <input className="movement-date-input" type="date" value={inputDateFromValue(m.date||m.createdAt)}
                    onChange={e=>updateMovementDate(m.id,e.target.value)} aria-label={`Fecha de ${m.description}`} />
                  <b>{money.format(m.amount)}</b>
                  <button className="row-delete" type="button"
                    onClick={()=>confirmDelete("¿Eliminar este movimiento?",()=>setMovements(c=>c.filter(i=>i.id!==m.id)))}>×</button>
                </div>
              ))}
              {sortedMovements.length > bizHistoryLimit && (
                <button type="button" className="biz-detail-toggle" style={{marginTop:"10px"}} onClick={() => setBizHistoryLimit(l => l + 10)}>
                  Ver más movimientos ▾ ({sortedMovements.length - bizHistoryLimit} más)
                </button>
              )}
            </div>

            {/* ── Mis fuentes de ingreso (torta) ── */}
            <div className="biz-sources-card">
              <div className="biz-sources-head">
                <div>
                  <p className="biz-sources-title">Mis fuentes de ingreso</p>
                  <p className="biz-sources-sub">Distribución {totals.income>0?"real":"proyectada"} de ingresos este mes</p>
                </div>
              </div>

              {/* Donut chart de fuentes */}
              {incomeBySource.length > 0 && (()=>{
                const PIE_C = ["#1D9E75","#8B5CF6","#F59E0B","#3B82F6","#EC4899","#6366F1","#EF4444","#10B981"];
                const r=52,cxc=65,cyc=65,sw=18,circum=2*Math.PI*r;
                const useActual = totals.income > 0;
                const pieTotal = useActual ? totals.income : incomeBySource.reduce((s,src)=>s+(src.goal||0),0);
                const segs = incomeBySource.map((src,i)=>{
                  const val = useActual ? src.actual : (src.goal||0);
                  const pct = pieTotal>0 ? (val/pieTotal)*100 : 0;
                  return {name:src.name,val,pct,color:PIE_C[i%PIE_C.length]};
                });
                let cum=0;
                const arcs=segs.map(seg=>{
                  const dl=(seg.pct/100)*circum;
                  const off=circum-(cum/100)*circum;
                  cum+=seg.pct;
                  return {...seg,dl,off};
                });
                return (
                  <div style={{display:"flex",gap:"16px",alignItems:"center",margin:"12px 0 18px",flexWrap:"wrap"}}>
                    <div style={{flexShrink:0}}>
                      <svg width="130" height="130" viewBox="0 0 130 130">
                        <circle cx={cxc} cy={cyc} r={r} fill="none" stroke="rgba(0,0,0,0.07)" strokeWidth={sw}/>
                        {arcs.map((arc,i)=>arc.pct>0&&(
                          <circle key={i} cx={cxc} cy={cyc} r={r} fill="none"
                            stroke={arc.color} strokeWidth={sw-2}
                            strokeDasharray={`${arc.dl} ${circum-arc.dl}`}
                            strokeDashoffset={arc.off}
                            transform={`rotate(-90 ${cxc} ${cyc})`}
                            style={{transition:"stroke-dasharray 0.6s ease,stroke-dashoffset 0.6s ease"}}
                          />
                        ))}
                        <text x={cxc} y={cyc-6} textAnchor="middle" fontSize="10" fill="var(--muted)">Ingresos</text>
                        <text x={cxc} y={cyc+10} textAnchor="middle" fontSize="12" fontWeight="bold" fill="var(--ink)">{money.format(totals.income)}</text>
                      </svg>
                    </div>
                    <div style={{flex:1,display:"flex",flexDirection:"column",gap:"7px",minWidth:"130px"}}>
                      {segs.map((seg,i)=>(
                        <div key={i} style={{display:"flex",alignItems:"center",gap:"7px"}}>
                          <span style={{width:"10px",height:"10px",borderRadius:"50%",background:seg.color,flexShrink:0,display:"inline-block"}}/>
                          <span style={{flex:1,fontSize:"12px",color:"var(--ink)",fontWeight:500}}>{seg.name}</span>
                          <span style={{fontSize:"12px",color:"var(--muted)"}}>{money.format(seg.val)}</span>
                          <span style={{fontSize:"12px",fontWeight:700,color:seg.color,minWidth:"34px",textAlign:"right"}}>{Math.round(seg.pct)}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {incomeBySource.length === 0 && (
                <p style={{fontSize:"13px",color:"var(--muted)",margin:"8px 0 14px"}}>Agrega tus fuentes para ver el progreso de cada una.</p>
              )}

              {incomeBySource.map(src => {
                const barColor = src.progress >= 75 ? "#1D9E75" : src.progress >= 25 ? "#e87b1e" : "#EFA576";
                const isEditing = editingSourceId === src.id;
                return (
                  <div key={src.id} className="biz-source-row">
                    <div className="biz-source-top">
                      <span className="biz-source-name">{src.name}</span>
                      <div className="biz-source-actions">
                        <span className="biz-source-amount">{money.format(src.actual)}</span>
                        <button type="button" className="biz-source-edit-btn"
                          onClick={() => setEditingSourceId(isEditing ? null : src.id)}
                          title="Editar meta">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
                        </button>
                        <button type="button" className="biz-source-del-btn"
                          onClick={() => confirmDelete("¿Eliminar esta fuente?", () => setIncomeSources(c => c.filter(s => s.id !== src.id)))}>×</button>
                      </div>
                    </div>
                    <div className="biz-source-bar-wrap">
                      <div className="biz-source-bar">
                        <div className="biz-source-fill" style={{width:`${src.progress}%`, background:barColor}} />
                      </div>
                      <span className="biz-source-pct" style={{color:barColor}}>{src.progress}%</span>
                    </div>
                    {isEditing ? (
                      <div className="biz-source-edit-row">
                        <span className="biz-source-edit-label">Meta mensual:</span>
                        <input type="text" inputMode="decimal" className="biz-source-edit-input"
                          defaultValue={src.goal ? Number(src.goal).toLocaleString("en-US") : ""}
                          onBlur={e => { const num = Number(e.target.value.replace(/[^0-9.]/g, "")) || 0; setIncomeSources(c => c.map(s => s.id === src.id ? {...s, monthlyGoal: num} : s)); setEditingSourceId(null); }}
                          onKeyDown={e => { if (e.key === "Enter") e.target.blur(); if (e.key === "Escape") setEditingSourceId(null); }}
                          autoFocus />
                        <span className="biz-source-edit-hint">↵ para guardar</span>
                      </div>
                    ) : (
                      <p className="biz-source-goal-text">
                        {src.goal > 0
                          ? <>Meta{src.isAutoGoal ? " sugerida" : ""}: {money.format(src.goal)}{src.isAutoGoal && <span style={{color:"var(--muted)",fontWeight:400}}> (promedio tuyo — toca editar para fijarla)</span>}</>
                          : <span style={{color:"var(--muted)"}}>Aún sin historial — registra para ver una meta sugerida</span>}
                      </p>
                    )}
                  </div>
                );
              })}

              {/* Añadir fuente */}
              {showAddSource ? (
                <form className="biz-add-source-form" onSubmit={e => {
                  e.preventDefault();
                  if (!incomeSourceForm.name.trim()) return;
                  setIncomeSources(c => [...c, { id: Date.now(), name: incomeSourceForm.name.trim(), monthlyGoal: Number(incomeSourceForm.monthlyGoal) || 0, color: "purple", platform: "Transferencia bancaria" }]);
                  setIncomeSourceForm({ name: "", monthlyGoal: "" });
                  setShowAddSource(false);
                }}>
                  <input className="biz-add-source-input" placeholder="Nombre de la fuente (ej: Servicios 1:1)"
                    value={incomeSourceForm.name} onChange={e => setIncomeSourceForm(c => ({...c, name: e.target.value}))} autoFocus />
                  <MoneyAmountInput className="biz-add-source-input" placeholder="Meta mensual (opcional)"
                    value={incomeSourceForm.monthlyGoal} onChange={v => setIncomeSourceForm(c => ({...c, monthlyGoal: v}))} />
                  <div className="biz-add-source-btns">
                    <button className="primary-button" type="submit">Guardar fuente</button>
                    <button type="button" className="ck-cancel-btn" onClick={() => { setShowAddSource(false); setIncomeSourceForm({ name: "", monthlyGoal: "" }); }}>Cancelar</button>
                  </div>
                </form>
              ) : (
                <button type="button" className="biz-add-source-btn" onClick={() => setShowAddSource(true)}>+ Añadir fuente de ingreso</button>
              )}
            </div>

            {/* ── En qué se va el dinero (torta) ── */}
            {topExpenseCategories.length > 0 && (()=>{
              const EXP_C = ["#EF4444","#F97316","#F59E0B","#84CC16","#10B981","#06B6D4","#8B5CF6","#EC4899"];
              const r=52,cxc=65,cyc=65,sw=18,circum=2*Math.PI*r;
              const expSegs = topExpenseCategories.map(([cat,amt],i)=>({
                name:cat, val:amt,
                pct:totals.expenses>0?(amt/totals.expenses)*100:0,
                color:EXP_C[i%EXP_C.length]
              }));
              let cum=0;
              const arcs=expSegs.map(seg=>{
                const dl=(seg.pct/100)*circum;
                const off=circum-(cum/100)*circum;
                cum+=seg.pct;
                return {...seg,dl,off};
              });
              return (
                <div className="biz-sources-card">
                  <p className="biz-sources-title" style={{marginBottom:"2px"}}>En qué se va el dinero</p>
                  <p className="biz-sources-sub" style={{marginBottom:"4px"}}>Tus gastos del negocio por categoría.</p>
                  <div style={{display:"flex",gap:"16px",alignItems:"center",margin:"12px 0 6px",flexWrap:"wrap"}}>
                    <div style={{flexShrink:0}}>
                      <svg width="130" height="130" viewBox="0 0 130 130">
                        <circle cx={cxc} cy={cyc} r={r} fill="none" stroke="rgba(0,0,0,0.07)" strokeWidth={sw}/>
                        {arcs.map((arc,i)=>arc.pct>0&&(
                          <circle key={i} cx={cxc} cy={cyc} r={r} fill="none"
                            stroke={arc.color} strokeWidth={sw-2}
                            strokeDasharray={`${arc.dl} ${circum-arc.dl}`}
                            strokeDashoffset={arc.off}
                            transform={`rotate(-90 ${cxc} ${cyc})`}
                            style={{transition:"stroke-dasharray 0.6s ease,stroke-dashoffset 0.6s ease"}}
                          />
                        ))}
                        <text x={cxc} y={cyc-6} textAnchor="middle" fontSize="10" fill="var(--muted)">Gastos</text>
                        <text x={cxc} y={cyc+10} textAnchor="middle" fontSize="12" fontWeight="bold" fill="var(--ink)">{money.format(totals.expenses)}</text>
                      </svg>
                    </div>
                    <div style={{flex:1,display:"flex",flexDirection:"column",gap:"7px",minWidth:"130px"}}>
                      {expSegs.map((seg,i)=>(
                        <div key={i} style={{display:"flex",alignItems:"center",gap:"7px"}}>
                          <span style={{width:"10px",height:"10px",borderRadius:"50%",background:seg.color,flexShrink:0,display:"inline-block"}}/>
                          <span style={{flex:1,fontSize:"12px",color:"var(--ink)",fontWeight:500}}>{seg.name}</span>
                          <span style={{fontSize:"12px",color:"var(--muted)"}}>{money.format(seg.val)}</span>
                          <span style={{fontSize:"12px",fontWeight:700,color:seg.color,minWidth:"34px",textAlign:"right"}}>{Math.round(seg.pct)}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* ── 🏆 Tu top / 📉 Menor aporte ── */}
            {(topSource||bottomSource)&&(
              <div className="biz-rank-grid" style={{marginBottom:"14px"}}>
                {topSource&&<div className="biz-rank-card biz-rank-card--top"><p className="biz-rank-label">🏆 Tu top</p><p className="biz-rank-name">{topSource.name}</p><p className="biz-rank-val">{money.format(topSource.actual)}</p></div>}
                {bottomSource&&<div className="biz-rank-card biz-rank-card--bottom"><p className="biz-rank-label">📉 Menor aporte</p><p className="biz-rank-name">{bottomSource.name}</p><p className="biz-rank-val">{money.format(bottomSource.actual)}</p></div>}
              </div>
            )}

            {/* ── Deudas del negocio ── */}
            {(()=>{
              const addDebt  = () => { setDebtForm({name:"",total:"",paid:""}); setDebtModal({type:"biz"}); };
              const editDebt = (d) => { setDebtForm({name:d.name,total:String(d.total),paid:String(d.paid)}); setDebtModal({type:"biz",item:d}); };
              return (
                <div className="card fin-section">
                  <div className="fin-section-head">
                    <h3 className="fin-section-title">📋 Deudas del negocio</h3>
                    <button type="button" className="fin-add-btn" onClick={addDebt}>+ Agregar</button>
                  </div>
                  {bizDebts.length === 0 ? (
                    <p className="fin-empty">Sin deudas registradas.</p>
                  ) : (
                    <div className="fin-list-scroll">
                    {bizDebts.map(d => {
                      const remaining = Math.max(0, d.total - d.paid);
                      const pct = d.total > 0 ? Math.min(100, Math.round((d.paid / d.total) * 100)) : 0;
                      return (
                        <div key={d.id} className="fin-debt-row">
                          <div className="fin-debt-top">
                            <span className="fin-debt-name" onClick={() => editDebt(d)}>{d.name}</span>
                            <button type="button" className="fin-del-btn" onClick={() => setBizDebts(prev => prev.filter(x => x.id !== d.id))} aria-label="Cerrar">×</button>
                          </div>
                          <div className="fin-debt-bar-wrap">
                            <div className="fin-debt-bar" style={{width:`${pct}%`}}/>
                          </div>
                          <div className="fin-debt-stats">
                            <span className="fin-debt-paid">Abonado {money.format(d.paid)} · {pct}%</span>
                            <span className="fin-debt-remaining">Falta {money.format(remaining)}</span>
                          </div>
                          <button type="button" className="fin-abono-btn" onClick={() => setAbonoModal({type:"biz",debtId:d.id,abonoAmt:""})}>+ Registrar abono</button>
                        </div>
                      );
                    })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* ── Pagos del mes — Negocio ── */}
            {(()=>{
              const addPmt = () => { setPaymentForm({name:"",amount:"",dayOfMonth:"",catKey:"hogar"}); setPaymentModal({type:"biz"}); };
              return (
                <div className="card fin-section">
                  <div className="fin-section-head">
                    <h3 className="fin-section-title">📅 Presupuesto de salida fija</h3>
                    <button type="button" className="fin-add-btn" onClick={addPmt}>+ Agregar</button>
                  </div>
                  {bizPayments.length === 0 ? (
                    <p className="fin-empty">Agrega tus suscripciones y costos fijos mensuales del negocio para calcular tu presupuesto.</p>
                  ) : (
                    <div className="fin-list-scroll">
                    {bizPayments.map(p => {
                      const isPaid = p.lastPaidMonth === _currentMonthKey;
                      const daysLeft = p.dayOfMonth - _currentDay;
                      const isOverdue = !isPaid && daysLeft < 0;
                      const isToday   = !isPaid && daysLeft === 0;
                      const isSoon    = !isPaid && daysLeft > 0 && daysLeft <= 3;
                      const statusLabel = isPaid ? "Pagado ✓" : isOverdue ? `Vencido (día ${p.dayOfMonth})` : isToday ? "¡Hoy!" : isSoon ? `En ${daysLeft} día${daysLeft>1?"s":""}` : `Día ${p.dayOfMonth}`;
                      const statusColor = isPaid ? "var(--green)" : isOverdue||isToday ? "#DC2626" : isSoon ? "#D97706" : "var(--muted)";
                      return (
                        <div key={p.id} className={`fin-pmt-row${isOverdue||isToday?" fin-pmt-row--urgent":""}`}>
                          <div className="fin-pmt-info">
                            <span className="fin-pmt-name">{p.name}</span>
                            <span className="fin-pmt-day" style={{color:statusColor}}>{statusLabel}</span>
                          </div>
                          <div className="fin-pmt-right">
                            <span className="fin-pmt-amt">{money.format(p.amount)}</span>
                            <button type="button"
                              className={`fin-pmt-check${isPaid?" paid":""}`}
                              onClick={() => setBizPayments(prev => prev.map(x => x.id === p.id ? {...x, lastPaidMonth: isPaid ? null : _currentMonthKey} : x))}>
                              {isPaid ? "✓" : "Pagar"}
                            </button>
                            <button type="button" className="fin-del-btn" onClick={() => setBizPayments(prev => prev.filter(x => x.id !== p.id))} aria-label="Cerrar">×</button>
                          </div>
                        </div>
                      );
                    })}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}

        {/* ── Modal: Registrar movimiento ── */}
        {showMovementModal && (
          <div className="app-modal-backdrop" onClick={e => e.target===e.currentTarget && setShowMovementModal(false)}>
            <div className="app-modal-card" style={{width:"min(460px,100%)"}}>
              <div className="app-modal-head">
                <div>
                  <p className="app-modal-head-eyebrow">Mi Negocio</p>
                  <p className="app-modal-head-title">Registrar movimiento</p>
                </div>
                <button type="button" className="app-modal-close" onClick={() => setShowMovementModal(false)} aria-label="Cerrar">✕</button>
              </div>
              <div style={{padding:"4px 0"}}>
                {MovementForm()}
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }
  function renderClients() {
    const stages = ["Lead frio", "Lead tibio", "Lead caliente", "Venta ganada"];
    const today = Date.now();
    const daysSince = (ts) => ts ? Math.floor((today - ts) / 86400000) : 999;
    const stageTotal = (stage) => clients.filter((c) => c.status === stage).reduce((sum, c) => sum + (c.amount || 0), 0);
    const paidClients = clients.filter((c) => c.status === "Venta ganada");
    const totalLeads = clients.length;
    const totalWon = clients.filter((c) => c.status === "Venta ganada").length;
    const conversionRate = totalLeads > 0 ? Math.round((totalWon / totalLeads) * 100) : 0;
    const closedWithDates = clients.filter((c) => c.status === "Venta ganada" && c.createdAt && c.lastContact);
    const avgCloseDays = closedWithDates.length > 0
      ? Math.round(closedWithDates.reduce((sum, c) => sum + Math.floor((c.lastContact - c.createdAt) / 86400000), 0) / closedWithDates.length)
      : null;
    const sourceCounts = clients.reduce((acc, c) => { const src = c.source || "Sin fuente"; acc[src] = (acc[src] || 0) + 1; return acc; }, {});
    const topSource = Object.entries(sourceCounts).sort((a, b) => b[1] - a[1])[0];
    const defaultSources = ["Instagram", "Referido", "Contenido / Reel", "WhatsApp", "TikTok", "Email", "Otra"];
    const filteredClients = (stage) => clients
      .filter((c) => c.status === stage && (clientSearch === "" || c.name.toLowerCase().includes(clientSearch.toLowerCase())))
      .sort((a, b) => daysSince(b.lastContact) - daysSince(a.lastContact)); // más atrasados primero

    const avgTicket = paidClients.length > 0 ? Math.round(wonSalesTotal / paidClients.length) : 0;
    const TABS_CLIENTS = ["Pipeline", "Ganados"];

    // ── Cuánto podrías ganar si cierras todos tus leads tibios y calientes ──
    const potentialRevenue = clients
      .filter((c) => c.status === "Lead tibio" || c.status === "Lead caliente")
      .reduce((sum, c) => sum + (c.amount || 0), 0);

    // ── Ganado por servicio/producto (solo ventas ya cerradas) ──
    const wonByService = Object.entries(
      paidClients.reduce((acc, c) => {
        const key = (c.service || "Sin servicio").trim();
        acc[key] = (acc[key] || 0) + (c.amount || 0);
        return acc;
      }, {})
    ).sort((a, b) => b[1] - a[1]);

    const waMsg = (client) => {
      const msgs = {
        "Lead frio": `¡Hola ${client.name}! No quería dejar nuestra conversación en el aire. Aquí estoy para retomarla cuando sea buen momento para ti. ¿Sigues interesada en ${client.service}?`,
        "Lead tibio": `¡Hola ${client.name}! Pensé en ti hoy, no quería que nuestra conversación quedara pendiente. ¿Qué ha sido lo que te ha frenado para dar el siguiente paso?`,
        "Lead caliente": `¡Hola ${client.name}! Quería retomar lo que conversamos sobre ${client.service}. ¿Tienes 5 minutos hoy para que te cuente cómo podemos empezar?`,
        "Venta ganada": `¡Hola ${client.name}! Solo quería saber cómo vas con ${client.service}. ¿Qué resultado has notado hasta ahora?`
      };
      return encodeURIComponent(msgs[client.status] || `Hola ${client.name}, quería hacer seguimiento sobre ${client.service}.`);
    };

    const waLink = (client, customMsg) => {
      const msg = customMsg ? encodeURIComponent(customMsg) : waMsg(client);
      return client.phone ? `https://wa.me/${client.phone.replace(/\D/g,"")}?text=${msg}` : `https://wa.me/?text=${msg}`;
    };

    const pipelineStages = stages.filter(s => s !== "Venta ganada");
    const stageEmoji = { "Lead frio": "🧊", "Lead tibio": "🌡️", "Lead caliente": "🔥" };

    const editingClient = editingClientId ? clients.find(c => c.id === editingClientId) : null;

    return (
      <section className="panel workspace-panel">
        <div className="section-title">
          <h2>Mis Clientes 👩‍💼</h2>
          <p>{activeClients} activas · {money.format(wonSalesTotal)} cerrados</p>
        </div>

        {/* Sub-tab nav */}
        <div style={{display:"flex",gap:"4px",background:"var(--line)",padding:"4px",borderRadius:"12px",marginBottom:"20px"}}>
          {TABS_CLIENTS.map((label,i) => (
            <button key={i} type="button" onClick={() => setClientsTab(i)} style={{
              flex:1, padding:"9px 0", borderRadius:"8px", border:"none",
              background: clientsTab===i ? "#fff" : "transparent",
              cursor:"pointer", fontFamily:"inherit", fontSize:"13px",
              fontWeight: clientsTab===i ? 700 : 400,
              color: clientsTab===i ? "var(--ink)" : "var(--muted)",
              boxShadow: clientsTab===i ? "0 1px 4px rgba(0,0,0,0.08)" : "none",
              transition:"all 0.15s ease",
            }}>{label}</button>
          ))}
        </div>

        {/* ── PIPELINE ── */}
        {clientsTab === 0 && (
          <>
            {potentialRevenue > 0 && (
              <div className="radar-card">
                <div className="radar-card-head">
                  <span className="radar-card-title">✦ Si cierras todos tus leads tibios y calientes</span>
                  <div style={{textAlign:"right"}}>
                    <strong style={{fontSize:"20px",color:"var(--green)",display:"block",lineHeight:1}}>{money.format(potentialRevenue)}</strong>
                    <small style={{color:"var(--muted)",fontSize:"10px",textTransform:"uppercase",fontWeight:800}}>contactos esta semana: {contactsThisWeek}</small>
                  </div>
                </div>
              </div>
            )}

            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",margin:"16px 0",flexWrap:"wrap",gap:"8px"}}>
              <p className="helper-copy" style={{margin:0}}>Gestiona cada lead, de frío a cerrado — ordenados por quien lleva más tiempo sin contacto.</p>
              <button type="button" className="fin-add-btn" onClick={() => setShowClientFormModal(true)}>+ Nuevo cliente</button>
            </div>

            <div className="clients-pipeline-wrap">
              <div className="clients-search-bar">
                <input placeholder="Buscar por nombre..." value={clientSearch} onChange={(e) => setClientSearch(e.target.value)} className="clients-search-input" />
              </div>
              <div className="pipeline-board">
                {pipelineStages.map((stage) => (
                  <div className="pipeline-column" key={stage}>
                    <div className="pipeline-col-header">
                      <h3>{stageEmoji[stage]} {stage.replace("Lead ", "")}</h3>
                      <small>{filteredClients(stage).length} · {money.format(stageTotal(stage))}</small>
                    </div>
                    {filteredClients(stage).map((client) => {
                      const days = daysSince(client.lastContact);
                      const log = getProgressLog(client);
                      const lastNote = log[log.length - 1];
                      const suggestion = followupSuggestions[client.id] || {};
                      return (
                        <div className="lead-card" key={client.id}>
                          <div className="lead-card-top">
                            <strong>{client.name}</strong>
                            <span className="cl-amount-chip">{money.format(client.amount)}</span>
                          </div>
                          <p className="cl-service-text">{client.service}</p>
                          {lastNote && <p className="cl-next-action">→ {lastNote.text}</p>}
                          <div className="cl-days-row">
                            <span className="cl-days-badge">
                              {client.lastContact ? `Hace ${days} día${days !== 1 ? "s" : ""}` : "Sin contacto"}
                            </span>
                          </div>
                          <div className="cl-card-actions">
                            <button type="button" className="contact-today-btn" style={{flex:1}} onClick={() => logContact(client.id, client.name)}>✓ Contacté</button>
                            {!suggestion.message && (
                              <a href={waLink(client)} target="_blank" rel="noreferrer" className="cl-wa-btn">WA</a>
                            )}
                          </div>
                          <button type="button" className="radar-suggest-btn" style={{width:"100%"}} disabled={suggestion.loading} onClick={() => suggestFollowup(client)}>
                            {suggestion.loading ? "Pensando…" : "✦ Sugerir mensaje con IA"}
                          </button>
                          {suggestion.message && (
                            <div className="radar-suggestion">
                              <p>{suggestion.message}</p>
                              <a href={waLink(client, suggestion.message)} target="_blank" rel="noreferrer" className="cl-wa-btn">Enviar por WhatsApp</a>
                            </div>
                          )}
                          {suggestion.error && <small className="radar-suggestion-error">{suggestion.error}</small>}
                          <div className="lead-stage-btns">
                            {pipelineStages.filter(s => s !== stage).map(s => (
                              <button type="button" key={s} onClick={() => moveClientStatus(client.id, s)}>{stageEmoji[s]} {s.replace("Lead ","")}</button>
                            ))}
                            <button type="button" className="cl-close-btn" onClick={() => moveClientStatus(client.id, "Venta ganada")}>✓ Cerré</button>
                            <button type="button" className="delete-btn" onClick={() => confirmDelete("¿Eliminar este cliente?", () => setClients(c => c.filter(cl => cl.id !== client.id)))} aria-label="Cerrar">×</button>
                          </div>
                        </div>
                      );
                    })}
                    {filteredClients(stage).length === 0 && (
                      <p className="cl-empty-col">Sin clientes aquí</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* ── GANADOS ── */}
        {clientsTab === 1 && (
          <>
            <div className="cl-kpi-row">
              <div className="cl-kpi">
                <span>Ingreso total</span>
                <strong style={{color:"#1D9E75"}}>{money.format(wonSalesTotal)}</strong>
              </div>
              <div className="cl-kpi cl-kpi-divider">
                <span>Clientes ganados</span>
                <strong>{paidClients.length}</strong>
              </div>
              <div className="cl-kpi cl-kpi-divider">
                <span>Ticket promedio</span>
                <strong>{money.format(avgTicket)}</strong>
              </div>
              <div className="cl-kpi cl-kpi-divider">
                <span>Días para cerrar</span>
                <strong>{avgCloseDays ?? "—"}</strong>
              </div>
            </div>

            {wonByService.length > 0 && (
              <div className="card" style={{marginBottom:"16px",padding:"16px 18px"}}>
                <p className="app-form-label" style={{marginBottom:"10px"}}>Ganado por servicio/producto</p>
                <div style={{display:"flex",flexDirection:"column",gap:"8px"}}>
                  {wonByService.map(([service, total]) => (
                    <div key={service} style={{display:"flex",justifyContent:"space-between",fontSize:"13px"}}>
                      <span style={{color:"var(--muted)"}}>{service}</span>
                      <strong>{money.format(total)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="paid-clients-section card">
              <div className="section-title compact-title">
                <h2>Tus clientes ganados</h2>
                <p>Toca un cliente para editarlo y ver facturas/contratos pendientes.</p>
              </div>
              {paidClients.length === 0 && <p className="helper-copy">Tus ventas cerradas aparecerán aquí.</p>}
              <div className="paid-client-grid">
                {paidClients.map((client) => {
                  const days = daysSince(client.lastContact);
                  const log = getProgressLog(client);
                  const lastNote = log[log.length - 1];
                  return (
                    <article className="paid-client-card" key={client.id} onClick={() => setEditingClientId(client.id)} style={{cursor:"pointer"}}>
                      <div className="paid-client-header">
                        <div>
                          <strong>{client.name}</strong>
                          <small>{client.service} · {money.format(client.amount)}</small>
                        </div>
                        <span className="cl-days-badge" style={{fontSize:"11px"}}>
                          {client.lastContact ? `Hace ${days}d` : "Sin contacto"}
                        </span>
                      </div>
                      <div className="cl-pending-badges">
                        <span className={`cl-pending-badge${client.facturaEnviada ? " done" : ""}`}>{client.facturaEnviada ? "✓ Factura enviada" : "⏳ Factura pendiente"}</span>
                        <span className={`cl-pending-badge${client.contratoEnviado ? " done" : ""}`}>{client.contratoEnviado ? "✓ Contrato enviado" : "⏳ Contrato pendiente"}</span>
                      </div>
                      {lastNote && <p className="cl-card-notes">"{lastNote.text}"</p>}
                      <p className="cl-edit-hint">Editar →</p>
                    </article>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* ── Modal: Nuevo cliente ── */}
        {showClientFormModal && (
          <div className="app-modal-backdrop" onClick={e => e.target===e.currentTarget && setShowClientFormModal(false)}>
            <div className="app-modal-card" style={{width:"min(460px,100%)"}}>
              <div className="app-modal-head">
                <div>
                  <p className="app-modal-head-eyebrow">Mis Clientes</p>
                  <p className="app-modal-head-title">Nuevo cliente</p>
                </div>
                <button type="button" className="app-modal-close" onClick={() => setShowClientFormModal(false)} aria-label="Cerrar">✕</button>
              </div>
              <form onSubmit={addClient} style={{padding:"20px 22px",display:"flex",flexDirection:"column",gap:"12px"}}>
                {clients.length >= currentLimits.clients && (
                  <div className="plan-limit-banner">
                    ⚠️ Llegaste al límite de <strong>{currentLimits.clients} clientes</strong> de tu plan.{" "}
                    <button type="button" className="plan-limit-link" onClick={() => setActiveView("pricing")}>Ver planes →</button>
                  </div>
                )}

                <div>
                  <label className="app-form-label">Nombre</label>
                  <input autoFocus placeholder="Nombre del cliente" value={clientForm.name} onChange={(e) => updateClientForm("name", e.target.value)}
                    className={`app-form-input${clientFormErrors.name ? " input-error" : ""}`} />
                  {clientFormErrors.name && <span className="field-error">{clientFormErrors.name}</span>}
                </div>

                <div>
                  <label className="app-form-label">Servicio o producto</label>
                  {incomeSources.length > 0 && (
                    <div className="cl-service-chips">
                      {incomeSources.map(src => (
                        <button type="button" key={src.id}
                          className={`cl-service-chip${clientForm.service === src.name ? " active" : ""}`}
                          onClick={() => updateClientForm("service", clientForm.service === src.name ? "" : src.name)}>
                          {src.name}
                        </button>
                      ))}
                    </div>
                  )}
                  <input placeholder="O escribe el servicio..." value={clientForm.service} onChange={(e) => updateClientForm("service", e.target.value)}
                    className={`app-form-input${clientFormErrors.service ? " input-error" : ""}`} style={{marginTop: incomeSources.length > 0 ? "6px" : "0"}} />
                  {clientFormErrors.service && <span className="field-error">{clientFormErrors.service}</span>}
                </div>

                <div>
                  <label className="app-form-label">Monto</label>
                  <MoneyAmountInput placeholder="Monto" value={clientForm.amount} onChange={(v) => updateClientForm("amount", v)}
                    className={clientFormErrors.amount ? "input-error" : ""} />
                  {clientFormErrors.amount && <span className="field-error">{clientFormErrors.amount}</span>}
                </div>

                <div>
                  <label className="app-form-label">¿Cada cuánto paga?</label>
                  <div className="cl-payment-chips">
                    {[{k:"unico",l:"Único (contado)"},{k:"mensual",l:"Mensual"},{k:"quincenal",l:"Quincenal"},{k:"semanal",l:"Semanal"}].map(pt => (
                      <button type="button" key={pt.k}
                        className={`cl-payment-chip${clientForm.paymentType === pt.k ? " active" : ""}`}
                        onClick={() => updateClientForm("paymentType", pt.k)}>
                        {pt.l}
                      </button>
                    ))}
                  </div>
                  {clientForm.paymentType !== "unico" && (
                    <div className="cl-payday-row">
                      <span className="cl-payday-label">Día de pago:</span>
                      <input type="number" min="1" max="28" placeholder="15" value={clientForm.paymentDay}
                        onChange={(e) => updateClientForm("paymentDay", e.target.value)}
                        className="cl-payday-input" />
                      <span className="cl-payday-suffix">del mes</span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="app-form-label">Teléfono WhatsApp</label>
                  <input placeholder="Ej: 573001234567" value={clientForm.phone} onChange={(e) => updateClientForm("phone", e.target.value)} className="app-form-input" />
                </div>

                <div>
                  <label className="app-form-label">Estado</label>
                  <div className="cl-status-chips">
                    {stages.map(s => (
                      <button type="button" key={s}
                        className={`cl-status-chip${clientForm.status === s ? " active" : ""}`}
                        onClick={() => updateClientForm("status", s)}>
                        {stageEmoji[s] || "✓"} {s.replace("Lead ", "")}
                      </button>
                    ))}
                  </div>
                </div>

                <button type="button" className="cl-details-toggle" onClick={() => setShowClientDetails(v => !v)}>
                  {showClientDetails ? "▲ Menos detalles" : "▼ Agregar detalles (fuente, cómo vamos)"}
                </button>

                {showClientDetails && (
                  <>
                    <input placeholder="¿Cómo vamos? (opcional)" value={clientForm.firstNote} onChange={(e) => updateClientForm("firstNote", e.target.value)} className="app-form-input" />
                    <select value={clientForm.source} onChange={(e) => updateClientForm("source", e.target.value)} className="app-form-input">
                      <option value="">¿De dónde llegó?</option>
                      {defaultSources.map((s) => <option key={s}>{s}</option>)}
                    </select>
                    {clientForm.source === "Otra" && (
                      <input placeholder="¿Cuál fuente?" value={clientForm.customSource} onChange={(e) => updateClientForm("customSource", e.target.value)} className="app-form-input" />
                    )}
                    <label className="inline-date-field">
                      <span>Último contacto</span>
                      <input type="date" value={clientForm.lastContactDate} onChange={(e) => updateClientForm("lastContactDate", e.target.value)} />
                    </label>
                  </>
                )}

                <button className="app-modal-submit" type="submit">Guardar cliente</button>
              </form>
            </div>
          </div>
        )}

        {/* ── Modal: Editar cliente ganado ── */}
        {editingClient && (
          <div className="app-modal-backdrop" onClick={e => e.target===e.currentTarget && setEditingClientId(null)}>
            <div className="app-modal-card" style={{width:"min(460px,100%)"}}>
              <div className="app-modal-head">
                <div>
                  <p className="app-modal-head-eyebrow">Cliente ganado</p>
                  <p className="app-modal-head-title">{editingClient.name}</p>
                </div>
                <button type="button" className="app-modal-close" onClick={() => setEditingClientId(null)} aria-label="Cerrar">✕</button>
              </div>
              <div style={{padding:"20px 22px",display:"flex",flexDirection:"column",gap:"12px"}}>
                <div>
                  <label className="app-form-label">Nombre</label>
                  <input value={editingClient.name} onChange={(e) => updateClientField(editingClient.id, "name", e.target.value)} className="app-form-input" />
                </div>
                <div>
                  <label className="app-form-label">Servicio o producto</label>
                  {incomeSources.length > 0 && (
                    <div className="cl-service-chips">
                      {incomeSources.map(src => (
                        <button type="button" key={src.id}
                          className={`cl-service-chip${editingClient.service === src.name ? " active" : ""}`}
                          onClick={() => updateClientField(editingClient.id, "service", editingClient.service === src.name ? "" : src.name)}>
                          {src.name}
                        </button>
                      ))}
                    </div>
                  )}
                  <input value={editingClient.service} onChange={(e) => updateClientField(editingClient.id, "service", e.target.value)}
                    className="app-form-input" style={{marginTop: incomeSources.length > 0 ? "6px" : "0"}} placeholder="O escribe el servicio..." />
                </div>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"10px"}}>
                  <div>
                    <label className="app-form-label">Monto</label>
                    <MoneyAmountInput value={String(editingClient.amount)} onChange={(v) => updateClientField(editingClient.id, "amount", Number(v) || 0)} />
                  </div>
                  <div>
                    <label className="app-form-label">Teléfono</label>
                    <input value={editingClient.phone || ""} onChange={(e) => updateClientField(editingClient.id, "phone", e.target.value)} className="app-form-input" />
                  </div>
                </div>

                <div>
                  <label className="app-form-label">¿Cada cuánto paga?</label>
                  <div className="cl-payment-chips">
                    {[{k:"unico",l:"Único"},{k:"mensual",l:"Mensual"},{k:"quincenal",l:"Quincenal"},{k:"semanal",l:"Semanal"}].map(pt => (
                      <button type="button" key={pt.k}
                        className={`cl-payment-chip${(editingClient.paymentType || "unico") === pt.k ? " active" : ""}`}
                        onClick={() => updateClientField(editingClient.id, "paymentType", pt.k)}>
                        {pt.l}
                      </button>
                    ))}
                  </div>
                  {editingClient.paymentType && editingClient.paymentType !== "unico" && (
                    <div className="cl-payday-row">
                      <span className="cl-payday-label">Día de pago:</span>
                      <input type="number" min="1" max="28" placeholder="15" value={editingClient.paymentDay || ""}
                        onChange={(e) => updateClientField(editingClient.id, "paymentDay", Number(e.target.value) || 1)}
                        className="cl-payday-input" />
                      <span className="cl-payday-suffix">del mes</span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="app-form-label">Pendientes administrativos</label>
                  <div style={{display:"flex",gap:"8px",flexWrap:"wrap"}}>
                    <button type="button" onClick={() => toggleClientFlag(editingClient.id, "facturaEnviada")}
                      className={`cl-pending-toggle${editingClient.facturaEnviada ? " done" : ""}`}>
                      {editingClient.facturaEnviada ? "✓ Factura enviada" : "⏳ Factura pendiente"}
                    </button>
                    <button type="button" onClick={() => toggleClientFlag(editingClient.id, "contratoEnviado")}
                      className={`cl-pending-toggle${editingClient.contratoEnviado ? " done" : ""}`}>
                      {editingClient.contratoEnviado ? "✓ Contrato enviado" : "⏳ Contrato pendiente"}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="app-form-label">¿Cómo vamos? <span style={{fontWeight:400,textTransform:"none"}}>(bitácora de avance)</span></label>
                  <div style={{display:"flex",gap:"8px",marginBottom:"10px"}}>
                    <input placeholder="Ej: le interesó el paquete premium, falta confirmar fecha..." value={newProgressNote}
                      onChange={(e) => setNewProgressNote(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addProgressEntry(editingClient.id, newProgressNote); setNewProgressNote(""); } }}
                      className="app-form-input" style={{flex:1}} />
                    <button type="button" className="fin-add-btn" onClick={() => { addProgressEntry(editingClient.id, newProgressNote); setNewProgressNote(""); }}>Agregar</button>
                  </div>
                  {getProgressLog(editingClient).length === 0 && <p className="helper-copy" style={{margin:0}}>Aún no hay avances registrados.</p>}
                  <div style={{display:"flex",flexDirection:"column",gap:"6px",maxHeight:"160px",overflowY:"auto"}}>
                    {[...getProgressLog(editingClient)].reverse().map((entry) => (
                      <div key={entry.id} style={{fontSize:"13px",background:"var(--line)",borderRadius:"8px",padding:"8px 10px"}}>
                        <strong style={{fontSize:"11px",color:"var(--muted)",display:"block",marginBottom:"2px"}}>{entry.date}</strong>
                        {entry.text}
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  {(() => {
                    const suggestion = followupSuggestions[editingClient.id] || {};
                    return (
                      <>
                        <button type="button" className="radar-suggest-btn" style={{width:"100%"}} disabled={suggestion.loading} onClick={() => suggestFollowup(editingClient)}>
                          {suggestion.loading ? "Pensando…" : "✦ Sugerir mensaje con IA"}
                        </button>
                        {suggestion.message && (
                          <div className="radar-suggestion" style={{marginTop:"8px"}}>
                            <p>{suggestion.message}</p>
                            <a href={waLink(editingClient, suggestion.message)} target="_blank" rel="noreferrer" className="cl-wa-btn">Enviar por WhatsApp</a>
                          </div>
                        )}
                        {suggestion.error && <small className="radar-suggestion-error">{suggestion.error}</small>}
                      </>
                    );
                  })()}
                </div>

                <div style={{display:"flex",gap:"8px"}}>
                  <a href={waLink(editingClient)} target="_blank" rel="noreferrer" className="cl-wa-btn" style={{flex:1,textAlign:"center"}}>WhatsApp</a>
                  <button type="button" className="contact-today-btn" style={{flex:1}} onClick={() => logContact(editingClient.id, editingClient.name)}>✓ Contacté hoy</button>
                </div>
                <button type="button" onClick={() => { confirmDelete("¿Eliminar este cliente?", () => setClients(c => c.filter(cl => cl.id !== editingClient.id))); setEditingClientId(null); }}
                  style={{border:"none",background:"none",color:"var(--muted)",cursor:"pointer",fontSize:"12px",fontWeight:600,padding:"4px 0"}}>
                  Eliminar cliente
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }
  function renderContent(onCrearGuionForCard) {
    const unpublished = contentItems.filter((i) => i.status !== "Publicado").length;
    const byNetwork = contentItems.reduce((acc, i) => { acc[i.network] = (acc[i.network] || 0) + 1; return acc; }, {});
    const topNetwork = Object.entries(byNetwork).sort((a, b) => b[1] - a[1])[0];
    const lastPublished = contentItems.filter((i) => i.status === "Publicado" && i.createdAt).sort((a, b) => b.createdAt - a.createdAt)[0];
    const daysSincePublish = lastPublished ? Math.floor((Date.now() - lastPublished.createdAt) / 86400000) : null;
    const oldIdeas = contentItems.filter((i) => i.status === "Idea" && i.createdAt && Math.floor((Date.now() - i.createdAt) / 86400000) > 7);

    const formatIcon  = { "Reel":"🎬","Historia":"📸","Post":"🖼️","Carrusel":"📱","Foto":"📷","Articulo":"✍️","Episodio":"🎙️" };
    const networkIcon = { "Instagram":"✦","TikTok":"♪","YouTube":"▶","Spotify":"🎵","Website":"🌐" };

    // Columnas tipo semáforo: gris (idea) → rojo → naranja → azul → verde (publicado)
    const COLUMNAS = [
      { status: "Idea",         label: "Ideas",        icon: "💡", color: "#8a7f7a", bg: "#F4F1F8", next: "Por grabar",   nextLabel: "Listo para grabar →" },
      { status: "Por grabar",   label: "Por grabar",   icon: "🎥", color: "#EFA576", bg: "#FDF0F2", next: "Por editar",   nextLabel: "✅ Grabado →" },
      { status: "Por editar",   label: "Por editar",   icon: "✂️", color: "#D97706", bg: "#FFF6E9", next: "Por publicar", nextLabel: "✅ Editado →" },
      { status: "Por publicar", label: "Por publicar", icon: "📤", color: "#0EA5E9", bg: "#EEF8FF", next: "Publicado",    nextLabel: "🚀 Publicar" },
      { status: "Publicado",    label: "Publicado",    icon: "✅", color: "#1D9E75", bg: "#EAFBF2", next: null,           nextLabel: null },
    ];
    const colByStatus = Object.fromEntries(COLUMNAS.map(c => [c.status, c]));

    const filteredItems = contentFilter
      ? contentItems.filter((i) => i.network === contentFilter)
      : contentItems;

    const editingItem = editingContentId ? contentItems.find(i => i.id === editingContentId) : null;

    const handleDropOnCol = (e, status) => {
      e.preventDefault();
      setContentDragOverCol(null);
      const id = Number(e.dataTransfer.getData("text/plain"));
      if (id) updateContentStatus(id, status);
    };

    return (
      <section className="panel workspace-panel">

        {/* Header */}
        <div className="ck-header">
          <div className="ck-header-left">
            <h2>Mi Contenido</h2>
            <p>{publishedContent} publicadas · {unpublished} en pipeline · {contentItems.length} total</p>
          </div>
          <div className="ck-header-actions">
            <select value={contentFilter} onChange={(e) => setContentFilter(e.target.value)} className="ck-filter-select">
              <option value="">Todas las redes</option>
              <option>Instagram</option><option>TikTok</option><option>YouTube</option><option>Spotify</option><option>Website</option>
            </select>
            <button className="ck-add-btn" onClick={() => setShowContentForm((v) => !v)}>
              {showContentForm ? "✕ Cancelar" : "+ Nueva pieza"}
            </button>
          </div>
        </div>

        {/* KPIs */}
        <div className="ck-kpi-row">
          <div className="ck-kpi">
            <span className="ck-kpi-label">Publicadas</span>
            <strong className="ck-kpi-val" style={{color:"var(--green)"}}>{publishedContent}</strong>
            <small>piezas listas</small>
          </div>
          <div className="ck-kpi">
            <span className="ck-kpi-label">En producción</span>
            <strong className="ck-kpi-val" style={{color:"#D97706"}}>{contentItems.filter(i=>i.status==="Por grabar"||i.status==="Por editar"||i.status==="Por publicar").length}</strong>
            <small>en camino</small>
          </div>
          <div className="ck-kpi">
            <span className="ck-kpi-label">Red top</span>
            <strong className="ck-kpi-val" style={{fontSize:"13px"}}>{topNetwork ? topNetwork[0] : "—"}</strong>
            <small>{topNetwork ? `${topNetwork[1]} piezas` : "sin datos"}</small>
          </div>
          <div className="ck-kpi">
            <span className="ck-kpi-label">Consistencia</span>
            <strong className="ck-kpi-val" style={{color: publishedContent >= 3 ? "var(--green)" : publishedContent >= 1 ? "var(--orange)" : "#EFA576"}}>
              {publishedContent >= 3 ? "Buena" : publishedContent >= 1 ? "Regular" : "Baja"}
            </strong>
            <small>{daysSincePublish !== null ? `hace ${daysSincePublish}d` : "sin publicar"}</small>
          </div>
        </div>

        {/* Alertas */}
        {(publishedContent >= 3 || (daysSincePublish !== null && daysSincePublish > 3) || contentItems.length === 0 || oldIdeas.length > 0) && (
          <div className="ck-alerts">
            {publishedContent >= 3 && <div className="ck-alert ck-alert--green">Excelente consistencia — llevas {publishedContent} piezas publicadas. Sigue así.</div>}
            {daysSincePublish !== null && daysSincePublish > 3 && <div className="ck-alert ck-alert--orange">Llevas {daysSincePublish} días sin publicar. Una pieza simple hoy vale más que la perfección mañana.</div>}
            {contentItems.length === 0 && <div className="ck-alert ck-alert--orange">Aún no tienes contenido registrado. Empieza con una idea simple que venda.</div>}
            {oldIdeas.length > 0 && <div className="ck-alert ck-alert--red">Tienes {oldIdeas.length} idea{oldIdeas.length > 1 ? "s" : ""} esperando guión por más de 7 días. Muévela o elimínala.</div>}
          </div>
        )}

        {/* Formulario rápido — el detalle (guión, keywords, responsable) se llena al abrir la tarjeta */}
        {showContentForm && (
          <form className="ck-form card" onSubmit={addContent}>
            <div className="ck-form-grid">
              <div className="ck-form-col">
                <label className="ck-label">Título del contenido *</label>
                <input className="ck-input" placeholder="Ej: Cómo organicé mis finanzas siendo mamá" value={contentForm.title} onChange={(e) => updateContentForm("title", e.target.value)} required />
              </div>
              <div className="ck-form-col">
                <label className="ck-label">Hook (opcional)</label>
                <input className="ck-input" placeholder="La frase que engancha en los primeros 3 segundos" value={contentForm.hook} onChange={(e) => updateContentForm("hook", e.target.value)} />
              </div>
              <div className="ck-form-col">
                <label className="ck-label">Objetivo</label>
                <select className="ck-input" value={contentForm.goal} onChange={(e) => updateContentForm("goal", e.target.value)}>
                  <option>Vender</option><option>Educar</option><option>Conectar</option><option>Entretener</option>
                </select>
              </div>
              <div className="ck-form-col">
                <label className="ck-label">Formato</label>
                <select className="ck-input" value={contentForm.format} onChange={(e) => updateContentForm("format", e.target.value)}>
                  <option>Reel</option><option>Historia</option><option>Post</option><option>Carrusel</option><option>Foto</option><option>Articulo</option><option>Episodio</option>
                </select>
              </div>
              <div className="ck-form-col">
                <label className="ck-label">Red social</label>
                <select className="ck-input" value={contentForm.network} onChange={(e) => updateContentForm("network", e.target.value)}>
                  <option>Instagram</option><option>TikTok</option><option>YouTube</option><option>Spotify</option><option>Website</option><option>Otra</option>
                </select>
                {contentForm.network === "Otra" && <input className="ck-input" style={{marginTop:"6px"}} placeholder="¿Cuál red?" value={contentForm.customNetwork} onChange={(e) => updateContentForm("customNetwork", e.target.value)} />}
              </div>
              <div className="ck-form-col">
                <label className="ck-label">Fecha de publicación</label>
                <input className="ck-input" type="date" value={contentForm.publishDate} onChange={(e) => updateContentForm("publishDate", e.target.value)} />
              </div>
              <div className="ck-form-col">
                <label className="ck-label">Responsable <span style={{fontWeight:400,textTransform:"none"}}>(opcional)</span></label>
                <input className="ck-input" placeholder="¿Quién se encarga?" value={contentForm.responsable} onChange={(e) => updateContentForm("responsable", e.target.value)} />
              </div>
            </div>
            <div className="ck-form-footer">
              <button className="primary-button" type="submit">Guardar pieza</button>
              <button type="button" className="ck-cancel-btn" onClick={() => setShowContentForm(false)}>Cancelar</button>
            </div>
          </form>
        )}

        {/* Kanban — 5 columnas tipo semáforo, con drag & drop */}
        <div className="ck-kanban ck-kanban--5col">
          {COLUMNAS.map((col) => {
            const colItems = filteredItems.filter((i) => i.status === col.status);
            return (
              <div className={`ck-col${contentDragOverCol === col.status ? " ck-col--over" : ""}`} key={col.status}
                onDragOver={(e) => { e.preventDefault(); setContentDragOverCol(col.status); }}
                onDragLeave={() => setContentDragOverCol((c) => c === col.status ? null : c)}
                onDrop={(e) => handleDropOnCol(e, col.status)}>
                <div className="ck-col-header" style={{"--col-color": col.color, "--col-bg": col.bg}}>
                  <span className="ck-col-icon">{col.icon}</span>
                  <span className="ck-col-label">{col.label}</span>
                  <span className="ck-col-count">{colItems.length}</span>
                </div>
                <div className="ck-col-body">
                  {colItems.length === 0 && <div className="ck-empty">Arrastra una tarjeta aquí</div>}
                  {colItems.map((item) => {
                    const fi = formatIcon[item.format] || "🎬";
                    const ni = networkIcon[item.network] || "✦";
                    const isIdea = item.status === "Idea";
                    return (
                      <div className={`ck-card${isIdea ? " ck-card--idea" : ""}`} key={item.id}
                        style={isIdea ? {} : {background: col.bg, borderColor: `${col.color}30`}}
                        draggable
                        onDragStart={(e) => e.dataTransfer.setData("text/plain", String(item.id))}
                        onClick={() => setEditingContentId(item.id)}>
                        <div className="ck-card-top">
                          <div className="ck-card-badges">
                            <span className="ck-badge ck-badge--format">{fi} {item.format}</span>
                            <span className="ck-badge ck-badge--network">{ni} {item.network}</span>
                          </div>
                          <button type="button" className="ck-card-del" onClick={(e) => { e.stopPropagation(); confirmDelete("¿Eliminar esta pieza?", () => setContentItems((c) => c.filter((ci) => ci.id !== item.id))); }} aria-label="Cerrar">✕</button>
                        </div>
                        <div className="ck-card-body">
                          <p className="ck-card-title">{item.title}</p>
                          {item.hook && <p className="ck-card-hook">"{item.hook}"</p>}
                          {item.responsable && <span className="ck-card-resp">👤 {item.responsable}</span>}
                        </div>
                        <div className="ck-card-footer">
                          {item.publishDate && (
                            <span className="ck-card-date">📅 {new Date(item.publishDate + "T00:00:00").toLocaleDateString("es", {day:"numeric",month:"short"})}</span>
                          )}
                          {col.next && (
                            <button type="button" className="ck-card-advance" style={{color: col.color, background: `${col.color}14`}}
                              onClick={(e) => { e.stopPropagation(); updateContentStatus(item.id, col.next); }}>
                              {col.nextLabel}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* ── Modal detalle — estilo Notion ── */}
        {editingItem && (
          <div className="app-modal-backdrop" onClick={e => e.target===e.currentTarget && setEditingContentId(null)}>
            <div className="app-modal-card" style={{width:"min(560px,100%)"}}>
              <div className="app-modal-head" style={{background: `linear-gradient(135deg, ${colByStatus[editingItem.status]?.color || "#EFA576"}, ${colByStatus[editingItem.status]?.color || "#EFA576"}cc)`}}>
                <div>
                  <p className="app-modal-head-eyebrow">{colByStatus[editingItem.status]?.icon} {colByStatus[editingItem.status]?.label || editingItem.status}</p>
                  <p className="app-modal-head-title">{editingItem.title || "Sin título"}</p>
                </div>
                <button type="button" className="app-modal-close" onClick={() => setEditingContentId(null)} aria-label="Cerrar">✕</button>
              </div>
              <div style={{padding:"20px 22px",display:"flex",flexDirection:"column",gap:"14px",maxHeight:"70vh",overflowY:"auto"}}>
                <div>
                  <label className="app-form-label">Tema</label>
                  <input className="app-form-input" value={editingItem.title} onChange={(e) => updateContentField(editingItem.id, "title", e.target.value)} />
                </div>

                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"10px"}}>
                  <div>
                    <label className="app-form-label">Tipo de contenido</label>
                    <select className="app-form-input" value={editingItem.format} onChange={(e) => updateContentField(editingItem.id, "format", e.target.value)}>
                      <option>Reel</option><option>Historia</option><option>Post</option><option>Carrusel</option><option>Foto</option><option>Articulo</option><option>Episodio</option>
                    </select>
                  </div>
                  <div>
                    <label className="app-form-label">Red</label>
                    <select className="app-form-input" value={editingItem.network} onChange={(e) => updateContentField(editingItem.id, "network", e.target.value)}>
                      <option>Instagram</option><option>TikTok</option><option>YouTube</option><option>Spotify</option><option>Website</option><option>Otra</option>
                    </select>
                  </div>
                </div>

                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"10px"}}>
                  <div>
                    <label className="app-form-label">Fecha de publicación</label>
                    <input type="date" className="app-form-input" value={editingItem.publishDate || ""} onChange={(e) => updateContentField(editingItem.id, "publishDate", e.target.value)} />
                  </div>
                  <div>
                    <label className="app-form-label">Responsable</label>
                    <input className="app-form-input" placeholder="¿Quién se encarga?" value={editingItem.responsable || ""} onChange={(e) => updateContentField(editingItem.id, "responsable", e.target.value)} />
                  </div>
                </div>

                <div>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",flexWrap:"wrap",gap:"6px"}}>
                    <label className="app-form-label" style={{margin:0}}>Guión <span style={{fontWeight:400,textTransform:"none"}}>— si lo escribes, pasa sola a "Por grabar"</span></label>
                    {onCrearGuionForCard && (
                      <button type="button" className="ck-card-guion-btn"
                        onClick={() => onCrearGuionForCard(editingItem.id, editingItem.title)}>
                        🎬 {editingItem.guion ? "Editar guión" : "Crear guión"}
                      </button>
                    )}
                  </div>
                  <textarea className="app-form-input" placeholder="Escribe o pega aquí el guión completo... o usa el botón de arriba para que la IA te ayude" value={editingItem.guion || ""}
                    onChange={(e) => updateContentGuion(editingItem.id, e.target.value)}
                    style={{minHeight:"140px",resize:"vertical",marginTop:"6px"}} />
                </div>

                <div>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",flexWrap:"wrap",gap:"6px"}}>
                    <label className="app-form-label" style={{margin:0}}>Caption <span style={{fontWeight:400,textTransform:"none"}}>— listo para copiar y publicar</span></label>
                    {editingItem.caption && (
                      <button type="button" className="ck-card-guion-btn" onClick={() => { navigator.clipboard.writeText(editingItem.caption); }}>
                        📋 Copiar
                      </button>
                    )}
                  </div>
                  <textarea className="app-form-input" placeholder="El caption se genera automáticamente al guardar el guión con caption en Studio..." value={editingItem.caption || ""}
                    onChange={(e) => updateContentCaption(editingItem.id, e.target.value)}
                    style={{minHeight:"90px",resize:"vertical",marginTop:"6px"}} />
                </div>

                <div>
                  <label className="app-form-label">Estado</label>
                  <div className="cl-status-chips">
                    {COLUMNAS.map(c => (
                      <button type="button" key={c.status}
                        className={`cl-status-chip${editingItem.status === c.status ? " active" : ""}`}
                        style={editingItem.status === c.status ? {borderColor: c.color, background: `${c.color}18`, color: c.color} : {}}
                        onClick={() => updateContentStatus(editingItem.id, c.status)}>
                        {c.icon} {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button type="button" onClick={() => { confirmDelete("¿Eliminar esta pieza?", () => setContentItems((c) => c.filter((ci) => ci.id !== editingItem.id))); setEditingContentId(null); }}
                  style={{border:"none",background:"none",color:"var(--muted)",cursor:"pointer",fontSize:"12px",fontWeight:600,padding:"4px 0"}}>
                  Eliminar pieza
                </button>
              </div>
            </div>
          </div>
        )}

      </section>
    );
  }
  function renderHome() {
    const todayISO   = toInputDate();
    const todayDay   = ["D","L","M","X","J","V","S"][new Date().getDay()];
    const DAY_LABELS = [["L","Lunes"],["M","Martes"],["X","Miércoles"],["J","Jueves"],["V","Viernes"],["S","Sábado"],["D","Domingo"]];
    const homeProgress  = homeTasks.length ? Math.round((completedHomeTasks / homeTasks.length) * 100) : 0;
    const pendingCount  = homeTasks.filter(t => !t.done).length;
    const TABS = ["Hoy","Tareas","Menú","Mis Finanzas"];

    // ── Abi menu database — por país y dieta, 4 comidas por día ──
    const MD=(d,a,c,s)=>({desayuno:d,almuerzo:a,cena:c,snack:s});
    const ABI_MENU_DB = {
      colombia:{
        // Rediseñado con base en las Guías Alimentarias Basadas en Alimentos
        // (GABA) del ICBF/Min. Salud: plato saludable con abundantes frutas y
        // verduras, proteína variada (pollo, pescado, huevo, leguminosas —
        // menos carne roja/embutidos), carbohidratos (arroz/papa/arepa) en
        // porción moderada y sin repetirse en la misma comida, lácteos
        // moderados, y azúcar/frituras como excepción semanal, no diaria.
        normal:[
          {L:MD("Huevos revueltos con arepa, tomate y jugo de fruta","Pollo a la plancha con arroz, ensalada de repollo y aguacate","Sopa de verduras con costilla","Yogur natural con fruta picada"),M:MD("Avena con fruta y canela","Lentejas guisadas con arroz y ensalada fresca","Pescado al horno con papa criolla y ensalada","Kumis con banano"),X:MD("Changua con huevo y pan integral","Sudado de pollo con papa, arveja y ensalada","Crema de ahuyama con costilla de res","Fruta con nueces"),J:MD("Huevos pericos con arepa y jugo natural","Fríjoles con arroz (porción moderada), aguacate y ensalada","Sopa de lentejas con verduras","Fruta de temporada"),V:MD("Tostadas integrales con huevo y queso","Carne asada con yuca, ensalada abundante y limón","Crema de tomate con pollo desmechado","Yogur natural con granola"),S:MD("Calentado con huevo y fruta","Bandeja paisa ligera (poco chicharrón, más ensalada y aguacate)","Sancocho de pollo con verduras","Helado de fruta natural"),D:MD("Arepa con queso y fruta picada","Sancocho de gallina con yuca, plátano y ensalada","Crema de verduras","Brevas con queso campesino")},
          {L:MD("Huevos con espinaca y arepa","Pescado a la plancha con arroz y ensalada de aguacate","Sopa de verduras con pollo","Fruta picada"),M:MD("Yogur con granola y fruta","Garbanzos guisados con arroz y ensalada","Pollo al horno con puré de papa y ensalada","Kumis con fruta"),X:MD("Changua con pan integral","Carne molida con arroz, arveja y ensalada","Crema de brócoli con pollo","Nueces y fruta"),J:MD("Huevos revueltos con tomate y arepa","Lentejas con plátano maduro y ensalada","Sopa de pescado con verduras","Fruta de temporada"),V:MD("Avena con fruta y semillas","Pechuga a la plancha con arroz integral y ensalada","Crema de ahuyama","Yogur natural"),S:MD("Tostadas con huevo y aguacate","Sancocho de pescado costeño con verduras","Sopa de verduras con costilla","Fruta con queso"),D:MD("Arepa con huevo y jugo","Asado de res con papa criolla y ensalada abundante","Crema de tomate","Arequipe con fruta (porción pequeña)")},
          {L:MD("Huevos con arepa y fruta","Lentejas con arroz, aguacate y ensalada","Sopa de verduras con pollo desmechado","Yogur con fruta"),M:MD("Avena con fruta picada","Pollo guisado con papa, arveja y ensalada","Pescado al horno con ensalada","Kumis con banano"),X:MD("Changua con huevo","Fríjoles con arroz moderado y ensalada","Crema de zapallo con costilla","Fruta y nueces"),J:MD("Tostadas con huevo y queso","Carne asada con yuca y ensalada fresca","Sopa de lentejas","Fruta de temporada"),V:MD("Huevos pericos con arepa","Garbanzos con verduras salteadas y arroz","Crema de tomate con pollo","Yogur natural"),S:MD("Calentado ligero con huevo","Sancocho de gallina con verduras","Sopa de pasta con pollo","Helado de fruta"),D:MD("Arepa con queso y fruta","Pescado sudado con arroz y ensalada abundante","Crema de verduras","Fruta con queso campesino")},
        ],
        vegetariano:[
          {L:MD("Avena con fruta y semillas","Arroz con lentejas y ensalada de verduras","Crema de verduras con queso","Galletas integrales con fruta"),M:MD("Tostadas con aguacate y huevo","Pasta integral con salsa de tomate y queso","Crema de brócoli","Fruta"),X:MD("Jugo natural con pan integral y huevo","Garbanzos guisados con arroz y ensalada","Huevos revueltos con espinaca","Yogur"),J:MD("Granola con leche y fruta","Lentejas con arroz, plátano y ensalada","Ensalada de quinua con queso","Maní"),V:MD("Avena con banano y semillas","Quesadillas de espinaca y queso con ensalada","Arroz con verduras salteadas","Fruta"),S:MD("Tostadas con aguacate y huevo","Pizza casera de vegetales con queso","Sopa de tomate con huevo","Galletas integrales"),D:MD("Huevos benedictinos con espinaca","Crema de zapallo con ensalada y queso","Pasta integral al pesto","Yogur con granola")},
          {L:MD("Huevos con espinaca y tostadas","Garbanzos con arroz y ensalada de tomate","Crema de ahuyama con queso","Fruta"),M:MD("Yogur con granola y fruta","Lentejas con plátano y ensalada fresca","Tortilla española con ensalada","Nueces"),X:MD("Avena con fruta picada","Arroz con vegetales salteados y huevo","Crema de brócoli con queso","Fruta"),J:MD("Tostadas con queso y tomate","Quinua con verduras y aguacate","Sopa de lentejas","Yogur natural"),V:MD("Huevos revueltos con champiñones","Berenjenas rellenas de vegetales y queso","Arroz con ensalada","Fruta"),S:MD("Panqueques integrales con fruta","Pasta primavera con queso","Crema de espinaca","Maní"),D:MD("Arepa de queso con fruta","Falafel casero con ensalada y hummus","Sopa de verduras","Fruta con yogur")},
        ],
        economico:[
          {L:MD("Huevo con arepa y fruta","Fríjoles con arroz y plátano, ensalada","Sopa de papa con verduras","Fruta de temporada"),M:MD("Huevos con pan integral","Sopa de pasta con pollo desmechado","Arroz con huevo y ensalada","Galletas con fruta"),X:MD("Avena con fruta","Revuelto de huevos con papa y verduras","Fríjoles con arroz","Banano"),J:MD("Pan integral con huevo","Arroz con atún y ensalada","Sopa de fideos con verduras","Maní"),V:MD("Chocolate con pan y huevo","Lentejas con aguacate y arroz","Crema de tomate","Fruta"),S:MD("Calentado con huevo","Estofado económico de verduras y carne","Sopa de arroz con verduras","Galletas integrales"),D:MD("Changua con huevo","Sancocho de papa con verduras y pollo","Fríjoles con arroz","Fruta de temporada")},
          {L:MD("Arepa con huevo y fruta","Lentejas con arroz y ensalada de repollo","Sopa de verduras con papa","Fruta"),M:MD("Avena con fruta","Huevos con papa y verduras salteadas","Fríjoles con plátano","Banano"),X:MD("Pan integral con huevo","Arroz con verduras y pollo desmechado","Sopa de lentejas","Fruta"),J:MD("Changua con pan","Garbanzos guisados con arroz","Crema de ahuyama","Maní"),V:MD("Huevos con arepa","Arroz con atún y ensalada fresca","Sopa de papa con verduras","Fruta"),S:MD("Calentado ligero","Sudado de pollo con papa y verduras","Sopa de arroz","Galletas con fruta"),D:MD("Huevo con arepa y jugo","Sancocho de verduras con pollo","Fríjoles con arroz","Fruta de temporada")},
        ],
      },
      mexico:{
        normal:[
          {L:MD("Chilaquiles con crema y queso","Tacos de pollo con salsa verde","Sopa de lima yucateca","Fruta picada"),M:MD("Tamales con atole","Enchiladas rojas con crema","Caldo de pollo","Elote con chile"),X:MD("Pan dulce con café","Chile relleno con arroz rojo","Sopa de fideo","Mango"),J:MD("Huevos rancheros con frijoles","Pollo en mole verde","Crema de verduras","Jícama con limón"),V:MD("Quesadillas con frijoles","Tostadas de tinga de pollo","Sopa de tortilla","Fruta"),S:MD("Enfrijoladas con queso","Pozole rojo con tostadas","Tamales refritos","Cacahuates"),D:MD("Huevos a la mexicana","Caldo tlalpeño con pollo","Frijoles de olla","Fruta de temporada")},
        ],
        vegetariano:[
          {L:MD("Avena con fruta y miel","Tacos de nopales con queso","Sopa de fideo seco","Jícama"),M:MD("Pan dulce con café de olla","Enchiladas verdes de queso","Crema de chayote","Fruta"),X:MD("Tostadas con frijoles","Quesadillas de champiñones","Sopa de verduras","Pepino con limón"),J:MD("Huevos divorciados","Chiles rellenos de queso","Crema de calabaza","Maní"),V:MD("Fruta con granola","Tostadas de frijoles con aguacate","Sopa de lentejas","Fruta"),S:MD("Molletes con queso","Tamales de rajas con queso","Elote hervido","Cacahuates"),D:MD("Atole con pan","Arroz con rajas","Frijoles con queso","Fruta")},
        ],
        economico:[
          {L:MD("Tortillas con frijoles","Arroz rojo con frijoles","Sopa de pasta","Fruta"),M:MD("Pan con mantequilla","Quesadillas de frijoles","Sopa de verduras","Pepino"),X:MD("Avena","Huevos a la mexicana","Arroz rojo","Fruta"),J:MD("Tortillas con huevo","Sopa de verduras con chile","Frijoles","Limón con sal"),V:MD("Chilaquiles simples","Arroz con leche de coco","Sopa de fideos","Fruta"),S:MD("Pan con crema","Carnitas básicas con tortillas","Caldo de frijoles","Fruta"),D:MD("Atole de maíz","Caldo de pollo con verduras","Frijoles de olla","Fruta")},
        ],
      },
      argentina:{
        normal:[
          {L:MD("Tostadas con mermelada y mate","Milanesa napolitana con papas","Sopa de verduras","Fruta"),M:MD("Medialunas con café","Tallarines con estofado de carne","Ensalada mixta","Alfajor"),X:MD("Tostadas con queso y mate","Locro norteño con pan","Sopa de cebolla","Fruta"),J:MD("Huevos revueltos con pan","Empanadas de carne al horno","Crema de verduras","Nueces"),V:MD("Yogur con granola","Pollo al horno con ensalada","Fideos con manteca","Fruta"),S:MD("Huevos con pan y mate","Asado con chimichurri","Ensalada rusa","Fruta"),D:MD("Facturas con mate","Puchero de verduras y carne","Sopa de pollo","Dulce de leche con galletitas")},
        ],
        vegetariano:[
          {L:MD("Tostadas con palta y mate","Milanesa de soja con papas","Sopa de verduras","Fruta"),M:MD("Medialunas con café","Fideos con salsa de tomates","Ensalada caprese","Alfajor vegano"),X:MD("Granola con leche","Tarta de verduras al horno","Crema de zapallo","Fruta"),J:MD("Huevos revueltos con pan","Ensalada de lentejas con queso","Sopa fría de tomate","Nueces"),V:MD("Yogur con frutas","Tortilla española de papas","Fideos con pesto","Fruta"),S:MD("Tostadas con queso","Pizza de mozzarella y albahaca","Ensalada mixta","Fruta"),D:MD("Mate con bizcochos","Berenjenas a la parmesana","Sopa de lentejas","Fruta")},
        ],
        economico:[
          {L:MD("Pan con mantequilla y mate","Guiso de lentejas con pan","Sopa de verduras","Fruta"),M:MD("Tostadas con azúcar","Fideos con manteca y queso","Ensalada simple","Galletas"),X:MD("Avena con leche","Sopa de verduras","Arroz con papas","Fruta"),J:MD("Huevos duros con pan","Arroz con papas","Caldo de pollo","Fruta"),V:MD("Pan con mermelada","Tortilla de papa y cebolla","Sopa de lentejas","Galletas"),S:MD("Mate con pan","Revuelto de huevos con verduras","Fideos simples","Fruta"),D:MD("Tostadas con mate","Polenta con tuco de tomate","Sopa de pan","Fruta")},
        ],
      },
      peru:{
        normal:[
          {L:MD("Pan con mantequilla y café","Lomo saltado con arroz y papas","Sopa de menestrón","Fruta de temporada"),M:MD("Quinua con leche y canela","Ají de gallina con arroz","Caldo de gallina","Mazamorra morada"),X:MD("Pan con queso y café","Causa limeña de atún","Sopa de quinua","Fruta"),J:MD("Huevos revueltos con pan","Seco de pollo con frejoles","Crema de verduras","Choclo"),V:MD("Avena con leche","Tallarín saltado de pollo","Sopa de pollo","Fruta"),S:MD("Pan con jamón y jugo","Ceviche de pescado con choclo","Anticuchos","Mazamorra"),D:MD("Chicha morada con pan","Caldo de gallina peruano","Arroz con leche","Fruta")},
        ],
        vegetariano:[
          {L:MD("Quinua con leche","Tacu tacu de frejoles","Sopa de verduras","Fruta"),M:MD("Pan con palta","Causa de papa con palta","Crema de zapallo","Choclo"),X:MD("Avena","Sopa de fideos con huevo","Arroz con frejoles","Fruta"),J:MD("Tostadas con queso","Ensalada de quinua","Sopa de verduras","Maní"),V:MD("Granola","Papa rellena vegetariana","Caldo de verduras","Fruta"),S:MD("Pan con mantequilla","Arroz con leche y canela","Sopa de lentejas","Canchita"),D:MD("Chicha de quinua","Crema de zapallo con pan","Tacu tacu básico","Fruta")},
        ],
        economico:[
          {L:MD("Pan con café","Arroz con frejoles y plátano","Sopa de verduras","Fruta"),M:MD("Avena","Sopa de verduras con fideos","Arroz blanco","Banano"),X:MD("Pan con queso","Tallarín verde con papas","Caldo simple","Fruta"),J:MD("Huevos hervidos","Revuelto de huevos con papas","Frejoles","Fruta"),V:MD("Avena con azúcar","Guiso de arroz amarillo","Sopa de papa","Fruta"),S:MD("Pan con mermelada","Pan con palta y huevo","Sopa de verduras","Fruta"),D:MD("Arroz con leche","Caldo de verduras","Arroz simple","Fruta")},
        ],
      },
      venezuela:{
        normal:[
          {L:MD("Arepas con perico","Pabellón criollo con tajadas","Sopa de pollo venezolana","Fruta"),M:MD("Cachitos con café","Pollo guisado con arroz blanco","Caraotas negras","Papelón con limón"),X:MD("Pan de jamón con jugo","Arroz con pollo venezolano","Sopa de verduras","Fruta"),J:MD("Tequeños con café","Bistec encebollado con arroz","Caldo de pollo","Cambur"),V:MD("Arepas con queso blanco","Carne mechada con caraotas","Sopa de pasta","Fruta"),S:MD("Cachapas con queso","Hallacas con ensalada","Pernil con arroz","Bienmesabe"),D:MD("Arepas dominicales","Hervido de res con verduras","Sancocho","Fruta")},
        ],
        vegetariano:[
          {L:MD("Arepas de queso","Caraotas negras con arroz","Sopa de verduras","Fruta"),M:MD("Pan de queso con café","Bollitos de maíz con queso","Crema de auyama","Cambur"),X:MD("Tostadas con margarina","Sopa de verduras con yuca","Arroz blanco","Fruta"),J:MD("Cachapas simples","Pasta con queso crema y tomates","Sopa de lentejas","Nueces"),V:MD("Avena","Arroz con vegetales","Caraotas","Fruta"),S:MD("Cachapas con queso de mano","Pastelitos de queso","Sopa de auyama","Fruta"),D:MD("Hallaquitas de maíz","Arroz con vegetales salteados","Caraotas con plátano","Fruta")},
        ],
        economico:[
          {L:MD("Arepa con café","Arroz con caraotas y plátano","Sopa de pasta","Fruta"),M:MD("Pan con margarina","Sopa de pasta con pollo","Caraotas","Cambur"),X:MD("Avena","Arepas con queso","Arroz blanco","Fruta"),J:MD("Arepa con queso","Pasta con salsa de tomate","Caraotas","Fruta"),V:MD("Pan con margarina","Caraotas con tajadas","Sopa de verduras","Fruta"),S:MD("Cachapas simples","Arroz con huevo frito","Sopa básica","Fruta"),D:MD("Arepa con mantequilla","Sopa de verduras con arepa","Caraotas","Fruta")},
        ],
      },
      chile:{
        normal:[
          {L:MD("Tostadas con palta y café","Cazuela de vacuno con zapallo","Sopa de verduras","Fruta"),M:MD("Pan con mantequilla y té","Porotos con rienda","Ensalada chilena","Fruta"),X:MD("Huevos revueltos con pan","Pastel de choclo","Sopa de pollo","Fruta"),J:MD("Yogur con granola","Empanadas de pino al horno","Crema de verduras","Nueces"),V:MD("Avena con leche","Chorrillana con huevo","Sopa de fideos","Fruta"),S:MD("Pancakes con miel","Asado al palo con pebre","Ensalada mixta","Fruta"),D:MD("Huevos con pan y café","Caldo de vacuno con papas","Sopa de lentejas","Fruta")},
        ],
        vegetariano:[
          {L:MD("Tostadas con palta","Porotos con rienda sin carne","Sopa de verduras","Fruta"),M:MD("Yogur con granola","Cazuela de verduras","Ensalada chilena","Nueces"),X:MD("Pan con queso","Pastel de choclo vegetariano","Crema de zapallo","Fruta"),J:MD("Avena","Ensalada chilena con pan amasado","Sopa de lentejas","Fruta"),V:MD("Tostadas con mermelada","Tarta de espinaca y queso","Sopa de fideos","Fruta"),S:MD("Huevos revueltos","Pizza napolitana","Ensalada mixta","Fruta"),D:MD("Pan con mantequilla","Sopa de verduras con pan","Arroz con verduras","Fruta")},
        ],
        economico:[
          {L:MD("Pan con mantequilla","Arroz graneado con huevo frito","Sopa de pollo","Fruta"),M:MD("Avena con azúcar","Porotos granados","Ensalada","Fruta"),X:MD("Tostadas","Sopa de pollo con fideos","Arroz con verduras","Fruta"),J:MD("Pan con huevo","Guiso de arroz con verduras","Sopa simple","Fruta"),V:MD("Avena","Revuelto de papas y cebolla","Arroz con huevo","Fruta"),S:MD("Pan con palta","Pan con palta","Sopa de verduras","Fruta"),D:MD("Huevos con pan","Caldo de pollo con fideos","Arroz blanco","Fruta")},
        ],
      },
      espana:{
        normal:[
          {L:MD("Tostadas con aceite y jamón","Paella valenciana","Gazpacho andaluz","Fruta"),M:MD("Churros con chocolate","Cocido madrileño","Sopa de ajo castellana","Fruta"),X:MD("Pan con tomate y aceite","Tortilla española con pan","Crema de verduras","Fruta"),J:MD("Huevos con pan","Merluza al horno con papas","Sopa de pescado","Fruta"),V:MD("Yogur con miel","Croquetas de jamón con ensalada","Caldo de pollo","Fruta"),S:MD("Tostadas con mantequilla","Pulpo a la gallega con cachelos","Gazpacho","Fruta"),D:MD("Pan con aceite y café","Caldo gallego","Empanada gallega","Fruta")},
        ],
        vegetariano:[
          {L:MD("Tostadas con tomate y aceite","Pisto manchego con huevo","Gazpacho","Fruta"),M:MD("Magdalenas con café","Gazpacho con tostadas","Crema de verduras","Fruta"),X:MD("Pan con aceite","Tortilla española de patatas","Sopa fría de tomate","Fruta"),J:MD("Yogur con granola","Lentejas estofadas con pimentón","Crema de calabacín","Fruta"),V:MD("Tostadas con mermelada","Berenjenas rellenas de verduras","Sopa de verduras","Fruta"),S:MD("Cereales con leche","Pizza española de verduras","Ensalada mixta","Fruta"),D:MD("Pan con aceite y tomate","Crema de verduras asadas","Huevos al plato","Fruta")},
        ],
        economico:[
          {L:MD("Pan con aceite","Lentejas estofadas con pan","Sopa de verduras","Fruta"),M:MD("Tostadas con mantequilla","Sopa de ajo castellana","Arroz a la cubana","Fruta"),X:MD("Pan con tomate","Arroz a la cubana con tomate","Sopa de fideos","Fruta"),J:MD("Cereales","Tortilla de patatas y cebolla","Caldo de pollo","Fruta"),V:MD("Pan con mermelada","Pasta con tomate y orégano","Ensalada","Fruta"),S:MD("Tostadas","Pan con tomate y aceite","Sopa de lentejas","Fruta"),D:MD("Leche con galletas","Caldo de verduras con pan","Arroz blanco","Fruta")},
        ],
      },
      brasil:{
        normal:[
          {L:MD("Pão de queijo com café","Feijoada com arroz e farofa","Caldo verde","Fruta"),M:MD("Tapioca com queijo","Frango grelhado com arroz e feijão","Sopa de legumes","Açaí"),X:MD("Bolo de banana com café","Macarrão à bolonhesa","Arroz com feijão","Fruta"),J:MD("Iogurte com granola","Moqueca de peixe com arroz","Sopa de cenoura","Fruta"),V:MD("Pão com manteiga","Churrasco de frango com mandioca","Feijão tropeiro","Fruta"),S:MD("Vitamina de fruta","Picanha com arroz e farofa","Caldinho de feijão","Fruta"),D:MD("Cuscuz com ovo","Cozido brasileiro","Sopa de galinha","Fruta")},
        ],
        vegetariano:[
          {L:MD("Tapioca com queijo","Arroz com feijão e salada","Sopa de legumes","Fruta"),M:MD("Pão de queijo com café","Macarrão com molho de tomate","Creme de abóbora","Fruta"),X:MD("Aveia com fruta","Sopa de mandioca com verduras","Arroz com feijão","Fruta"),J:MD("Iogurte com granola","Quibe de aveia assado","Sopa de cenoura","Fruta"),V:MD("Vitamina verde","Empadão de legumes","Feijão simples","Fruta"),S:MD("Cuscuz com queijo","Pizza margherita","Sopa de tomate","Fruta"),D:MD("Açaí com granola","Creme de abóbora","Arroz integral","Fruta")},
        ],
        economico:[
          {L:MD("Pão com manteiga","Arroz com feijão e ovo frito","Sopa de legumes","Fruta"),M:MD("Tapioca simples","Macarrão simples com tomate","Feijão","Banana"),X:MD("Aveia com leite","Sopa de legumes","Arroz com ovo","Fruta"),J:MD("Pão com ovo","Farofa com banana","Caldo de feijão","Fruta"),V:MD("Cuscuz","Frango com batata cozida","Feijão simples","Fruta"),S:MD("Pão com margarina","Tapioca com queijo","Sopa de macarrão","Fruta"),D:MD("Mingau de aveia","Caldo de feijão com pão","Arroz simples","Fruta")},
        ],
      },
      internacional:{
        normal:[
          {L:MD("Smoothie bowl con granola","Pollo al curry con arroz basmati","Ramen de pollo japonés","Fruta"),M:MD("Tostadas con aguacate y huevo","Pasta carbonara italiana","Bowl mediterráneo con hummus","Nueces"),X:MD("Yogur griego con fruta","Salmón a la plancha con ensalada","Sopa thai de coco","Fruta"),J:MD("Granola con leche","Bowl mediterráneo con hummus","Pollo tikka masala","Fruta"),V:MD("Huevos benedictinos","Tacos mexicanos con guacamole","Sopa de tomate","Galletas"),S:MD("Pancakes con miel","Paella de mariscos","Pollo teriyaki con arroz","Fruta"),D:MD("Tostadas francesas","Estofado de res al vino tinto","Sopa de cebolla","Fruta")},
        ],
        vegetariano:[
          {L:MD("Smoothie verde con pan","Buddha bowl de quinua","Sopa de lentejas rojas","Fruta"),M:MD("Tostadas con pesto","Pasta al pesto con tomates","Crema de zanahoria","Nueces"),X:MD("Yogur con semillas","Curry de garbanzos indio","Sopa de miso","Fruta"),J:MD("Avena con fruta","Falafel con pita y tzatziki","Bowl de verduras asadas","Hummus con zanahoria"),V:MD("Granola con leche","Bowl de tofu teriyaki","Sopa de tomate","Fruta"),S:MD("Tostadas con aguacate","Pizza de vegetales","Ensalada mediterránea","Fruta"),D:MD("Pancakes de avena","Sopa de lentejas rojas","Dal de lentejas","Fruta")},
        ],
        economico:[
          {L:MD("Pan con huevo","Arroz frito con huevo estilo asiático","Sopa de verduras","Fruta"),M:MD("Avena","Pasta con salsa de tomate","Lentejas","Banana"),X:MD("Tostadas con mermelada","Sopa de verduras","Arroz con huevo","Fruta"),J:MD("Pan con mantequilla","Lentejas con arroz y especias","Caldo de verduras","Fruta"),V:MD("Cereales","Quesadillas de frijoles","Sopa de fideos","Fruta"),S:MD("Tostadas","Arroz con vegetales salteados","Sopa simple","Fruta"),D:MD("Avena caliente","Caldo vegetal con pan","Arroz blanco","Fruta")},
        ],
      },
    };
    const generateAbiMenu = () => {
      const countryDB = ABI_MENU_DB[abiMenuPrefs.pais] || ABI_MENU_DB.colombia;
      const pool = countryDB[abiMenuPrefs.dieta] || countryDB.normal;
      return pool[Math.floor(Math.random()*pool.length)];
    };

    // ── Grocery from menu ──
    const INGREDIENT_HINTS = [
      [/pollo/i,"Pollo (kg)"],[/pasta|macarr/i,"Pasta (500g)"],[/arroz/i,"Arroz (kg)"],
      [/lentejas/i,"Lentejas (500g)"],[/pescado|salmón/i,"Pescado (500g)"],[/carne|res|bife|lomo/i,"Carne de res (500g)"],
      [/fríjoles|frijoles|feijão|caraotas|frejoles/i,"Fríjoles (500g)"],[/huevo|huevos|ovo|perico/i,"Huevos (12 und)"],[/atún/i,"Atún en lata"],
      [/papa|papas|patata|batata/i,"Papas (kg)"],[/tomate/i,"Tomates (kg)"],[/aguacate|palta|abacate/i,"Aguacates"],
      [/plátano|banana|banano|cambur/i,"Plátanos"],[/queso|queijo/i,"Queso (250g)"],[/pan|pão|arepa|tortilla|tostada/i,"Pan"],
      [/yuca|mandioca/i,"Yuca (kg)"],[/quinua|quinoa/i,"Quinua (500g)"],[/leche|leite/i,"Leche (lt)"],[/fruta/i,"Frutas variadas"],
      [/espinaca/i,"Espinaca"],[/garbanzo/i,"Garbanzos (500g)"],[/kumis|yogur|iogurte/i,"Yogur/kumis"],[/brócoli/i,"Brócoli"],
      [/champiñon|champiñón/i,"Champiñones"],[/berenjena/i,"Berenjenas"],[/arveja/i,"Arvejas"],[/repollo/i,"Repollo"],
      [/ahuyama|zapallo|calabaza|auyama/i,"Ahuyama/zapallo"],[/hummus|garbanzo/i,"Garbanzos (500g)"],[/granola/i,"Granola"],
    ];
    // Extraída aparte para poder calcularla tanto del menú YA guardado
    // (weekMenu, botón manual "Importar del menú") como de una sugerencia que
    // AÚN no se ha guardado (abiMenuSuggestion) — este segundo caso es el que
    // permite armar la lista de mercado en el mismo clic de "Usar este menú",
    // sin esperar a que weekMenu se actualice en el próximo render.
    const computeSuggestedGrocery = (menuObj) => {
      const found = new Set();
      Object.values(menuObj || {}).forEach(dayMenu => {
        if (!dayMenu) return;
        const meals = typeof dayMenu==="string" ? [dayMenu] : Object.values(dayMenu).filter(Boolean);
        meals.forEach(meal => INGREDIENT_HINTS.forEach(([rx,item]) => { if (rx.test(meal)) found.add(item); }));
      });
      found.add("Aceite de cocina"); found.add("Sal y condimentos");
      return [...found];
    };
    const suggestedGrocery = computeSuggestedGrocery(weekMenu);
    const addGroceryItems = (items) => {
      const existing = groceryList.map(g => g.text);
      const newItems = items.filter(s => !existing.includes(s)).map(text => ({id:Date.now()+Math.random(),text,done:false,fromMenu:true}));
      if (newItems.length) setGroceryList(c => [...c,...newItems]);
      return newItems.length;
    };
    const addSuggestedToList = () => addGroceryItems(suggestedGrocery);

    // ── Family presence this week ──
    const parseMinutes = t => t==="15 min"?15:t==="30 min"?30:t==="1 hora"?60:t?.includes("Más")?90:30;
    const monday = (() => { const n=new Date(); n.setDate(n.getDate()-(n.getDay()===0?6:n.getDay()-1)); n.setHours(0,0,0,0); return n; })();
    const thisWeekMoments = (purpose.presenceMoments||[]).filter(m => new Date(m.date) >= monday);
    const minutesByRole = {};
    thisWeekMoments.forEach(m => { const mins=parseMinutes(m.tiempo); (m.quien||[]).forEach(role => { minutesByRole[role]=(minutesByRole[role]||0)+mins; }); });
    const topFamilyRole = Object.keys(minutesByRole).length ? Object.entries(minutesByRole).sort((a,b)=>b[1]-a[1])[0][0] : null;
    const DEFAULT_ROLES = [{id:"r1",role:"Hijo/a",emoji:"👧"},{id:"r2",role:"Pareja",emoji:"💑"},{id:"r3",role:"Padres",emoji:"👵"},{id:"r4",role:"Amiga",emoji:"👯"}];
    const activeFamilyMembers = familyMembers.length ? familyMembers : DEFAULT_ROLES;
    const toggleQuien = label => setPresenceForm(f => ({...f, quien: f.quien.includes(label)?f.quien.filter(q=>q!==label):[...f.quien,label]}));
    const savePresence = () => {
      if (!presenceForm.quien.length && !presenceForm.queHicieron.trim()) return;
      updatePurpose("presenceMoments",[...(purpose.presenceMoments||[]),{id:Date.now(),date:new Date().toISOString(),quien:presenceForm.quien,queHicieron:presenceForm.queHicieron,tiempo:presenceForm.tiempo}]);
      setPresenceForm({quien:[],queHicieron:"",tiempo:"30 min"});
      setPresenceCelebration(true); setTimeout(()=>setPresenceCelebration(false),4000);
    };
    const VICTORY_MSGS = ["Ese momento cuenta para siempre. 🌸","Estar presente es el regalo más grande. 💛","No lo olvidarán. Ni tú. ✨","Eso es lo que importa de verdad. 💕","Una mamá presente no necesita ser perfecta. 🌿"];
    const victoryMsg = VICTORY_MSGS[Math.floor(Date.now()/1000)%VICTORY_MSGS.length];

    // ── Finance analysis ──
    const homeBudgetByType = {};
    homeBudget.forEach(item => { homeBudgetByType[item.type]=(homeBudgetByType[item.type]||0)+item.amount; });
    const financeRecs = [];
    if (homeAvailable < 0) financeRecs.push({icon:"🚨",text:"Tus gastos superan tus ingresos. Identifica un gasto variable que puedas reducir esta semana."});
    else if (homeBudgetTotals.savings===0&&homeBudgetTotals.income>0) financeRecs.push({icon:"💡",text:"Aún no tienes ahorro registrado. Separa un monto fijo al inicio del mes, aunque sea pequeño."});
    if (homeBudgetTotals.income>0&&(homeSpent/homeBudgetTotals.income)>0.9) financeRecs.push({icon:"⚠️",text:"Estás gastando más del 90% de tus ingresos. Busca reducir al menos un gasto hormiga."});
    if (financeRecs.length===0&&homeAvailable>0) financeRecs.push({icon:"✅",text:"Tus finanzas del hogar están equilibradas. Considera aumentar tu porcentaje de ahorro un 5%."});

    return (
      <section className="panel workspace-panel">
        <div className="section-title">
          <h2>Mi Hogar 🌸</h2>
          <p>{pendingCount===0 ? "Todo al día — gran trabajo hoy 🌟" : `${pendingCount} pendiente${pendingCount>1?"s":""} · ${homeProgress}% completado`}</p>
        </div>

        {/* Tab nav */}
        <div className="home-tab-nav" style={{"--tab-idx": homeTab}}>
          {TABS.map((label,i) => (
            <button key={i} type="button" onClick={() => setHomeTab(i)} className={`home-tab-btn${homeTab===i?" home-tab-btn--active":""}`}>{label}</button>
          ))}
        </div>

        {/* ── TAB 0: HOY ── */}
        {homeTab === 0 && (
          <div key="tab-0" className="tab-content-anim">
          <div className="home-today-grid">
            <div className="home-today-card home-today-card--menu">
              <div className="home-today-card-menu-top">
                <span className="home-today-card-ico">🍽️</span>
                <span className="home-today-card-ai-badge">✨ IA</span>
              </div>
              <p className="home-today-card-label" style={{color:"rgba(255,255,255,0.75)"}}>Menú de hoy</p>
              {(()=>{const tm=weekMenu[todayDay]; const hasMenu=tm&&(typeof tm==="string"?tm:Object.values(tm).some(Boolean));
                if(!hasMenu) return <p className="home-today-card-empty" style={{color:"rgba(255,255,255,0.65)"}}>Sin planear aún</p>;
                const d=typeof tm==="string"?{almuerzo:tm}:tm;
                return <div style={{display:"flex",flexDirection:"column",gap:"3px"}}>
                  {d.desayuno&&<p style={{margin:0,fontSize:"11px",color:"rgba(255,255,255,0.8)"}}><span style={{opacity:0.7}}>🌅</span> {d.desayuno}</p>}
                  {d.almuerzo&&<p style={{margin:0,fontSize:"13px",fontWeight:700,color:"#fff"}}><span style={{opacity:0.8}}>🍽️</span> {d.almuerzo}</p>}
                  {d.cena&&<p style={{margin:0,fontSize:"11px",color:"rgba(255,255,255,0.8)"}}><span style={{opacity:0.7}}>🌙</span> {d.cena}</p>}
                  {d.snack&&<p style={{margin:0,fontSize:"11px",color:"rgba(255,255,255,0.75)"}}><span style={{opacity:0.7}}>🍎</span> {d.snack}</p>}
                </div>;
              })()}
              <button type="button" className="home-today-card-menu-cta" onClick={() => setShowMenuModal(true)}>
                {weekMenu[todayDay]&&Object.values(typeof weekMenu[todayDay]==="string"?{a:weekMenu[todayDay]}:weekMenu[todayDay]).some(Boolean) ? "Cambiar menú" : <><span className="abi-avatar">A</span> Planear con Abi</>}
              </button>
            </div>
            {(()=>{
              // "Rutina de hoy" y "Hijos hoy" leen de `appointments` (misma fuente que la
              // pestaña Semana) filtrando por categoría — homeRoutines/kidsSchedule quedaron
              // huérfanos desde el rediseño de Mi Hogar: ya no hay ningún formulario que los
              // escriba, así que estas tarjetas nunca podían mostrar datos reales.
              const todayApts = appointments.filter(a => apptMatchesDate(a, todayISO)).sort((a,b)=>(a.time||"").localeCompare(b.time||""));
              const routineToday = todayApts.filter(a => a.type === "Limpieza");
              const kidsToday    = todayApts.filter(a => a.type === "Extracurricular");
              return (<>
                <div className="home-today-card">
                  <span className="home-today-card-ico">🧹</span>
                  <p className="home-today-card-label">Rutina de hoy</p>
                  {routineToday.length
                    ? <><p className="home-today-card-val" style={{color:"var(--purple)"}}>{routineToday[0].title}</p>{routineToday[0].time&&<p style={{margin:0,fontSize:"12px",color:"var(--muted)",fontWeight:600}}>{routineToday[0].time}</p>}</>
                    : <p className="home-today-card-empty">Sin rutina definida</p>}
                  <button type="button" className="home-today-card-btn" style={{color:"var(--purple)"}} onClick={() => setHomeTab(1)}>
                    {routineToday.length ? "Ver tareas →" : "Definir →"}
                  </button>
                </div>
                <div className="home-today-card">
                  <span className="home-today-card-ico">🎒</span>
                  <p className="home-today-card-label">Hijos hoy</p>
                  {kidsToday.length
                    ? <><p className="home-today-card-val" style={{color:"#1D9E75"}}>{kidsToday[0].title}</p>{kidsToday[0].time&&<p style={{margin:0,fontSize:"12px",color:"var(--muted)",fontWeight:600}}>{kidsToday[0].time}</p>}</>
                    : <p className="home-today-card-empty">Sin actividades</p>}
                  <button type="button" className="home-today-card-btn" style={{color:"#1D9E75"}} onClick={() => setHomeTab(1)}>
                    {kidsToday.length ? "Ver tareas →" : "Agregar →"}
                  </button>
                </div>
              </>);
            })()}
          </div>
          <RecentProgressCard doneItems={homeTasks.filter(t => t.done && t.completedAt)} color="var(--purple)" />
          </div>
        )}

        {/* ── TAB 1: TAREAS ── */}
        {homeTab === 1 && (
          <div key="tab-1" className="tab-content-anim">
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"16px",flexWrap:"wrap",gap:"8px"}}>
              <div>
                <h3 style={{margin:"0 0 2px"}}>Tareas por área</h3>
                <p className="helper-copy" style={{margin:0}}>Lo que hay que sostener en casa, organizado por área.</p>
              </div>
              <button type="button" className="fin-add-btn" onClick={() => setShowTaskModal(true)}>+ Nueva tarea</button>
            </div>

            {homeTasks.length === 0 ? (
              <div className="card" style={{padding:"28px",textAlign:"center",background:"linear-gradient(135deg,#fdf9f6,#fef4f0)",border:"2px dashed #e8d5c4"}}>
                <p style={{fontSize:"32px",margin:"0 0 10px"}}>🌱</p>
                <h3 style={{margin:"0 0 6px",fontSize:"16px"}}>Sin tareas del hogar todavía</h3>
                <p style={{margin:"0 0 16px",fontSize:"13px",color:"var(--muted)"}}>Agrega tu primera tarea por área.</p>
                <button type="button" className="fin-add-btn" onClick={() => setShowTaskModal(true)}>+ Nueva tarea</button>
              </div>
            ) : (
              <div className="biz-task-area-grid">
                {HOME_CAT_CONFIG.map(cat => {
                  const catTasks = homeTasks.filter(t => (t.category || "Otro") === cat.key);
                  if (!catTasks.length) return null;
                  const catDone = catTasks.filter(t => t.done).length;
                  return (
                    <div key={cat.key} className="biz-task-area-card" style={{background:cat.bg, borderColor:`${cat.color}26`}}>
                      <div className="biz-task-area-head">
                        <span style={{fontSize:"20px"}}>{cat.emoji}</span>
                        <span className="biz-task-area-count" style={{color:cat.color, background:`${cat.color}1c`}}>{catDone}/{catTasks.length}</span>
                      </div>
                      <p className="biz-task-area-title">{cat.key}</p>
                      <div className="biz-task-area-list">
                        {catTasks.map(task => {
                          const days = task.dueDate ? Math.floor((timestampFromInputDate(task.dueDate) - Date.now()) / 86400000) : null;
                          const dueColor = days === null ? "var(--muted)" : days < 0 ? "#EFA576" : days === 0 ? "#e87b1e" : "var(--muted)";
                          const dueLabel = days === null ? null : days < 0 ? `Vencida ${Math.abs(days)}d` : days === 0 ? "Hoy" : days === 1 ? "Mañana" : `En ${days}d`;
                          return (
                            <div key={task.id} className="biz-task-area-row">
                              <input type="checkbox" checked={task.done} onChange={() => toggleHomeTask(task.id)} style={{accentColor:cat.color, flexShrink:0}} />
                              <div style={{flex:1, minWidth:0}}>
                                <span style={{fontSize:"13px", fontWeight:600, color:task.done?"var(--muted)":"var(--ink)", textDecoration:task.done?"line-through":"none"}}>{task.title}</span>
                                <div style={{display:"flex",gap:"6px",flexWrap:"wrap"}}>
                                  {task.priority === "Importante" && <small style={{color:cat.color,fontWeight:700}}>⭐</small>}
                                  {dueLabel && <small style={{color:dueColor,fontWeight:600}}>{dueLabel}</small>}
                                  {task.recurrence && task.recurrence !== "none" && <small style={{color:"var(--muted)",fontWeight:600}}>↻ {task.recurrence === "weekly" ? "semanal" : "mensual"}</small>}
                                </div>
                              </div>
                              <button type="button" onClick={() => openEditHomeTask(task)} title="Editar tarea"
                                style={{border:"none",background:"none",color:"var(--muted)",cursor:"pointer",fontSize:"13px",flexShrink:0,padding:"0 2px"}}>✎</button>
                              <button type="button" onClick={() => confirmDelete("¿Eliminar esta tarea?", () => setHomeTasks(cur => cur.filter(t => t.id !== task.id)))}
                                style={{border:"none",background:"none",color:"var(--muted)",cursor:"pointer",fontSize:"15px",flexShrink:0,padding:"0 2px"}}>×</button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── TAB 2: MENÚ ── */}
        {homeTab === 2 && (
          <div key="tab-2" className="tab-content-anim" style={{display:"flex",flexDirection:"column",gap:"14px"}}>

            {/* Menú semanal */}
            <div className="card" style={{padding:"20px"}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"14px",flexWrap:"wrap",gap:"8px"}}>
                <div>
                  <h3 style={{margin:"0 0 2px",fontSize:"16px"}}>Menú de la semana 🍽️</h3>
                  <p style={{margin:0,fontSize:"13px",color:"var(--muted)"}}>Saber qué cocinar elimina la decisión diaria.</p>
                </div>
                <button type="button" onClick={()=>setShowMenuModal(true)}
                  style={{padding:"7px 14px",background:"rgba(239,165,118,0.09)",border:"none",borderRadius:"8px",cursor:"pointer",fontFamily:"inherit",fontSize:"12px",fontWeight:700,color:"#EFA576",whiteSpace:"nowrap"}}>
                  <span className="abi-avatar">A</span> Planear con Abi
                </button>
              </div>
              <div style={{display:"grid",gap:"8px"}}>
                {DAY_LABELS.map(([key,name])=>{
                  const dm=weekMenu[key]||{}; const isToday=todayDay===key;
                  const upd=(field,val)=>setWeekMenu(m=>({...m,[key]:{...(typeof m[key]==="string"?{almuerzo:m[key]}:m[key]||{}),desayuno:"",almuerzo:"",cena:"",snack:"",...(typeof m[key]==="string"?{almuerzo:m[key]}:m[key]||{}),[field]:val}}));
                  return (
                    <div key={key} style={{padding:"10px 12px",borderRadius:"12px",border:`1px solid ${isToday?"rgba(239,165,118,0.35)":"var(--line)"}`,background:isToday?"#fdf5f7":"#faf7f5"}}>
                      <div style={{display:"flex",alignItems:"center",gap:"8px",marginBottom:"8px"}}>
                        <span style={{width:"26px",height:"26px",borderRadius:"50%",flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center",fontSize:"10px",fontWeight:800,background:isToday?"#EFA576":"var(--line)",color:isToday?"#fff":"var(--muted)"}}>{key}</span>
                        <span style={{fontSize:"12px",fontWeight:700,color:isToday?"#EFA576":"var(--muted)"}}>{name}{isToday?" — Hoy":""}</span>
                      </div>
                      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"5px"}}>
                        {[["desayuno","🌅","Desayuno"],["almuerzo","🍽️","Almuerzo"],["cena","🌙","Cena"],["snack","🍎","Snack"]].map(([field,ico,label])=>(
                          <div key={field}>
                            <p style={{margin:"0 0 3px",fontSize:"10px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.3px"}}>{ico} {label}</p>
                            <input value={(typeof dm==="string"&&field==="almuerzo"?dm:typeof dm==="object"?dm[field]||"":"")}
                              onChange={e=>upd(field,e.target.value)}
                              placeholder={`${name}...`}
                              style={{width:"100%",padding:"6px 8px",font:"inherit",fontSize:"12px",borderRadius:"7px",border:"1px solid rgba(0,0,0,0.1)",background:"#fff",outline:"none",boxSizing:"border-box"}}/>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Lista de mercado */}
            <div className="card" style={{padding:"18px 20px"}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"12px",flexWrap:"wrap",gap:"8px"}}>
                <div>
                  <h3 style={{margin:"0 0 2px",fontSize:"15px"}}>Lista de mercado 🛒</h3>
                  <p style={{margin:0,fontSize:"13px",color:"var(--muted)"}}>Del menú + lo que necesites agregar.</p>
                </div>
                {Object.values(weekMenu).some(v=>v&&(typeof v==="string"?v:Object.values(v).some(Boolean)))&&(
                  <button type="button" onClick={addSuggestedToList}
                    style={{padding:"6px 12px",background:"rgba(14,165,233,0.08)",border:"1px solid rgba(14,165,233,0.25)",borderRadius:"8px",cursor:"pointer",fontFamily:"inherit",fontSize:"12px",fontWeight:700,color:"#0EA5E9",whiteSpace:"nowrap"}}>
                    ✨ Importar del menú
                  </button>
                )}
              </div>
              <form onSubmit={e=>{e.preventDefault();if(!groceryForm.trim())return;setGroceryList(c=>[...c,{id:Date.now(),text:groceryForm.trim(),done:false}]);setGroceryForm("");}} style={{display:"grid",gridTemplateColumns:"1fr auto",gap:"8px",marginBottom:"10px"}}>
                <input placeholder="Agregar item..." value={groceryForm} onChange={e=>setGroceryForm(e.target.value)}
                  style={{padding:"8px 12px",border:"1px solid var(--line)",borderRadius:"8px",font:"inherit",fontSize:"13px",background:"#FAF7F5",outline:"none"}}/>
                <button type="submit" style={{padding:"8px 14px",background:"#EFA576",color:"#fff",border:"none",borderRadius:"8px",cursor:"pointer",fontSize:"15px",fontWeight:700}}>+</button>
              </form>
              {groceryList.length===0
                ?<p style={{margin:0,fontSize:"13px",color:"var(--muted)",fontStyle:"italic"}}>Lista vacía — agrega items o importa del menú.</p>
                :<div style={{display:"grid",gap:"4px",maxHeight:"260px",overflowY:"auto"}}>
                  {groceryList.map(item=>(
                    <label key={item.id} style={{display:"flex",alignItems:"center",gap:"8px",padding:"6px 10px",border:"1px solid var(--line)",borderRadius:"7px",background:item.done?"rgba(47,159,112,0.04)":"#fff",cursor:"pointer"}}>
                      <input type="checkbox" checked={item.done} onChange={()=>setGroceryList(c=>c.map(g=>g.id===item.id?{...g,done:!g.done}:g))} style={{accentColor:"var(--green)",width:"13px",height:"13px",flexShrink:0}}/>
                      <span style={{flex:1,fontSize:"13px",textDecoration:item.done?"line-through":"none",color:item.done?"var(--muted)":"var(--ink)"}}>{item.text}</span>
                      {item.fromMenu&&<span style={{fontSize:"9px",color:"#0EA5E9",fontWeight:700,background:"rgba(14,165,233,0.1)",padding:"1px 5px",borderRadius:"4px"}}>MENÚ</span>}
                      <button type="button" onClick={()=>setGroceryList(c=>c.filter(g=>g.id!==item.id))} style={{border:"none",background:"none",color:"var(--muted)",cursor:"pointer",fontSize:"14px",lineHeight:1,padding:"0 2px"}} aria-label="Cerrar">×</button>
                    </label>
                  ))}
                </div>
              }
            </div>
          </div>
        )}

        {/* ── TAB 3: MIS FINANZAS ── */}
        {homeTab === 3 && (()=>{
          const MONTHS_ES = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
          // Historial: cada número de esta pestaña es del mes que se está viendo. El 1 de cada
          // mes todo arranca en 0 solo porque se cuenta por mes; los meses pasados quedan guardados.
          const thisMonthKey = homeViewMonth && homeViewMonth < _currentMonthKey ? homeViewMonth : _currentMonthKey;
          const isPastMonth = thisMonthKey !== _currentMonthKey;
          const historyMonths = (()=>{
            const set=new Set(homeBudget.map(r=>monthOf(r)).filter(k=>k&&k<_currentMonthKey));
            return [...set].sort().slice(-24);
          })();
          const prevHistMonth = [...historyMonths].reverse().find(k=>k<thisMonthKey) || null;
          const nextHistMonth = isPastMonth ? (historyMonths.find(k=>k>thisMonthKey) || _currentMonthKey) : null;
          const viewMonthName = MONTHS_ES[Number(thisMonthKey.slice(5,7))-1] + (thisMonthKey.slice(0,4)!==_currentMonthKey.slice(0,4)?` ${thisMonthKey.slice(0,4)}`:"");
          const spentByCat = {};
          homeBudget.forEach(item => {
            if (item.catKey && !["Ingreso","Ahorro"].includes(item.type)) {
              const m = item.dueDate ? item.dueDate.slice(0,7) : new Date(item.createdAt||Date.now()).toISOString().slice(0,7);
              if (m === thisMonthKey) spentByCat[item.catKey] = (spentByCat[item.catKey]||0) + item.amount;
            }
          });
          // Incluir pagos fijos marcados como pagados este mes
          homePayments.forEach(p => {
            const extra = paidWithoutRow(p, thisMonthKey);
            if (extra > 0) {
              const k = p.catKey || "hogar";
              spentByCat[k] = (spentByCat[k]||0) + extra;
            }
          });
          const totalBudgeted = budgetCats.reduce((s,c)=>s+c.budget,0);
          const totalSpentCats = Object.values(spentByCat).reduce((s,v)=>s+v,0);
          // Ingresos solo del mes actual
          const realIncome = homeBudget
            .filter(i => i.type === "Ingreso" && (i.dueDate ? i.dueDate.slice(0,7) : new Date(i.createdAt||Date.now()).toISOString().slice(0,7)) === thisMonthKey)
            .reduce((s,i)=>s+i.amount, 0);
          // Gastos sin categoría para completar disponible.
          // "Deuda" sin catKey es una deuda registrada sin vincular (aún no es un pago
          // real), así que no debe restar del disponible — solo los abonos reales cuentan.
          const untaggedSpent = homeBudget
            .filter(i => !i.catKey && !["Ingreso","Ahorro","Deuda"].includes(i.type)
              && (i.dueDate ? i.dueDate.slice(0,7) : new Date(i.createdAt||Date.now()).toISOString().slice(0,7)) === thisMonthKey)
            .reduce((s,i)=>s+i.amount, 0);
          const disponible = realIncome - totalSpentCats - untaggedSpent;
          const monthIncomes = homeBudget.filter(i => i.type === "Ingreso" && monthOf(i) === thisMonthKey);
          const monthAnts = homeBudget.filter(i => i.type === "Gasto hormiga" && monthOf(i) === thisMonthKey);
          const lastMonthKey = prevMonthKey(thisMonthKey);
          const prevMonthAntTotal = homeBudget.filter(i => i.type === "Gasto hormiga" && monthOf(i) === lastMonthKey).reduce((s,i)=>s+i.amount,0);
          const healthPct = totalBudgeted>0?Math.min(100,Math.round((totalSpentCats/totalBudgeted)*100)):0;
          const healthColor = healthPct>=100?"#DC2626":healthPct>=80?"#D97706":"#1D9E75";
          // Una fila por cada vez que toca el pago en el mes (quincenal = 2, semanal = 4-5).
          const payRows = homePayments.flatMap(p=>{
            const occ=paymentOccurrences(p,thisMonthKey);
            const freq=payFreq(p);
            return occ.map(o=>({...p,occIdx:o.idx,dayOfMonth:o.day,isPaid:isOccurrencePaid(p,thisMonthKey,o.idx),daysLeft:isPastMonth?-1:o.day-_currentDay,
              occLabel:freq==="quincenal"?`${o.idx+1}ª quincena`:freq==="semanal"?`semana ${o.idx+1}`:"",rowKey:`${p.id}-${o.idx}`}));
          }).sort((a,b)=>a.isPaid!==b.isPaid?(a.isPaid?1:-1):a.daysLeft-b.daysLeft);
          // Para el plan del próximo mes: esenciales primero; lo demás (otros fijos y cuotas de deudas) después.
          const nextMonthKey = (()=>{const [y,m]=thisMonthKey.split("-").map(Number);return m===12?`${y+1}-01`:`${y}-${String(m+1).padStart(2,"0")}`;})();
          // Plan de cualquier mes que viene (ahead = 1 es el próximo). Las deudas van bajando:
          // si al ritmo de su cuota ya estaría pagada ese mes, no aparece.
          const planFor = (mk, ahead=1) => {
            const essentials = [];
            const others = [];
            homePayments.forEach(p=>{
              const amount=paymentMonthTotals(p,mk).total;
              if(amount<=0) return;
              const rank=essentialRank(p);
              if(rank>=0) essentials.push({id:p.id,name:p.name,amount,rank});
              else others.push({id:p.id,name:p.name,amount,kind:"fijo",priority:!!p.priority});
            });
            homeDebts.forEach(d=>{
              const monthly=Number(d.monthlyPayment)||0;
              const remaining=Math.max(0,(Number(d.total)||0)-(Number(d.paid)||0)-monthly*Math.max(0,ahead-1));
              if(remaining>0&&monthly>0) others.push({id:d.id,name:d.name,amount:Math.min(monthly,remaining),kind:"deuda",remaining,priority:!!d.priority});
            });
            return { essentials, others };
          };
          const { essentials: planEssentials, others: planOthers } = planFor(nextMonthKey, 1);
          const payTotals = homePayments.reduce((acc,p)=>{const t=paymentMonthTotals(p,thisMonthKey);return {total:acc.total+t.total,paid:acc.paid+t.paid};},{total:0,paid:0});
          const notStartedPays = homePayments.filter(p=>!paymentStarted(p,thisMonthKey));
          const nextMonthName = new Date(Number(nextMonthKey.slice(0,4)),Number(nextMonthKey.slice(5,7))-1,1).toLocaleDateString("es-CO",{month:"long"});
          const startAllNextMonth = () => {
            if(!window.confirm(`¿Estos pagos fijos empiezan en ${nextMonthName}? Dejarán de contar en este mes y aparecerán desde ${nextMonthName}.`)) return;
            setHomePayments(prev=>prev.map(p=>paymentMonthTotals(p,thisMonthKey).paidCount>0||!paymentStarted(p,thisMonthKey)?p:{...p,startMonth:nextMonthKey}));
          };
          const overdueRows=payRows.filter(p=>!p.isPaid&&p.daysLeft<0);
          const todayRows=payRows.filter(p=>!p.isPaid&&p.daysLeft===0);
          const weekRows=payRows.filter(p=>!p.isPaid&&p.daysLeft>0&&p.daysLeft<=7);
          const laterRows=payRows.filter(p=>!p.isPaid&&p.daysLeft>7);
          const paidRows=payRows.filter(p=>p.isPaid);
          const submitQuickExp = () => {
            const amount=Number(quickExpForm.amount);
            if(!quickExpForm.description.trim()||!amount) return;
            setHomeBudget(prev=>[...prev,{id:Date.now(),type:"Gasto variable",catKey:quickExpForm.catKey,description:quickExpForm.description.trim(),amount,dueDate:toInputDate(),createdAt:Date.now()}]);
            setQuickExpModal(false);
            setQuickExpForm(f=>({...f,description:"",amount:""}));
          };
          const PayRow=({p,urgency})=>(
            <div className={`pf-pay-row${urgency==="urgent"?" pf-pay-row--urgent":urgency==="paid"?" pf-pay-row--paid":""}`}>
              <div className="pf-pay-info">
                <button type="button" className="pf-pay-name pf-pay-edit" style={urgency==="paid"?{opacity:0.55}:{}}
                  onClick={()=>openEditPayment(homePayments.find(x=>x.id===p.id))} aria-label={`Editar ${p.name}`}>
                  {p.name}{p.occLabel&&<span className="pf-pay-occ"> · {p.occLabel}</span>}
                </button>
                <span className="pf-pay-status" style={{color:urgency==="urgent"?"#DC2626":urgency==="soon"?"#D97706":urgency==="paid"?"var(--green)":"var(--muted)"}}>
                  {p.isPaid?(homeBudget.some(r=>r.linkedPaymentId===p.id&&(r.linkedOcc??0)===p.occIdx&&r.source==="correo"&&monthOf(r)===thisMonthKey)?"Pagado ✓ · 📧 del correo":"Pagado ✓"):p.daysLeft<0?`Vencido · día ${p.dayOfMonth}`:p.daysLeft===0?"¡Hoy!":p.daysLeft<=7?`En ${p.daysLeft} día${p.daysLeft>1?"s":""}`:`Día ${p.dayOfMonth}`}
                </span>
              </div>
              {!p.isPaid&&(()=>{
                // ¿Ya lo pagó y llegó como gasto (p. ej. del correo)? Mismo monto este mes y sin conectar.
                const amt=Number(p.amount)||0;
                const orig=homePayments.find(x=>x.id===p.id);
                const notThese=orig?.notMatch||[]; // movimientos que ella dijo "no es este"
                const match=homeBudget.find(r=>monthOf(r)===thisMonthKey&&r.type!=="Ingreso"&&r.type!=="Ahorro"&&!r.linkedPaymentId&&!r.linkedDebtId
                  &&!notThese.includes(r.id)&&Math.abs((Number(r.amount)||0)-amt)<=Math.max(1,amt*0.01));
                if(!match) return null;
                return (
                  <div className="pf-pay-match">
                    <span>¿Ya lo pagaste? Encontré <strong>{match.description}</strong> ({match.dueDate?`${match.dueDate.slice(8,10)}/${match.dueDate.slice(5,7)}`:""})</span>
                    <span className="pf-pay-match-actions">
                      <button type="button" className="hf-btn hf-btn--green" onClick={()=>linkHomeRow(match,{paymentId:p.id})}>Sí, es este</button>
                      <button type="button" className="hf-btn hf-btn--outline" onClick={()=>setHomePayments(prev=>prev.map(x=>x.id===p.id?{...x,notMatch:[...(x.notMatch||[]),match.id].slice(-30)}:x))}>No es este</button>
                    </span>
                  </div>
                );
              })()}
              <div className="pf-pay-right">
                <span className="pf-pay-amt" style={urgency==="paid"?{opacity:0.55}:{}}>{money.format(p.amount)}</span>
                <button type="button" className={`pf-pay-check${p.isPaid?" pf-pay-check--paid":""}`}
                  onClick={()=>togglePaidPayment(homePayments.find(x=>x.id===p.id), thisMonthKey, p.occIdx)}>
                  {p.isPaid?"✓":"Pagar"}
                </button>
                <button type="button" className="fin-del-btn" onClick={()=>{if(window.confirm(`¿Eliminar el pago fijo "${p.name}"?`)) setHomePayments(prev=>prev.filter(x=>x.id!==p.id));}} aria-label={`Eliminar ${p.name}`}>×</button>
              </div>
            </div>
          );
          return (
          <div key="tab-3" className="tab-content-anim hf-tab-fin" style={{display:"flex",flexDirection:"column",gap:"14px"}}>

            {/* Correo conectado: solo aparece cuando su backend (SES + Lambda) está
                desplegado — ver lambda/MOVEMENTS-SYNC-DEPLOY.md. */}
            <PendingMovementsPanel sync={emailSync} money={money} currency={currency} budgetCats={budgetCats}
              onConfirmToHome={confirmPendingToHome} onConfirmToBusiness={confirmPendingToBusiness}
              debts={homeDebts.filter(d => (Number(d.paid) || 0) < (Number(d.total) || 0))} payments={homePayments}/>

            {/* ── RESUMEN ── */}
            <section className="card hf-card" aria-labelledby="hf-month-title">
              <header className="hf-card-head">
                <div>
                  <h3 id="hf-month-title" className="hf-card-title">Mi mes · {viewMonthName}</h3>
                  <p className="hf-card-sub">{isPastMonth?"Mes archivado · así cerró":"Finanzas personales del hogar"}</p>
                </div>
                <div className="hf-month-nav" role="group" aria-label="Ver otros meses">
                  <button type="button" className="hf-icon-btn" disabled={!prevHistMonth} onClick={()=>setHomeViewMonth(prevHistMonth)}
                    aria-label="Mes anterior" title={prevHistMonth?"Ver el mes anterior":"No hay meses anteriores con movimientos"}>‹</button>
                  <button type="button" className="hf-icon-btn" disabled={!isPastMonth} onClick={()=>setHomeViewMonth(nextHistMonth===_currentMonthKey?null:nextHistMonth)}
                    aria-label="Mes siguiente">›</button>
                </div>
              </header>
              {isPastMonth&&(
                <div className="hf-archive-banner" role="status">
                  <span>📁 Estás viendo <strong>{viewMonthName}</strong>, un mes archivado.</span>
                  <button type="button" className="hf-btn hf-btn--outline" onClick={()=>setHomeViewMonth(null)}>Volver a {MONTHS_ES[_today.getMonth()]}</button>
                </div>
              )}
              <div className="pf-kpi-row">
                <div className="pf-kpi">
                  <span className="pf-kpi-label hf-text-good">↑ Ingresos</span>
                  <span className="pf-kpi-val hf-text-good">{money.format(realIncome)}</span>
                  {(()=>{
                    const exp=homeExpectedIncomes.filter(e=>!e.month||e.month===thisMonthKey).reduce((a,e)=>a+(Number(e.amount)||0),0);
                    return exp>0
                      ? <span className="pf-kpi-sub">de {money.format(exp)} esperados</span>
                      : homeIncomeGoal>0&&<span className="pf-kpi-sub">meta {money.format(homeIncomeGoal)}</span>;
                  })()}
                </div>
                <div className="pf-kpi">
                  <span className="pf-kpi-label pf-kpi-label--spent">↓ Gastado</span>
                  <span className="pf-kpi-val pf-kpi-val--spent">{money.format(totalSpentCats + untaggedSpent)}</span>
                  {totalBudgeted>0&&<span className="pf-kpi-sub">de {money.format(totalBudgeted)}</span>}
                </div>
                <div className="pf-kpi">
                  <span className={`pf-kpi-label${disponible<0?" hf-text-bad":""}`}>Disponible</span>
                  <span className={`pf-kpi-val${disponible<0?" hf-text-bad":""}`}>{disponible<0&&"−"}{money.format(Math.abs(disponible))}</span>
                </div>
              </div>
              {totalBudgeted>0&&(
                <div className="hf-month-health">
                  <div className="hf-month-health-head">
                    <span>Presupuesto del mes usado</span>
                    <span style={{color:healthColor}}>{healthPct}%</span>
                  </div>
                  <div className="hf-bar"><div className="hf-bar-fill" style={{width:`${healthPct}%`,background:healthColor}}/></div>
                </div>
              )}
              {!isPastMonth&&<MonthOutlookStrip expected={homeExpectedIncomes} monthKey={thisMonthKey} money={money}
                fixedTotal={payTotals.total} fixedPending={Math.max(0,payTotals.total-payTotals.paid)} fixedLaterCount={notStartedPays.length}
                spent={totalSpentCats + untaggedSpent} realIncome={realIncome}
                onChangeExpected={(list)=>setHomeExpectedIncomes(list.filter(e=>!e.month||e.month>=prevMonthKey(prevMonthKey(_currentMonthKey))).slice(-200))}
                planEssentials={planEssentials} planOthers={planOthers} planFor={planFor}
                onTogglePriority={(o)=>o.kind==="deuda"
                  ? setHomeDebts(prev=>prev.map(d=>d.id===o.id?{...d,priority:!d.priority}:d))
                  : setHomePayments(prev=>prev.map(p=>p.id===o.id?{...p,priority:!p.priority}:p))}/>}
              {!isPastMonth&&<div className="hf-summary-actions">
                <button type="button" className="hf-btn hf-btn--voice" onClick={()=>setVoiceMoneyOpen(true)}>🎙️ Dictar a Abi</button>
                <button type="button" className="hf-btn hf-btn--green" onClick={()=>{setHomeBudgetForm(c=>({...c,type:"Ingreso",linkedDebtId:""}));setShowBudgetModal(true);}}>+ Ingreso</button>
                <button type="button" className="hf-btn hf-btn--accent" onClick={()=>setQuickExpModal(true)}>+ Gasto</button>
              </div>}
              {!isPastMonth&&homeIncomeGoal===0&&!editingHomeGoal&&(
                <button type="button" onClick={()=>{setHomeGoalInput("");setEditingHomeGoal(true);}}
                  style={{marginTop:"12px",background:"none",border:"1px dashed var(--line)",borderRadius:"8px",padding:"7px 12px",fontSize:"12px",color:"var(--muted)",cursor:"pointer",width:"100%"}}>
                  + Definir meta de ingresos del mes
                </button>
              )}
              {editingHomeGoal&&(
                <div style={{marginTop:"12px",padding:"12px 14px",background:"rgba(29,158,117,0.05)",borderRadius:"10px",border:"1px solid rgba(29,158,117,0.2)"}}>
                  <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"7px"}}>Meta de ingresos mensual</label>
                  <div style={{display:"flex",gap:"8px"}}>
                    <MoneyAmountInput placeholder="$ 0" value={homeGoalInput} onChange={v=>setHomeGoalInput(v)} style={{flex:1}}/>
                    <button type="button" onClick={()=>{setHomeIncomeGoal(Number(homeGoalInput)||0);setEditingHomeGoal(false);}}
                      style={{padding:"10px 16px",background:"#1D9E75",color:"#fff",border:"none",borderRadius:"8px",cursor:"pointer",fontWeight:700,fontSize:"13px"}}>OK</button>
                    <button type="button" onClick={()=>setEditingHomeGoal(false)}
                      style={{padding:"10px 12px",background:"var(--line)",color:"var(--ink)",border:"none",borderRadius:"8px",cursor:"pointer",fontSize:"13px"}}>✕</button>
                  </div>
                </div>
              )}
            </section>

            {/* ── CATEGORÍAS ── */}
            <div className="card" style={{padding:"18px 20px"}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"14px"}}>
                <div>
                  <h3 style={{margin:"0 0 2px",fontSize:"15px",fontWeight:800}}>Mis categorías</h3>
                  <p style={{margin:0,fontSize:"12px",color:"var(--muted)"}}>Toca una para fijar cuánto quieres gastar al mes</p>
                </div>
                {budgetCats.filter(c=>c.custom).length<MAX_CUSTOM_CATS&&(
                  <button type="button" className="hf-btn hf-btn--outline" onClick={()=>setNewCat(n=>n?null:{emoji:"🏷️",label:""})} aria-expanded={!!newCat}>+ Categoría</button>
                )}
              </div>
              {newCat&&(()=>{
                const label=newCat.label.trim();
                const exists=budgetCats.some(c=>c.label.toLowerCase()===label.toLowerCase());
                const save=(e)=>{
                  e.preventDefault();
                  if(!label||exists) return;
                  const used=budgetCats.filter(c=>c.custom).length;
                  setBudgetCats(prev=>[...prev,{key:`c_${Date.now().toString(36)}`,emoji:(newCat.emoji||"🏷️").trim().slice(0,4)||"🏷️",label:label.slice(0,30),color:CUSTOM_CAT_COLORS[used%CUSTOM_CAT_COLORS.length],budget:0,custom:true}]);
                  setNewCat(null);
                };
                return (
                  <form className="hf-newcat" onSubmit={save}>
                    <label className="hf-newcat-emoji">
                      <input value={newCat.emoji} maxLength={4} onChange={e=>setNewCat(n=>({...n,emoji:e.target.value}))} aria-label="Emoji de la categoría"/>
                    </label>
                    <input className="hf-newcat-name" value={newCat.label} maxLength={30} autoFocus placeholder="Ej: Mascotas, Arriendo, Colegio…"
                      onChange={e=>setNewCat(n=>({...n,label:e.target.value}))} aria-label="Nombre de la categoría"/>
                    <button type="submit" className="hf-btn hf-btn--accent" disabled={!label||exists}>Agregar</button>
                    <button type="button" className="hf-link" onClick={()=>setNewCat(null)}>Cancelar</button>
                    {exists&&<p className="hf-newcat-err">Ya tienes una categoría con ese nombre.</p>}
                  </form>
                );
              })()}
              <div className="pf-cat-grid">
                {budgetCats.map(cat=>{
                  const spent=spentByCat[cat.key]||0;
                  const pct=cat.budget>0?Math.min(100,Math.round((spent/cat.budget)*100)):0;
                  const barColor=pct>=100?"#DC2626":pct>=80?"#D97706":cat.color;
                  const isOver=cat.budget>0&&spent>cat.budget;
                  const isActive=editBudgetCat===cat.key;
                  return (
                    <div key={cat.key} className={`pf-cat-card${isActive?" pf-cat-card--active":""}`}
                      style={isActive?{borderColor:cat.color}:{}}
                      onClick={()=>{if(isActive){setEditBudgetCat(null);}else{setEditBudgetCat(cat.key);setEditBudgetAmt(cat.budget?String(cat.budget):"");}}}>
                      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"7px"}}>
                        <div style={{display:"flex",alignItems:"center",gap:"6px"}}>
                          <span style={{fontSize:"15px"}}>{cat.emoji}</span>
                          <span style={{fontSize:"12px",fontWeight:700,color:"var(--ink)"}}>{cat.label}</span>
                        </div>
                        {isOver&&<span className="pf-over-badge">!</span>}
                      </div>
                      <div style={{height:"4px",background:"rgba(0,0,0,0.07)",borderRadius:"2px",overflow:"hidden",marginBottom:"6px"}}>
                        <div style={{height:"100%",width:`${pct}%`,background:barColor,borderRadius:"2px",transition:"width 0.5s"}}/>
                      </div>
                      <div style={{display:"flex",justifyContent:"space-between",fontSize:"11px"}}>
                        <span style={{color:barColor,fontWeight:700}}>{money.format(spent)}</span>
                        <span style={{color:"var(--muted)"}}>{cat.budget>0?`/${money.format(cat.budget)}`:"Sin límite"}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
              {editBudgetCat&&(()=>{
                const cat=budgetCats.find(c=>c.key===editBudgetCat);
                if(!cat) return null;
                return (
                  <div style={{marginTop:"14px",padding:"14px",background:`${cat.color}0e`,borderRadius:"10px",border:`1px solid ${cat.color}33`}}>
                    <p style={{margin:"0 0 10px",fontSize:"13px",fontWeight:700,color:"var(--ink)"}}>{cat.emoji} Presupuesto mensual para {cat.label}</p>
                    <div style={{display:"flex",gap:"8px"}}>
                      <MoneyAmountInput placeholder="$ 0" value={editBudgetAmt} onChange={v=>setEditBudgetAmt(v)} style={{flex:1}} autoFocus/>
                      <button type="button" onClick={()=>{setBudgetCats(prev=>prev.map(c=>c.key===editBudgetCat?{...c,budget:Number(editBudgetAmt)||0}:c));setEditBudgetCat(null);}}
                        style={{padding:"10px 16px",background:cat.color,color:"#fff",border:"none",borderRadius:"8px",cursor:"pointer",fontWeight:700,fontSize:"13px"}}>Guardar</button>
                      <button type="button" onClick={()=>setEditBudgetCat(null)}
                        style={{padding:"10px 12px",background:"var(--line)",border:"none",borderRadius:"8px",cursor:"pointer",fontSize:"13px"}}>✕</button>
                    </div>
                    {cat.custom&&(
                      <button type="button" className="hf-link hf-newcat-del" onClick={()=>{
                        if(!window.confirm(`¿Eliminar la categoría "${cat.label}"? Sus movimientos pasan a Hogar.`)) return;
                        setHomeBudget(prev=>prev.map(r=>r.catKey===cat.key?{...r,catKey:"hogar"}:r));
                        setHomePayments(prev=>prev.map(p=>p.catKey===cat.key?{...p,catKey:"hogar"}:p));
                        setBudgetCats(prev=>prev.filter(c=>c.key!==cat.key));
                        setEditBudgetCat(null);
                      }}>Eliminar esta categoría</button>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* ── MOVIMIENTOS DEL MES: corregir categoría, ver el correo de origen ── */}
            <MonthMovementsCard rows={homeBudget.filter(i => monthOf(i) === thisMonthKey)} budgetCats={budgetCats} money={money}
              onUpdate={(id, patch) => setHomeBudget(prev => prev.map(x => x.id === id ? { ...x, ...patch } : x))}
              onDelete={deleteHomeBudgetItem}
              debts={homeDebts.filter(d => (Number(d.paid) || 0) < (Number(d.total) || 0) || homeBudget.some(r => r.linkedDebtId === d.id && monthOf(r) === thisMonthKey))}
              payments={homePayments} onLink={linkHomeRow}/>

            {/* ── PRESUPUESTO QUE SE LLENA CON LOS INGRESOS ── */}
            <BudgetFundingCard budgetCats={budgetCats} incomes={monthIncomes} money={money}
              onAddIncome={()=>{setHomeBudgetForm(c=>({...c,type:"Ingreso",linkedDebtId:""}));setShowBudgetModal(true);}}
              onDictate={()=>setVoiceMoneyOpen(true)}
              onDeleteIncome={deleteHomeBudgetItem}/>

            {/* ── PAGOS FIJOS ── */}
            <section className="card hf-card" aria-labelledby="hf-pay-title">
              <header className="hf-card-head">
                <div>
                  <h3 id="hf-pay-title" className="hf-card-title">Pagos fijos del mes</h3>
                  <p className="hf-card-sub">{homePayments.length>0?`${paidRows.length} de ${payRows.length} pagados · toca un nombre para editarlo`:"Arriendo, servicios, colegio…"}</p>
                </div>
                <button type="button" className="hf-btn hf-btn--outline" onClick={()=>{setPaymentForm({name:"",amount:"",dayOfMonth:"",catKey:"hogar",frequency:"mensual",day2:""});setPaymentModal({type:"home"});}}>+ Pago fijo</button>
              </header>
              {!isPastMonth&&thisMonthKey===_currentMonthKey&&payRows.length>0&&paidRows.length===0&&(
                <p className="pf-pay-start">¿Empiezas a pagarlos en {nextMonthName}? <button type="button" className="hf-link" onClick={startAllNextMonth}>Que empiecen en {nextMonthName}</button></p>
              )}
              {homePayments.length>0&&payRows.length>0&&(
                <div className="pf-pay-totals">
                  <div><span>Total del mes</span><strong>{money.format(payTotals.total)}</strong></div>
                  <div><span>Pagado</span><strong className="hf-text-good">{money.format(payTotals.paid)}</strong></div>
                  <div><span>Falta</span><strong className={payTotals.total-payTotals.paid>0?"hf-text-bad":""}>{money.format(Math.max(0,payTotals.total-payTotals.paid))}</strong></div>
                </div>
              )}
              {homePayments.length===0?(
                <p className="hf-empty">Agrega tus pagos de cada mes y te aviso cuáles vencen pronto.</p>
              ):(
                <>
                  {overdueRows.length>0&&(<div className="pf-pay-group"><p className="pf-pay-group-lbl pf-pay-group-lbl--urgent">Vencido</p>{overdueRows.map(p=><PayRow key={p.rowKey} p={p} urgency="urgent"/>)}</div>)}
                  {todayRows.length>0&&(<div className="pf-pay-group"><p className="pf-pay-group-lbl pf-pay-group-lbl--today">Hoy</p>{todayRows.map(p=><PayRow key={p.rowKey} p={p} urgency="urgent"/>)}</div>)}
                  {weekRows.length>0&&(<div className="pf-pay-group"><p className="pf-pay-group-lbl">Esta semana</p>{weekRows.map(p=><PayRow key={p.rowKey} p={p} urgency="soon"/>)}</div>)}
                  {laterRows.length>0&&(<div className="pf-pay-group"><p className="pf-pay-group-lbl">Próximamente</p>{laterRows.map(p=><PayRow key={p.rowKey} p={p} urgency="later"/>)}</div>)}
                  {paidRows.length>0&&(<div className="pf-pay-group"><p className="pf-pay-group-lbl pf-pay-group-lbl--paid">Pagado este mes ✓</p>{paidRows.map(p=><PayRow key={p.rowKey} p={p} urgency="paid"/>)}</div>)}
                  {notStartedPays.length>0&&(
                    <div className="pf-pay-group">
                      <p className="pf-pay-group-lbl">Empiezan más adelante · no cuentan este mes</p>
                      {notStartedPays.map(p=>(
                        <div key={p.id} className="pf-pay-later">
                          <button type="button" className="pf-pay-edit" onClick={()=>openEditPayment(p)} aria-label={`Editar ${p.name}`}>{p.name}</button>
                          <span>{money.format(paymentMonthTotals({...p,startMonth:null},p.startMonth).total)} · desde {new Date(Number(p.startMonth.slice(0,4)),Number(p.startMonth.slice(5,7))-1,1).toLocaleDateString("es-CO",{month:"long",year:"numeric"})}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </section>

            {/* ── GASTOS HORMIGA ── */}
            <AntExpensesCard items={monthAnts} prevMonthTotal={prevMonthAntTotal} money={money} budgetCats={budgetCats}
              onUpdate={(id, patch) => setHomeBudget(prev => prev.map(x => x.id === id ? { ...x, ...patch } : x))}
              onAdd={()=>{setHomeBudgetForm(c=>({...c,type:"Gasto hormiga",linkedDebtId:"",antKind:"cafe",catKey:"personal"}));setShowBudgetModal(true);}}
              onDictate={()=>setVoiceMoneyOpen(true)}
              onDelete={deleteHomeBudgetItem}/>

            {/* ── DEUDAS ── */}
            <DebtsCard debts={homeDebts} abonos={homeBudget.filter(i=>i.linkedDebtId)} money={money}
              onAdd={()=>{setDebtForm({name:"",total:"",paid:"",monthlyPayment:"",rate:"",payDay:""});setDebtModal({type:"home"});}}
              onEdit={(d)=>{setDebtForm({name:d.name,total:String(d.total),paid:String(d.paid),monthlyPayment:d.monthlyPayment?String(d.monthlyPayment):"",rate:d.rate?String(d.rate):"",payDay:d.payDay?String(d.payDay):""});setDebtModal({type:"home",item:d});}}
              onDelete={(d)=>setHomeDebts(prev=>prev.filter(x=>x.id!==d.id))}
              onAbono={(d)=>setAbonoModal({type:"home",debtId:d.id,abonoAmt:""})}
              onTogglePriority={(d)=>setHomeDebts(prev=>prev.map(x=>x.id===d.id?{...x,priority:!x.priority}:x))}/>

            {/* Micrófono siempre a mano en Mis Finanzas: efectivo, otro banco, deudas, abonos */}
            <button type="button" className="hf-fab" onClick={()=>setVoiceMoneyOpen(true)} aria-label="Dictar un movimiento a Abi">
              <span className="hf-fab-ico" aria-hidden="true">🎙️</span><span className="hf-fab-label">Dictar</span>
            </button>

            {/* ── MODAL: Registrar gasto rápido ── */}
            {quickExpModal&&(
              <div className="hogar-sched-backdrop" onClick={()=>setQuickExpModal(false)}>
                <div className="hogar-sched-modal" onClick={e=>e.stopPropagation()}>
                  <div className="hogar-sched-modal-head">
                    <p className="hogar-sched-modal-title">Registrar gasto</p>
                    <button type="button" className="hogar-sched-modal-close" onClick={()=>setQuickExpModal(false)} aria-label="Cerrar">×</button>
                  </div>
                  <div className="hogar-sched-modal-body">
                    <p className="app-form-label">Categoría</p>
                    <div className="hogar-sched-cat-grid">
                      {budgetCats.map(cat=>(
                        <button key={cat.key} type="button"
                          className={`hogar-sched-cat-btn${quickExpForm.catKey===cat.key?" hogar-sched-cat-btn--on":""}`}
                          style={quickExpForm.catKey===cat.key?{borderColor:cat.color,background:`${cat.color}14`,color:cat.color}:{}}
                          onClick={()=>setQuickExpForm(f=>({...f,catKey:cat.key}))}>
                          <span>{cat.emoji}</span><span>{cat.label}</span>
                        </button>
                      ))}
                    </div>
                    <p className="app-form-label" style={{marginTop:"14px"}}>Descripción</p>
                    <input className="app-form-input" autoFocus
                      placeholder="Ej: Supermercado, Colegio, Ropa hijos..."
                      value={quickExpForm.description}
                      onChange={e=>setQuickExpForm(f=>({...f,description:e.target.value}))}
                      onKeyDown={e=>e.key==="Enter"&&submitQuickExp()}/>
                    <p className="app-form-label" style={{marginTop:"10px"}}>Monto</p>
                    <MoneyAmountInput placeholder="$ 0" value={quickExpForm.amount} onChange={v=>setQuickExpForm(f=>({...f,amount:v}))}/>
                    <button type="button" className="hogar-sched-save-btn" style={{marginTop:"18px"}}
                      disabled={!quickExpForm.description.trim()||!quickExpForm.amount}
                      onClick={submitQuickExp}>Registrar gasto</button>
                  </div>
                </div>
              </div>
            )}
          </div>
          );
        })()}

        {/* ── Modal: Registrar movimiento ── */}
        {showBudgetModal&&(
          <div className="modal-overlay-anim" style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",zIndex:8000,overflowY:"auto",WebkitOverflowScrolling:"touch"}}
            onClick={e=>e.target===e.currentTarget&&(setShowBudgetModal(false),setHomeBudgetError(""))}>
            <div style={{display:"flex",minHeight:"100%",alignItems:"center",justifyContent:"center",padding:"20px 16px"}} onClick={e=>e.target===e.currentTarget&&(setShowBudgetModal(false),setHomeBudgetError(""))}>
            <div className="modal-card-anim" style={{background:"#fff",borderRadius:"20px",width:"min(520px,100%)",boxShadow:"0 20px 60px rgba(0,0,0,0.25)"}}>
              <div style={{background:"linear-gradient(135deg,#EFA576,#BF573C)",padding:"20px 22px 18px",color:"#fff",borderRadius:"20px 20px 0 0",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                <div>
                  <p style={{margin:"0 0 2px",fontSize:"11px",fontWeight:700,opacity:0.8,letterSpacing:"0.8px",textTransform:"uppercase"}}>Mis Finanzas</p>
                  <p style={{margin:0,fontSize:"18px",fontWeight:800}}>Registrar movimiento</p>
                </div>
                <button type="button" onClick={()=>{setShowBudgetModal(false);setHomeBudgetError("");}}
                  style={{border:"none",background:"rgba(255,255,255,0.2)",borderRadius:"10px",width:"32px",height:"32px",cursor:"pointer",color:"#fff",fontSize:"16px",display:"flex",alignItems:"center",justifyContent:"center"}}>✕</button>
              </div>
              <form onSubmit={addHomeBudgetItem} style={{padding:"22px",display:"flex",flexDirection:"column",gap:"12px"}}>
                <div>
                  <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"7px"}}>Tipo</label>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:"7px"}}>
                    {[["Ingreso","💰"],["Gasto fijo","🏠"],["Gasto variable","🛍️"],["Gasto hormiga","☕"],["Deuda","📋"],["Ahorro","🐷"]].map(([t,ico])=>(
                      <button key={t} type="button" onClick={()=>setHomeBudgetForm(c=>({...c,type:t}))}
                        style={{padding:"9px 6px",borderRadius:"10px",border:`2px solid ${homeBudgetForm.type===t?"#EFA576":"var(--line)"}`,background:homeBudgetForm.type===t?"rgba(239,165,118,0.08)":"#fff",cursor:"pointer",fontFamily:"inherit",fontSize:"12px",fontWeight:homeBudgetForm.type===t?700:400,display:"flex",flexDirection:"column",alignItems:"center",gap:"3px",transition:"all 0.15s"}}>
                        <span style={{fontSize:"16px"}}>{ico}</span>{t}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"7px"}}>Descripción</label>
                  <input placeholder="Ej: Pago del arriendo, Mercado semanal..." value={homeBudgetForm.description}
                    onChange={e=>{setHomeBudgetForm(c=>({...c,description:e.target.value}));if(homeBudgetError)setHomeBudgetError("");}}
                    style={{width:"100%",padding:"11px 14px",border:"1px solid var(--line)",borderRadius:"10px",font:"inherit",fontSize:"14px",background:"#faf7f5",outline:"none",boxSizing:"border-box"}}/>
                </div>
                {!["Ingreso","Ahorro"].includes(homeBudgetForm.type)&&(
                  <div>
                    <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"7px"}}>Categoría presupuesto</label>
                    <select value={homeBudgetForm.catKey} onChange={e=>setHomeBudgetForm(c=>({...c,catKey:e.target.value}))}
                      style={{width:"100%",padding:"11px 14px",border:"1px solid var(--line)",borderRadius:"10px",font:"inherit",fontSize:"14px",background:"#faf7f5",outline:"none",boxSizing:"border-box"}}>
                      {BUDGET_CATS_DEFAULT.map(c=><option key={c.key} value={c.key}>{c.emoji} {c.label}</option>)}
                    </select>
                  </div>
                )}
                {homeBudgetForm.type==="Gasto hormiga"&&(
                  <div>
                    <span className="hf-label">¿En qué se fue?</span>
                    <div className="hf-kind-pick" role="group" aria-label="Tipo de gasto hormiga">
                      {ANT_KINDS.map(k=>(
                        <button key={k.key} type="button" aria-pressed={homeBudgetForm.antKind===k.key}
                          className={homeBudgetForm.antKind===k.key?"hf-kind-on":""}
                          onClick={()=>setHomeBudgetForm(c=>({...c,antKind:k.key}))}>{k.emoji} {k.label}</button>
                      ))}
                    </div>
                  </div>
                )}
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"10px"}}>
                  <div>
                    <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"7px"}}>Monto</label>
                    <MoneyAmountInput placeholder="$ 0" value={homeBudgetForm.amount}
                      onChange={v=>{setHomeBudgetForm(c=>({...c,amount:v}));if(homeBudgetError)setHomeBudgetError("");}}/>
                  </div>
                  <div>
                    <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"7px"}}>Fecha</label>
                    <input type="date" value={homeBudgetForm.dueDate} onChange={e=>setHomeBudgetForm(c=>({...c,dueDate:e.target.value}))}
                      style={{width:"100%",padding:"11px 12px",border:"1px solid var(--line)",borderRadius:"10px",font:"inherit",fontSize:"13px",background:"#faf7f5",outline:"none",boxSizing:"border-box"}}/>
                  </div>
                </div>
                {homeBudgetForm.type==="Deuda"&&homeDebts.length>0&&(
                  <div>
                    <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"7px"}}>¿Abono a deuda existente?</label>
                    <select value={homeBudgetForm.linkedDebtId} onChange={e=>setHomeBudgetForm(c=>({...c,linkedDebtId:e.target.value}))}
                      style={{width:"100%",padding:"11px 14px",border:"1px solid var(--line)",borderRadius:"10px",font:"inherit",fontSize:"14px",background:"#faf7f5",outline:"none",boxSizing:"border-box"}}>
                      <option value="">— Sin vincular (nueva deuda) —</option>
                      {homeDebts.map(d=>{
                        const rem=Math.max(0,d.total-d.paid);
                        return <option key={d.id} value={d.id}>{d.name} {rem>0?`(falta ${money.format(rem)})`:"✓ pagada"}</option>;
                      })}
                    </select>
                    {homeBudgetForm.linkedDebtId&&<p style={{margin:"5px 0 0",fontSize:"11px",color:"var(--green)"}}>✓ El abono se sumará automáticamente al progreso de esta deuda.</p>}
                  </div>
                )}
                {homeBudgetError&&<p style={{margin:0,fontSize:"12px",color:"#EFA576",fontWeight:600}}>{homeBudgetError}</p>}
                <button type="submit" style={{padding:"14px",background:"#EFA576",color:"#fff",border:"none",borderRadius:"12px",cursor:"pointer",fontFamily:"inherit",fontSize:"15px",fontWeight:700,marginTop:"2px"}}>
                  {homeBudgetForm.type==="Deuda"&&homeBudgetForm.linkedDebtId?"Registrar abono":"Guardar movimiento"}
                </button>
              </form>
            </div>
            </div>
          </div>
        )}

        {/* ── Modal: Abi Menú ── */}
        {showMenuModal&&(
          <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.45)",zIndex:8000,display:"flex",alignItems:"center",justifyContent:"center",padding:"16px"}} onClick={e=>e.target===e.currentTarget&&(setShowMenuModal(false),setAbiMenuSuggestion(null))}>
            <div style={{background:"#fff",borderRadius:"20px",width:"min(500px,100%)",maxHeight:"88vh",overflow:"hidden",display:"flex",flexDirection:"column",boxShadow:"0 24px 80px rgba(0,0,0,0.22)"}}>
              <div style={{background:"linear-gradient(135deg,#EFA576,#BF573C)",padding:"20px 22px",color:"#fff",display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexShrink:0}}>
                <div style={{display:"flex",alignItems:"center",gap:"12px"}}>
                  <div className="abi-avatar-lg">A</div>
                  <div>
                    <p style={{margin:"0 0 2px",fontSize:"11px",fontWeight:700,opacity:0.8,letterSpacing:"0.8px",textTransform:"uppercase"}}>Asistente de menú</p>
                    <p style={{margin:0,fontSize:"18px",fontWeight:800}}>Hola, soy Abi 👋</p>
                  </div>
                </div>
                <button type="button" onClick={()=>{setShowMenuModal(false);setAbiMenuSuggestion(null);}} style={{border:"none",background:"rgba(255,255,255,0.2)",borderRadius:"8px",width:"30px",height:"30px",cursor:"pointer",color:"#fff",fontSize:"15px",display:"flex",alignItems:"center",justifyContent:"center"}} aria-label="Cerrar">✕</button>
              </div>
              <div style={{padding:"20px 22px",overflowY:"auto",flex:1}}>
                {!abiMenuSuggestion?(
                  <div style={{display:"flex",flexDirection:"column",gap:"18px"}}>
                    <p style={{margin:0,fontSize:"14px",color:"var(--ink)",lineHeight:1.5}}>Cuéntame un poco y te sugiero un menú típico de tu país, adaptado a tu familia.</p>

                    <div>
                      <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"10px"}}>¿De dónde son tus recetas?</label>
                      <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:"7px"}}>
                        {[
                          ["colombia","🇨🇴","Colombia"],
                          ["mexico","🇲🇽","México"],
                          ["argentina","🇦🇷","Argentina"],
                          ["peru","🇵🇪","Perú"],
                          ["venezuela","🇻🇪","Venezuela"],
                          ["chile","🇨🇱","Chile"],
                          ["brasil","🇧🇷","Brasil"],
                          ["espana","🇪🇸","España"],
                          ["internacional","🌎","Internacional"],
                        ].map(([key,flag,name])=>(
                          <button key={key} type="button" onClick={()=>setAbiMenuPrefs(p=>({...p,pais:key}))}
                            style={{padding:"9px 6px",borderRadius:"10px",border:`2px solid ${abiMenuPrefs.pais===key?"#EFA576":"var(--line)"}`,background:abiMenuPrefs.pais===key?"rgba(239,165,118,0.08)":"#fff",cursor:"pointer",fontFamily:"inherit",fontSize:"13px",fontWeight:abiMenuPrefs.pais===key?700:400,display:"flex",alignItems:"center",justifyContent:"center",gap:"5px",transition:"all 0.15s"}}>
                            <span style={{fontSize:"16px"}}>{flag}</span>{name}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"8px"}}>¿Cuántas personas?</label>
                      <div style={{display:"flex",gap:"8px",flexWrap:"wrap"}}>
                        {["2","3","4","5","6+"].map(n=>(
                          <button key={n} type="button" onClick={()=>setAbiMenuPrefs(p=>({...p,personas:n}))}
                            style={{padding:"8px 18px",borderRadius:"20px",border:`2px solid ${abiMenuPrefs.personas===n?"#EFA576":"var(--line)"}`,background:abiMenuPrefs.personas===n?"rgba(239,165,118,0.08)":"#fff",cursor:"pointer",fontFamily:"inherit",fontSize:"14px",fontWeight:abiMenuPrefs.personas===n?700:400}}>
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label style={{display:"block",fontSize:"11px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.5px",marginBottom:"8px"}}>Preferencia alimentaria</label>
                      <div style={{display:"flex",gap:"8px",flexWrap:"wrap"}}>
                        {[["normal","🍖 Normal"],["vegetariano","🥦 Vegetariano"],["economico","💰 Económico"]].map(([key,label])=>(
                          <button key={key} type="button" onClick={()=>setAbiMenuPrefs(p=>({...p,dieta:key}))}
                            style={{padding:"8px 16px",borderRadius:"20px",border:`2px solid ${abiMenuPrefs.dieta===key?"#EFA576":"var(--line)"}`,background:abiMenuPrefs.dieta===key?"rgba(239,165,118,0.08)":"#fff",cursor:"pointer",fontFamily:"inherit",fontSize:"14px",fontWeight:abiMenuPrefs.dieta===key?700:400}}>
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button type="button" onClick={()=>setAbiMenuSuggestion(generateAbiMenu())}
                      style={{marginTop:"2px",padding:"13px",background:"#EFA576",color:"#fff",border:"none",borderRadius:"12px",cursor:"pointer",fontFamily:"inherit",fontSize:"15px",fontWeight:700}}>
                      ✨ Generar mi menú
                    </button>
                  </div>
                ):(
                  <div style={{display:"flex",flexDirection:"column",gap:"10px"}}>
                    {(()=>{const PAIS_LABELS={colombia:"🇨🇴 Colombia",mexico:"🇲🇽 México",argentina:"🇦🇷 Argentina",peru:"🇵🇪 Perú",venezuela:"🇻🇪 Venezuela",chile:"🇨🇱 Chile",brasil:"🇧🇷 Brasil",espana:"🇪🇸 España",internacional:"🌎 Internacional"};return(<p style={{margin:"0 0 4px",fontSize:"14px",color:"var(--ink)"}}>Menú <strong>{PAIS_LABELS[abiMenuPrefs.pais]||""}</strong> — edita lo que necesites antes de guardar.</p>);})()}
                    {DAY_LABELS.map(([key,name])=>{
                      const dm=abiMenuSuggestion[key]||{}; const isToday=todayDay===key;
                      const upd=(field,val)=>setAbiMenuSuggestion(p=>({...p,[key]:{...(p[key]||{}),[field]:val}}));
                      return (
                        <div key={key} style={{padding:"10px 12px",borderRadius:"12px",border:`1px solid ${isToday?"rgba(239,165,118,0.35)":"var(--line)"}`,background:isToday?"#fdf5f7":"#faf7f5"}}>
                          <div style={{display:"flex",alignItems:"center",gap:"7px",marginBottom:"7px"}}>
                            <span style={{width:"24px",height:"24px",borderRadius:"50%",flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center",fontSize:"10px",fontWeight:800,background:isToday?"#EFA576":"#e0d9d1",color:isToday?"#fff":"var(--muted)"}}>{key}</span>
                            <span style={{fontSize:"11px",fontWeight:700,color:isToday?"#EFA576":"var(--muted)"}}>{name}{isToday?" — Hoy":""}</span>
                          </div>
                          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"4px"}}>
                            {[["desayuno","🌅","Desayuno"],["almuerzo","🍽️","Almuerzo"],["cena","🌙","Cena"],["snack","🍎","Snack"]].map(([field,ico,label])=>(
                              <div key={field}>
                                <p style={{margin:"0 0 2px",fontSize:"10px",fontWeight:700,color:"var(--muted)",textTransform:"uppercase",letterSpacing:"0.3px"}}>{ico} {label}</p>
                                <input value={typeof dm==="string"&&field==="almuerzo"?dm:typeof dm==="object"?dm[field]||"":""}
                                  onChange={e=>upd(field,e.target.value)} placeholder={`${name}...`}
                                  style={{width:"100%",padding:"6px 8px",font:"inherit",fontSize:"12px",borderRadius:"7px",border:"1px solid rgba(0,0,0,0.1)",background:"#fff",outline:"none",boxSizing:"border-box"}}/>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"8px",marginTop:"6px"}}>
                      <button type="button" onClick={()=>setAbiMenuSuggestion(generateAbiMenu())}
                        style={{padding:"11px",background:"#fff",color:"var(--ink)",border:"1px solid var(--line)",borderRadius:"10px",cursor:"pointer",fontFamily:"inherit",fontSize:"13px",fontWeight:600}}>
                        🔄 Otra sugerencia
                      </button>
                      <button type="button" onClick={()=>{
                        setWeekMenu(abiMenuSuggestion);
                        // Arma la lista de mercado de una vez, sin esperar al
                        // clic manual de "Importar del menú" — pedido explícito:
                        // que la lista salga apenas se aprueba la sugerencia.
                        addGroceryItems(computeSuggestedGrocery(abiMenuSuggestion));
                        setAbiMenuSuggestion(null);setShowMenuModal(false);
                      }}
                        style={{padding:"11px",background:"#EFA576",color:"#fff",border:"none",borderRadius:"10px",cursor:"pointer",fontFamily:"inherit",fontSize:"13px",fontWeight:700}}>
                        ✓ Usar este menú y armar lista de mercado
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── Modal: Nueva/Editar Tarea ── */}
        {showTaskModal&&(
          <div className="app-modal-backdrop" onClick={e=>e.target===e.currentTarget&&(setShowTaskModal(false),setHomeTaskError(""),setEditingHomeTaskId(null),setHomeForm(blankHomeForm))}>
            <div className="app-modal-card" style={{width:"min(440px,100%)"}}>
              <div className="app-modal-head">
                <div>
                  <p className="app-modal-head-eyebrow">Mi Hogar</p>
                  <p className="app-modal-head-title">{editingHomeTaskId ? "Editar tarea" : "Nueva tarea"}</p>
                </div>
                <button type="button" className="app-modal-close" onClick={()=>{setShowTaskModal(false);setHomeTaskError("");setEditingHomeTaskId(null);setHomeForm(blankHomeForm);}} aria-label="Cerrar">✕</button>
              </div>
              <form onSubmit={e=>{addHomeTask(e);if(!homeTaskError)setShowTaskModal(false);}} style={{padding:"20px 22px",display:"flex",flexDirection:"column",gap:"14px"}}>
                <div>
                  <label className="app-form-label">Tarea</label>
                  <input autoFocus placeholder="¿Qué hay que hacer?" value={homeForm.title}
                    onChange={e=>{updateHomeForm("title",e.target.value);if(homeTaskError)setHomeTaskError("");}}
                    className="app-form-input"/>
                  {homeTaskError&&<p style={{margin:"4px 0 0",fontSize:"12px",color:"#EFA576",fontWeight:600}}>{homeTaskError}</p>}
                </div>

                <div>
                  <label className="app-form-label">Categoría</label>
                  <select value={homeForm.category} onChange={e=>updateHomeForm("category",e.target.value)} className="app-form-input">
                    {HOME_CAT_CONFIG.map(c => <option key={c.key} value={c.key}>{c.emoji} {c.key}</option>)}
                  </select>
                </div>

                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"10px"}}>
                  <div>
                    <label className="app-form-label">Fecha <span style={{fontWeight:400,textTransform:"none"}}>(opcional)</span></label>
                    <input type="date" value={homeForm.dueDate} onChange={e=>updateHomeForm("dueDate",e.target.value)} className="app-form-input"/>
                  </div>
                  <div>
                    <label className="app-form-label">¿Se repite?</label>
                    <select value={homeForm.recurrence} onChange={e=>updateHomeForm("recurrence",e.target.value)} className="app-form-input">
                      <option value="none">No se repite</option>
                      <option value="weekly">Cada semana</option>
                      <option value="monthly">Cada mes</option>
                    </select>
                  </div>
                </div>
                {homeForm.recurrence!=="none"&&homeForm.dueDate&&(
                  <p className="helper-copy" style={{margin:"-8px 0 0"}}>
                    ↻ Se repite cada {WEEKDAY_NAMES[new Date(homeForm.dueDate+"T12:00:00").getDay()]}{homeForm.recurrence==="monthly"?" del mes":""}.
                  </p>
                )}

                <div>
                  <label className="app-form-label">Prioridad</label>
                  <div style={{display:"flex",gap:"6px"}}>
                    {[["Importante","⭐","#EFA576"],["Normal","🟡","#D97706"],["Sin afán","🌿","#1D9E75"]].map(([p,ico,color])=>(
                      <button key={p} type="button" onClick={()=>updateHomeForm("priority",p)}
                        style={{flex:1,padding:"9px 4px",borderRadius:"10px",border:`2px solid ${homeForm.priority===p?color:"var(--line)"}`,background:homeForm.priority===p?`${color}14`:"#fff",cursor:"pointer",fontFamily:"inherit",fontSize:"11px",fontWeight:600,display:"flex",flexDirection:"column",alignItems:"center",gap:"3px",transition:"all 0.15s"}}>
                        <span>{ico}</span><span style={{color:homeForm.priority===p?color:"var(--muted)",textAlign:"center"}}>{p}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="app-form-label">Duración estimada <span style={{fontWeight:400,textTransform:"none"}}>(opcional)</span></label>
                  <div className="dur-pills">
                    {[
                      {label:"15 min",val:15},{label:"30 min",val:30},{label:"45 min",val:45},
                      {label:"1 h",val:60},{label:"2 h",val:120},{label:"🍅 Libre",val:"libre"},
                    ].map(({label,val})=>(
                      <button key={label} type="button"
                        className={`dur-pill${homeForm.duration===val?" dur-pill--sel":""}`}
                        onClick={()=>updateHomeForm("duration", homeForm.duration===val?"":val)}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="app-form-label">Delegar a <span style={{fontWeight:400,textTransform:"none"}}>(opcional)</span></label>
                  <input placeholder="Ej: Esposo, María..." value={homeForm.delegate} onChange={e=>updateHomeForm("delegate",e.target.value)}
                    className="app-form-input"/>
                </div>

                <button type="submit" className="app-modal-submit">{editingHomeTaskId ? "Guardar cambios" : "Guardar tarea"}</button>
              </form>
            </div>
          </div>
        )}

        {/* ── Modal: Agregar tiempo en familia ── */}
        {showFamilyTimeModal&&(
          <div className="app-modal-backdrop" onClick={e=>e.target===e.currentTarget&&setShowFamilyTimeModal(false)}>
            <div className="app-modal-card" style={{width:"min(460px,100%)"}}>
              <div className="app-modal-head">
                <div>
                  <p className="app-modal-head-eyebrow">Con mi familia</p>
                  <p className="app-modal-head-title">Agregar un momento 💛</p>
                </div>
                <button type="button" className="app-modal-close" onClick={()=>setShowFamilyTimeModal(false)} aria-label="Cerrar">✕</button>
              </div>
              <div style={{padding:"20px 22px",display:"flex",flexDirection:"column",gap:"16px"}}>
                <div>
                  <p className="fam-form-label">¿Con quién estuviste hoy?</p>
                  <div className="fam-quien-row">
                    {activeFamilyMembers.map(m=>(
                      <button key={m.id} type="button"
                        className={`fam-quien-btn${presenceForm.quien.includes(m.role)?" fam-quien-btn--active":""}`}
                        onClick={()=>toggleQuien(m.role)}>
                        <span className="fam-quien-emoji">{m.emoji}</span>
                        <span className="fam-quien-role">{m.role}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="fam-form-label">¿Qué hicieron? <span style={{fontWeight:400,color:"var(--muted)"}}>(opcional)</span></p>
                  <textarea className="fam-textarea" value={presenceForm.queHicieron}
                    onChange={e=>setPresenceForm(f=>({...f,queHicieron:e.target.value}))}
                    placeholder="Ej: Leímos un cuento, cocinamos juntos..."/>
                </div>

                <div>
                  <p className="fam-form-label">¿Cuánto tiempo?</p>
                  <div className="fam-tiempo-row">
                    {["15 min","30 min","1 hora","Más de 1 hora"].map(t=>(
                      <button key={t} type="button"
                        className={`fam-tiempo-btn${presenceForm.tiempo===t?" fam-tiempo-btn--active":""}`}
                        onClick={()=>setPresenceForm(f=>({...f,tiempo:t}))}>
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <button type="button" className="app-modal-submit"
                  disabled={!presenceForm.quien.length&&!presenceForm.queHicieron.trim()}
                  onClick={()=>{savePresence();setShowFamilyTimeModal(false);}}>
                  Guardar este momento 💛
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }

  function MovementForm() {
    const isIncome = form.type === "income";
    const categoryOptions = isIncome ? incomeSources.map(s => s.name) : EXPENSE_CATEGORIES;
    return (
      <form className="card mov-form" onSubmit={addMovement}>
        {movements.length >= currentLimits.movements && (
          <div className="plan-limit-banner">
            ⚠️ Llegaste al límite de <strong>{currentLimits.movements} movimientos</strong> de tu plan.{" "}
            <button type="button" className="plan-limit-link" onClick={() => setActiveView("pricing")}>Ver planes →</button>
          </div>
        )}

        {/* Tipo */}
        <div className="mov-type-tabs">
          <button type="button" className={`mov-tab mov-tab-in${isIncome ? " active" : ""}`} onClick={() => updateMovementType("income")}>↑ Ingreso</button>
          <button type="button" className={`mov-tab mov-tab-ex${!isIncome ? " active" : ""}`} onClick={() => updateMovementType("expense")}>↓ Gasto</button>
        </div>

        {/* Monto — campo héroe */}
        <div className={`mov-amount-wrap${formErrors.amount ? " input-error" : ""}${isIncome ? " mov-amount-in" : " mov-amount-ex"}`}>
          <span className="mov-curr">{currency === "EUR" ? "€" : "$"}</span>
          <MoneyAmountInput className="mov-amount-input" placeholder="0.00"
            value={form.amount} onChange={(v) => updateForm("amount", v)} />
        </div>
        {formErrors.amount && <span className="field-error">{formErrors.amount}</span>}

        {/* Descripción */}
        <input placeholder="¿Qué fue? (ej: Consultoría, venta de curso…)"
          value={form.description} onChange={(e) => updateForm("description", e.target.value)}
          className={formErrors.description ? "input-error" : ""} />
        {formErrors.description && <span className="field-error">{formErrors.description}</span>}

        {/* Clasificación + banco */}
        <div className="mov-row-2">
          <div>
            <label className="mov-field-label">{isIncome ? "Tipo de ingreso" : "Tipo de gasto"}</label>
            <select value={form.classification} onChange={(e) => updateForm("classification", e.target.value)}>
              {isIncome ? (
                <><option>Servicios</option><option>Productos</option><option>Otros ingresos</option></>
              ) : (
                <><option>Gasto fijo</option><option>Gasto variable</option><option>Inversión de negocio</option></>
              )}
            </select>
          </div>
          <div>
            <label className="mov-field-label">Cuenta</label>
            <select value={form.bank} onChange={(e) => updateForm("bank", e.target.value)}>
              {banks.map((b) => <option key={b}>{b}</option>)}
            </select>
            {bankAddMode ? (
              <div className="bank-inline-add">
                <input autoFocus className="bank-inline-input" placeholder="Nombre del banco o billetera"
                  value={newBank} onChange={e => setNewBank(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); const b = newBank.trim(); if (b && !banks.includes(b)) { setBanks(c => [...c, b]); updateForm("bank", b); } setNewBank(""); setBankAddMode(false); } if (e.key === "Escape") { setNewBank(""); setBankAddMode(false); } }} />
                <button type="button" className="bank-inline-ok" onClick={() => { const b = newBank.trim(); if (b && !banks.includes(b)) { setBanks(c => [...c, b]); updateForm("bank", b); } setNewBank(""); setBankAddMode(false); }}>✓</button>
                <button type="button" className="bank-inline-cancel" onClick={() => { setNewBank(""); setBankAddMode(false); }} aria-label="Cerrar">✕</button>
              </div>
            ) : (
              <div className="bank-inline-actions">
                <button type="button" className="bank-inline-link" onClick={() => setBankAddMode(true)}>＋ Agregar cuenta</button>
                {banks.length > 1 && (
                  <button type="button" className="bank-inline-link bank-inline-link--del" onClick={() => { confirmDelete(`¿Eliminar "${form.bank}"?`, () => removeBank(form.bank)); }}>✕ Eliminar</button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Categoría (conectada a fuentes de ingreso) + fecha */}
        <div className="mov-row-2">
          <div>
            <label className="mov-field-label">{isIncome ? "Fuente de ingreso" : "Categoría del gasto"}</label>
            <select value={form.category} onChange={(e) => updateForm("category", e.target.value)}
              className={formErrors.category ? "input-error" : ""}>
              <option value="" disabled>Selecciona...</option>
              {categoryOptions.map(c => <option key={c}>{c}</option>)}
              <option value="Otro">Otro…</option>
            </select>
          </div>
          <div>
            <label className="mov-field-label">Fecha</label>
            <input type="date" value={form.date} onChange={(e) => updateForm("date", e.target.value)} />
          </div>
        </div>
        {form.category === "Otro" && (
          <input placeholder={isIncome ? "¿De dónde vino este ingreso?" : "¿En qué se fue este gasto?"}
            value={form.categoryOther} onChange={(e) => updateForm("categoryOther", e.target.value)} />
        )}
        {isIncome && categoryOptions.length === 0 && (
          <p className="helper-copy" style={{margin:0}}>Aún no tienes fuentes de ingreso configuradas — usa "Otro" o agrega una abajo en "Mis fuentes de ingreso".</p>
        )}
        {formErrors.category && <span className="field-error">{formErrors.category}</span>}

        {!isIncome && bizDebts.length > 0 && (
          <div>
            <label className="mov-field-label">¿Es abono a una deuda? (opcional)</label>
            <select value={form.linkedBizDebtId} onChange={(e) => updateForm("linkedBizDebtId", e.target.value)}
              style={{width:"100%",padding:"9px 12px",border:"1px solid var(--line)",borderRadius:"8px",font:"inherit",fontSize:"14px",background:"#fff",outline:"none",boxSizing:"border-box"}}>
              <option value="">— No es abono a deuda —</option>
              {bizDebts.map(d => {
                const rem = Math.max(0, d.total - d.paid);
                return <option key={d.id} value={d.id}>{d.name} {rem > 0 ? `(falta ${money.format(rem)})` : "✓ pagada"}</option>;
              })}
            </select>
            {form.linkedBizDebtId && <p style={{margin:"4px 0 0",fontSize:"11px",color:"var(--green)"}}>✓ El monto se sumará al progreso de esta deuda.</p>}
          </div>
        )}
        <button className={`primary-button mov-submit${isIncome ? " mov-submit-in" : " mov-submit-ex"}`} type="submit">
          {isIncome ? "Registrar ingreso ↑" : form.linkedBizDebtId ? "Registrar abono ↓" : "Registrar gasto ↓"}
        </button>
      </form>
    );
  }

  function BanksCard() {
    return (
      <div className="card banks-card">
        <h3>Mis bancos</h3>
        <form className="bank-form" onSubmit={addBank}>
          <input placeholder="Agregar banco o billetera" value={newBank} onChange={(event) => setNewBank(event.target.value)} />
          <button className="primary-button" type="submit">Agregar</button>
        </form>
        <div className="bank-list">
          {banks.map((bank) => (
            <span key={bank} className="bank-chip">
              {bank}
              <button type="button" className="bank-remove" onClick={() => removeBank(bank)} aria-label="Cerrar">×</button>
            </span>
          ))}
        </div>
      </div>
    );
  }



  function ReinvestmentCard() {
    return (
      <div className="card reinvestment-card">
        <h3>Calculadora de reinversión</h3>
        <div className="reinvestment-amount">
          <span>Reserva sugerida</span>
          <strong>{money.format(reinvestmentAmount)}</strong>
          <small>{reinvestmentPercent}% de {money.format(totals.income)} en ventas</small>
        </div>
        <label className="range-field">
          <span>Porcentaje a reinvertir</span>
          <b>{reinvestmentPercent}%</b>
          <input type="range" min="0" max="50" value={reinvestmentPercent} onChange={(event) => updateBusinessSetting("reinvestmentPercent", event.target.value)} />
        </label>
        <input className="percent-input" type="number" min="0" max="100" value={reinvestmentPercent} onChange={(event) => updateBusinessSetting("reinvestmentPercent", event.target.value)} />
        <p className="helper-copy">Usa esta reserva primero en marketing medible: anuncios, contenido que vende, email list o herramientas que traen clientes. No la mezcles con gustos personales del día.</p>
      </div>
    );
  }

  function DashboardSummaryCard() {
    return (
      <div className="card summary-card">
        <h3>Resumen desde tus pestañas</h3>
        <div className="summary-row"><span>Clientes</span><strong>{followUpClients.length}</strong><small>requieren seguimiento</small></div>
        <div className="summary-row"><span>Contenido</span><strong>{contentItems.length - publishedContent}</strong><small>piezas por mover</small></div>
        <div className="summary-row"><span>Hogar</span><strong>{pendingHomeTasks.length}</strong><small>pendientes visibles</small></div>
        <div className="summary-row"><span>Mejor ingreso</span><strong>{topIncomeSource?.category || "Sin datos"}</strong><small>{topIncomeSource?.description || "Registra ventas"}</small></div>
        <div className="summary-row"><span>ánimo</span><strong>{purpose.mood}</strong><small>La semana pasada te sentiste así. Esta semana puede ser más liviana.</small></div>
        <div className="summary-row"><span>Ventas cerradas</span><strong>{money.format(wonSalesTotal)}</strong><small>Registradas en clientes ganadas</small></div>
        <div className="summary-row"><span>Presupuesto hogar</span><strong>{money.format(homeAvailable)}</strong><small>Disponible despuás de gastos y deudas</small></div>
      </div>
    );
  }

  function MovementList({ compact = false } = {}) {
    return (
      <div className={`card movement-card ${compact ? "compact" : ""}`}>
        <h3>Últimos movimientos</h3>
        {sortedMovements.slice(0, 10).map((movement) => (
          <div className="movement-row" key={movement.id}>
            <span className={movement.type}>{movement.type === "income" ? "+" : "-"}</span>
            <div>
              <strong>{movement.description}</strong>
              <small>{movement.classification} • {movement.category} • {movement.bank || "Sin banco"}</small>
              <small>Fecha: {formatShortDate(movement.date || movement.createdAt)}</small>
            </div>
            <input className="movement-date-input" type="date" value={inputDateFromValue(movement.date || movement.createdAt)} onChange={(event) => updateMovementDate(movement.id, event.target.value)} aria-label={`Fecha de ${movement.description}`} />
            <b>{money.format(movement.amount)}</b>
            <button className="row-delete" type="button" onClick={() => confirmDelete("¿Eliminar este movimiento?", () => setMovements((current) => current.filter((item) => item.id !== movement.id)))} aria-label="Cerrar">×</button>
          </div>
        ))}
      </div>
    );
  }

  function CalendarCard() {
    return <div className="card calendar-card"><h3>Calendario de la semana</h3><small className="helper-copy">Semana actual</small>{weekDays.map((day) => <div className="calendar-row" key={day}><span>{day}</span><p>×</p></div>)}</div>;
  }

  function renderWeeklyReport() {
    // Calcular rango de fechas de la semana
    const getWeekRange = (offset) => {
      const today = new Date();
      const currentDay = today.getDay();
      const mondayOffset = currentDay === 0 ? -6 : 1 - currentDay;
      const monday = new Date(today);
      monday.setDate(today.getDate() + mondayOffset + (offset * 7));
      monday.setHours(0, 0, 0, 0);
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);
      sunday.setHours(23, 59, 59, 999);
      return { start: monday.getTime(), end: sunday.getTime(), monday, sunday };
    };

    const currentWeek = getWeekRange(reportWeekOffset);
    const previousWeek = getWeekRange(reportWeekOffset - 1);

    const formatDateRange = (start, end) => {
      const months = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
      const startD = new Date(start);
      const endD = new Date(end);
      return `${startD.getDate()} ${months[startD.getMonth()]} - ${endD.getDate()} ${months[endD.getMonth()]}`;
    };

    // Filtrar datos por semana actual
    const isInWeek = (timestamp, week) => timestamp >= week.start && timestamp <= week.end;

    const currentMovements = sortedMovements.filter((m) => isInWeek(timestampFromInputDate(m.date || m.createdAt), currentWeek));
    const previousMovements = sortedMovements.filter((m) => isInWeek(timestampFromInputDate(m.date || m.createdAt), previousWeek));

    const currentClients = clients.filter((c) => c.createdAt && isInWeek(c.createdAt, currentWeek));

    const currentIncome = currentMovements.filter((m) => m.type === "income").reduce((sum, m) => sum + m.amount, 0);
    const previousIncome = previousMovements.filter((m) => m.type === "income").reduce((sum, m) => sum + m.amount, 0);
    const incomeChange = previousIncome > 0 ? Math.round(((currentIncome - previousIncome) / previousIncome) * 100) : 0;
    const currentExpenses = currentMovements.filter((m) => m.type === "expense").reduce((sum, m) => sum + m.amount, 0);
    const currentProfit = currentIncome - currentExpenses;

    const currentWon = clients.filter((c) => c.status === "Venta ganada" && isInWeek(timestampFromInputDate(c.updatedAt || c.lastContact || c.createdAt), currentWeek)).length;
    const previousWon = clients.filter((c) => c.status === "Venta ganada" && isInWeek(timestampFromInputDate(c.updatedAt || c.lastContact || c.createdAt), previousWeek)).length;
    const wonChange = previousWon > 0 ? Math.round(((currentWon - previousWon) / previousWon) * 100) : 0;

    const currentContactsThisWeek = Object.values(contactLog).filter((e) => {
      const contactDate = timestampFromInputDate(e.date);
      return contactDate >= currentWeek.start && contactDate <= currentWeek.end;
    }).length;

    const previousContactsCount = Object.values(contactLog).filter((e) => {
      const contactDate = timestampFromInputDate(e.date);
      return contactDate >= previousWeek.start && contactDate <= previousWeek.end;
    }).length;

    const contactsChange = previousContactsCount > 0 ? Math.round(((currentContactsThisWeek - previousContactsCount) / previousContactsCount) * 100) : 0;

    // Datos generales (no filtrados por semana)
    const totalLeads = clients.length;
    const totalWon = clients.filter((c) => c.status === "Venta ganada").length;
    const conversionRate = totalLeads > 0 ? Math.round((totalWon / totalLeads) * 100) : 0;
    const hotLeads = clients.filter((c) => c.status === "Lead caliente").length;
    const homeProgress = homeTasks.length ? Math.round((completedHomeTasks / homeTasks.length) * 100) : 0;
    const selfCareScore = [purpose.water, purpose.walk, purpose.silence, purpose.devotional].filter(Boolean).length;
    const incomePerHour = purpose.hoursWorked > 0 ? Math.round(totals.income / purpose.hoursWorked) : 0;
    const salesGoalProgress = salesGoal > 0 ? Math.min(Math.round((wonSalesTotal / salesGoal) * 100), 100) : 0;

    // Insights automáticos
    const insights = [];

    // Mejor día de ingresos
    const incomeByDay = {};
    currentMovements.filter((m) => m.type === "income").forEach((m) => {
      const movementDay = parseDateValue(m.date || m.createdAt) || new Date();
      const day = movementDay.toLocaleDateString('es', { weekday: 'long' });
      incomeByDay[day] = (incomeByDay[day] || 0) + m.amount;
    });
    const bestDay = Object.entries(incomeByDay).sort((a, b) => b[1] - a[1])[0];
    if (bestDay) {
      insights.push(`Tu mejor día fue ${bestDay[0]} con ${money.format(bestDay[1])} en ingresos.`);
    }

    // Mejor fuente de leads
    const weekSourceCounts = currentClients.reduce((acc, c) => {
      const src = c.source || "Sin fuente";
      acc[src] = (acc[src] || 0) + 1;
      return acc;
    }, {});
    const topSource = Object.entries(weekSourceCounts).sort((a, b) => b[1] - a[1])[0];
    if (topSource && topSource[1] > 0) {
      const percentage = Math.round((topSource[1] / currentClients.length) * 100);
      insights.push(`${topSource[0]} trajo ${percentage}% de tus leads esta semana.`);
    }

    // Tendencia de contactos
    if (currentContactsThisWeek >= 5) {
      insights.push(`Excelente ritmo de contactos: ${currentContactsThisWeek} esta semana.`);
    } else if (currentContactsThisWeek < 3) {
      insights.push(`Solo ${currentContactsThisWeek} contactos esta semana. Meta: 5+ para mantener el pipeline activo.`);
    }

    // Alertas urgentes
    const urgentAlerts = [];
    if (currentIncome < weeklyGoal * 0.5 && reportWeekOffset === 0) {
      urgentAlerts.push({ type: "danger", message: `Ingresos por debajo del 50% de la meta semanal (${money.format(currentIncome)} de ${money.format(weeklyGoal)})` });
    }
    if (currentContactsThisWeek < 3 && reportWeekOffset === 0) {
      urgentAlerts.push({ type: "warning", message: `Solo ${currentContactsThisWeek} contactos esta semana. Necesitas acelerar el seguimiento.` });
    }
    if (hotLeads >= 3 && reportWeekOffset === 0) {
      urgentAlerts.push({ type: "success", message: `Tienes ${hotLeads} leads calientes esperando. ¿Es momento de cerrar ventas!` });
    }

    const whatsappMsg = (client) => {
      const msgs = {
        "Lead frio": `Hola ${client.name}! 👋 Quería retomar el contacto contigo. ¿Sigues interesada en ${client.service}? Con gusto te cuento más.`,
        "Lead tibio": `Hola ${client.name}! 👋 Estaba pensando en ti. ¿Cómo vas? Me encantaría contarte sobre ${client.service} y cómo puede ayudarte.`,
        "Lead caliente": `Hola ${client.name}! 👋 Quería hacer seguimiento a nuestra conversación sobre ${client.service}. ¿Tienes 5 minutos para hablar hoy?`,
        "Venta ganada": `Hola ${client.name}! 👋 ¿Cómo vas con ${client.service}? Quería saber cómo te ha ido y si tienes alguna pregunta.`
      };
      return encodeURIComponent(msgs[client.status] || `Hola ${client.name}, quería hacer seguimiento sobre ${client.service}.`);
    };

    const urgentFollowUps = clients
      .filter((c) => c.status !== "Venta ganada")
      .sort((a, b) => {
        const score = { "Lead caliente": 3, "Lead tibio": 2, "Lead frio": 1 };
        return (score[b.status] || 0) - (score[a.status] || 0);
      })
      .slice(0, 5);

    const sourceCounts = clients.reduce((acc, c) => {
      const src = c.source || "Sin fuente";
      acc[src] = (acc[src] || 0) + 1;
      return acc;
    }, {});

    return (
      <section className="panel workspace-panel">
        <div className="section-title">
          <h2>Reporte semanal</h2>
          <div style={{display:"flex",alignItems:"center",gap:"12px",flexWrap:"wrap"}}>
            <button type="button" onClick={() => setReportWeekOffset(reportWeekOffset - 1)}
              style={{border:"1px solid var(--line)",background:"#fff",borderRadius:"8px",padding:"6px 12px",cursor:"pointer",fontSize:"13px",fontWeight:700}}>? Anterior</button>
            <span style={{fontSize:"14px",fontWeight:700,color:"var(--purple)"}}>{formatDateRange(currentWeek.start, currentWeek.end)}</span>
            <button type="button" onClick={() => setReportWeekOffset(reportWeekOffset + 1)} disabled={reportWeekOffset >= 0}
              style={{border:"1px solid var(--line)",background:reportWeekOffset >= 0 ? "#f5f5f5" : "#fff",borderRadius:"8px",padding:"6px 12px",cursor:reportWeekOffset >= 0 ? "not-allowed" : "pointer",fontSize:"13px",fontWeight:700,opacity:reportWeekOffset >= 0 ? 0.5 : 1}}>Siguiente ?</button>
            {reportWeekOffset !== 0 && (
              <button type="button" onClick={() => setReportWeekOffset(0)}
                style={{border:"1px solid var(--purple)",background:"var(--purple-soft)",color:"var(--purple)",borderRadius:"8px",padding:"6px 12px",cursor:"pointer",fontSize:"13px",fontWeight:700}}>Semana actual</button>
            )}
          </div>
        </div>

        {/* Alertas urgentes */}
        {urgentAlerts.length > 0 && (
          <div style={{display:"grid",gap:"10px",marginBottom:"20px"}}>
            {urgentAlerts.map((alert, i) => (
              <div key={i} className={`alert-banner alert-${alert.type === "danger" ? "red" : alert.type === "warning" ? "orange" : "green"}`}
                style={{fontSize:"15px",fontWeight:700,padding:"16px 20px"}}>
                {alert.type === "danger" && "🚨 "}{alert.type === "warning" && "⚠️ "}{alert.type === "success" && "✅ "}
                {alert.message}
              </div>
            ))}
          </div>
        )}

        {/* Resumen ejecutivo de 30 segundos */}
        <div className="card" style={{background:"linear-gradient(135deg, rgba(212,104,122,0.08), rgba(201,169,110,0.08))",border:"2px solid var(--purple)",marginBottom:"20px",padding:"24px"}}>
          <div style={{display:"flex",alignItems:"center",gap:"12px",marginBottom:"16px"}}>
            <span style={{fontSize:"32px"}}>?</span>
            <h3 style={{margin:0,fontSize:"22px",color:"var(--purple)"}}>Resumen ejecutivo • 30 segundos</h3>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit, minmax(200px, 1fr))",gap:"20px",marginBottom:"16px"}}>
            <div>
              <p style={{margin:"0 0 4px",fontSize:"13px",color:"var(--muted)",fontWeight:800,textTransform:"uppercase"}}>Ingresos esta semana</p>
              <div style={{display:"flex",alignItems:"baseline",gap:"8px"}}>
                <strong style={{fontSize:"32px",color:"var(--green)",lineHeight:1}}>{money.format(currentIncome)}</strong>
                {incomeChange !== 0 && (
                  <span style={{fontSize:"16px",fontWeight:700,color:incomeChange > 0 ? "var(--green)" : "var(--pink)"}}>
                    {incomeChange > 0 ? "?" : "?"} {Math.abs(incomeChange)}%
                  </span>
                )}
              </div>
            </div>
            <div>
              <p style={{margin:"0 0 4px",fontSize:"13px",color:"var(--muted)",fontWeight:800,textTransform:"uppercase"}}>Ventas cerradas</p>
              <div style={{display:"flex",alignItems:"baseline",gap:"8px"}}>
                <strong style={{fontSize:"32px",color:"var(--purple)",lineHeight:1}}>{currentWon}</strong>
                {wonChange !== 0 && (
                  <span style={{fontSize:"16px",fontWeight:700,color:wonChange > 0 ? "var(--green)" : "var(--pink)"}}>
                    {wonChange > 0 ? "?" : "?"} {Math.abs(wonChange)}%
                  </span>
                )}
              </div>
            </div>
            <div>
              <p style={{margin:"0 0 4px",fontSize:"13px",color:"var(--muted)",fontWeight:800,textTransform:"uppercase"}}>Contactos realizados</p>
              <div style={{display:"flex",alignItems:"baseline",gap:"8px"}}>
                <strong style={{fontSize:"32px",color:"var(--orange)",lineHeight:1}}>{currentContactsThisWeek}</strong>
                {contactsChange !== 0 && (
                  <span style={{fontSize:"16px",fontWeight:700,color:contactsChange > 0 ? "var(--green)" : "var(--pink)"}}>
                    {contactsChange > 0 ? "?" : "?"} {Math.abs(contactsChange)}%
                  </span>
                )}
              </div>
            </div>
          </div>
          {insights.length > 0 && (
            <div style={{borderTop:"1px solid var(--line)",paddingTop:"16px"}}>
              <p style={{margin:"0 0 10px",fontSize:"13px",fontWeight:800,textTransform:"uppercase",color:"var(--purple)"}}>💡 Insights clave</p>
              {insights.map((insight, i) => (
                <p key={i} style={{margin:"6px 0",fontSize:"14px",lineHeight:1.6,color:"var(--ink)"}}>• {insight}</p>
              ))}
            </div>
          )}
        </div>

        {/* Meta de ventas del mes */}
        <div className="card" style={{marginBottom:"14px",display:"grid",gap:"12px"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:"12px"}}>
            <div>
              <h3 style={{margin:0}}>🎯 Meta de ventas del mes</h3>
              <p className="helper-copy" style={{marginTop:"4px"}}>{money.format(wonSalesTotal)} cerrados de {money.format(salesGoal || monthlyGoal)} meta</p>
            </div>
            <div style={{display:"flex",gap:"8px",alignItems:"center"}}>
              <span style={{fontSize:"13px",color:"var(--muted)"}}>Meta:</span>
              <MoneyAmountInput value={salesGoal || ""} placeholder={money.format(monthlyGoal)}
                onChange={(v) => setSalesGoal(Number(v) || 0)}
                className="sales-goal-input" />
            </div>
          </div>
          <Progress value={salesGoalProgress} tone="green" />
          <div style={{display:"flex",justifyContent:"space-between",fontSize:"13px",color:"var(--muted)"}}>
            <span>{salesGoalProgress}% completado</span>
            <span>Faltan {money.format(Math.max(0, (salesGoal || monthlyGoal) - wonSalesTotal))}</span>
          </div>
        </div>

        <div className="purpose-sections">
          {/* Resumen ventas */}
          <div className="card purpose-block">
            <h3>💰 Ventas esta semana</h3>
            <div className="purpose-stat"><span>Ingresos registrados</span><strong>{money.format(currentIncome)}</strong></div>
            <div className="purpose-stat"><span>Utilidad</span><strong style={{color: currentProfit >= 0 ? "var(--green)" : "var(--pink)"}}>{money.format(currentProfit)}</strong></div>
            {(() => {
              const totalFees = incomeSources.reduce((sum, src) => {
                const actual = currentMovements.filter((m) => m.type === "income" && m.classification === src.name).reduce((s, m) => s + m.amount, 0);
                return sum + calcFee(actual, src.platform);
              }, 0);
              if (totalFees === 0) return null;
              return (
                <>
                  <div className="purpose-stat"><span>Fees de plataformas</span><strong style={{color:"var(--pink)"}}>-{money.format(totalFees)}</strong></div>
                  <div className="purpose-stat"><span>Ingreso neto real</span><strong style={{color:"var(--green)"}}>{money.format(currentIncome - totalFees)}</strong></div>
                </>
              );
            })()}
            <div className="purpose-stat"><span>Ventas cerradas</span><strong>{totalWon} clientes</strong></div>
            <div className="purpose-stat"><span>Tasa de conversión</span><strong>{conversionRate}%</strong></div>
            <div className="purpose-stat"><span>Leads calientes ahora</span><strong>{hotLeads}</strong></div>
            <div className="purpose-stat"><span>Contactos realizados</span><strong style={{color:"var(--green)"}}>{contactsThisWeek} esta semana</strong></div>
            <ProgressLabel label="Meta contactos (5)" value={Math.min(Math.round((contactsThisWeek/5)*100),100)} tone="green" />
            {incomePerHour > 0 && <div className="purpose-stat"><span>Ingreso por hora</span><strong>{money.format(incomePerHour)}</strong></div>}
            <div className="weekly-movement-list">
              <small>Movimientos de la semana</small>
              {currentMovements.slice(0, 4).map((movement) => (
                <span key={movement.id}>
                  {formatShortDate(movement.date || movement.createdAt)} • {movement.description} • {movement.type === "income" ? "+" : "-"}{money.format(movement.amount)}
                </span>
              ))}
              {currentMovements.length === 0 && <span>Sin movimientos registrados en esta semana.</span>}
            </div>
          </div>

          {/* Recordatorios WhatsApp */}
          <div className="card purpose-block">
            <h3>📲 Recordatorios de seguimiento</h3>
            <p className="helper-copy">Toca el botón para abrir WhatsApp con el mensaje listo.</p>
            {urgentFollowUps.length === 0 && <p className="helper-copy">No hay leads activos por seguir.</p>}
            {urgentFollowUps.map((client) => (
              <div key={client.id} style={{display:"grid",gridTemplateColumns:"1fr auto",gap:"8px",alignItems:"center",padding:"10px 0",borderBottom:"1px solid var(--line)"}}>
                <div>
                  <strong style={{fontSize:"14px"}}>{client.name}</strong>
                  <small style={{display:"block",color:"var(--muted)"}}>{client.status} • {(() => { const log = getProgressLog(client); return log.length ? log[log.length - 1].text : "Hacer seguimiento"; })()}</small>
                </div>
                <a href={`https://wa.me/?text=${whatsappMsg(client)}`} target="_blank" rel="noreferrer"
                  style={{display:"inline-flex",alignItems:"center",gap:"6px",padding:"8px 12px",borderRadius:"8px",background:"#25d366",color:"#fff",fontSize:"12px",fontWeight:700,textDecoration:"none",whiteSpace:"nowrap"}}>
                  💬 WhatsApp
                </a>
              </div>
            ))}
          </div>

          {/* Hogar */}
          <div className="card purpose-block">
            <h3>🌸 Hogar esta semana</h3>
            <div className="purpose-stat"><span>Tareas completadas</span><strong>{completedHomeTasks}/{homeTasks.length}</strong></div>
            <ProgressLabel label="Progreso hogar" value={homeProgress} tone="orange" />
            <div className="purpose-stat"><span>Disponible familiar</span><strong>{money.format(homeAvailable)}</strong></div>
            <div className="purpose-stat"><span>Días de presencia</span><strong>{Object.values(purpose.familyDays || {}).filter(Boolean).length} días</strong></div>
          </div>

          {/* Energía */}
          <div className="card purpose-block">
            <h3>✨ Energía y bienestar</h3>
            <div className="purpose-stat"><span>ánimo de la semana</span><strong>{purpose.mood}</strong></div>
            <div className="purpose-stat"><span>Nivel de energía</span><strong>{purpose.energy}</strong></div>
            <ProgressLabel label="Autocuidado" value={Math.round((selfCareScore / 4) * 100)} tone="green" />
            <div className="purpose-stat"><span>Horas trabajadas</span><strong>{purpose.hoursWorked || 0}h</strong></div>
            <div className="purpose-stat"><span>Momentos de conexión</span><strong>{purpose.connectionMoments || 0}</strong></div>
          </div>

          {/* Fuentes de origen */}
          <div className="card purpose-block purpose-block-wide">
            <h3>📊 ¿De dónde vienen tus clientes?</h3>
            <p className="helper-copy">Invierte tu tiempo donde más resultado produce.</p>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:"10px",marginTop:"8px"}}>
              {Object.entries(sourceCounts).sort((a,b) => b[1]-a[1]).map(([src, count]) => (
                <div key={src} style={{border:"1px solid var(--line)",borderRadius:"12px",padding:"14px",textAlign:"center",background:"rgba(255,255,255,0.8)"}}>
                  <strong style={{fontSize:"28px",color:"#6f2f4b",display:"block"}}>{count}</strong>
                  <small style={{color:"var(--muted)"}}>{src}</small>
                  <div style={{marginTop:"6px"}}><Progress value={Math.round((count/totalLeads)*100)} tone="purple" /></div>
                  <small style={{color:"var(--muted)"}}>{Math.round((count/totalLeads)*100)}%</small>
                </div>
              ))}
              {Object.keys(sourceCounts).length === 0 && <p className="helper-copy">Agrega clientes con fuente de origen para ver este análisis.</p>}
            </div>
          </div>
        </div>
      </section>
    );
  }

  function renderPricing() {
    const isYearly = pricingCycle === "yearly";
    // Beneficios desde la fuente única (src/data/planBenefits.js).
    const plans = PUBLIC_PLAN_IDS.map((id) => {
      const b = PLAN_BENEFITS[id];
      return {
        id, name: `${b.emoji} ${id === "ceo" ? "Mamá CEO" : b.name}`, price: PLAN_PRICES[id].cop,
        priceUsd: PLAN_PRICES[id].usd, badge: b.badge, desc: b.desc, forYou: b.forYou, features: b.features,
      };
    });
    return (
      <section className="panel workspace-panel">
        <div className="section-title">
          <h2>Elige tu plan</h2>
          <p>Planes flexibles · Sin compromiso · Cancela cuando quieras</p>
        </div>

        {/* Toggle mensual / anual */}
        <div style={{display:"flex",justifyContent:"center",marginBottom:"32px"}}>
          <div style={{display:"inline-flex",background:"var(--surface,#f5f5f5)",borderRadius:"40px",padding:"4px",gap:"4px"}}>
            <button onClick={()=>setPricingCycle("monthly")} style={{padding:"10px 28px",borderRadius:"40px",border:"none",fontWeight:600,fontSize:"14px",cursor:"pointer",background:!isYearly?"#fff":"transparent",color:!isYearly?"var(--pink)":"var(--muted)",boxShadow:!isYearly?"0 2px 8px rgba(0,0,0,0.10)":"none",transition:"all 0.2s"}}>Mensual</button>
            <button onClick={()=>setPricingCycle("yearly")} style={{padding:"10px 28px",borderRadius:"40px",border:"none",fontWeight:600,fontSize:"14px",cursor:"pointer",background:isYearly?"#fff":"transparent",color:isYearly?"var(--pink)":"var(--muted)",boxShadow:isYearly?"0 2px 8px rgba(0,0,0,0.10)":"none",transition:"all 0.2s",display:"flex",alignItems:"center",gap:"8px"}}>
              Anual <span style={{background:"var(--pink)",color:"#fff",fontSize:"11px",fontWeight:700,padding:"2px 8px",borderRadius:"20px"}}>Ahorra hasta 26%</span>
            </button>
          </div>
        </div>

        <div className="pricing-plan-grid" style={{display:"grid",gridTemplateColumns:window.innerWidth<700?"1fr":`repeat(${plans.length},1fr)`,gap:"16px",maxWidth:plans.length===2?"720px":"960px",margin:"0 auto"}}>
          {plans.map((plan) => {
            const isCurrent = effectivePlan===plan.id||(plan.id==="ceo"&&effectivePlan==="premium")||(plan.id==="mama"&&userMode==="mama"&&effectivePlan==="emprendedora");
            return (
              <div key={plan.id} className="card" style={{border:`2px solid ${isCurrent?"var(--pink)":"var(--line)"}`,background:"#fff",position:"relative",borderRadius:"16px"}}>
                {isCurrent&&<div style={{position:"absolute",top:"-12px",left:"50%",transform:"translateX(-50%)",background:"var(--pink)",color:"#fff",padding:"4px 16px",borderRadius:"20px",fontSize:"12px",fontWeight:700,whiteSpace:"nowrap"}}>Tu plan actual ✓</div>}
                {plan.badge&&!isCurrent&&<div style={{position:"absolute",top:"-12px",left:"50%",transform:"translateX(-50%)",background:"var(--purple)",color:"#fff",padding:"4px 16px",borderRadius:"20px",fontSize:"12px",fontWeight:700,whiteSpace:"nowrap"}}>{plan.badge}</div>}
                <div style={{padding:"24px 20px"}}>
                  <h3 style={{margin:"0 0 4px",fontSize:"18px",color:"var(--ink)",fontWeight:700}}>{plan.name}</h3>
                  <p style={{margin:"0 0 8px",fontSize:"13px",color:"var(--muted)",lineHeight:1.5}}>{plan.desc}</p>
                  {plan.forYou && <p style={{margin:"0 0 14px",fontSize:"12px",color:"var(--purple)",fontWeight:600,lineHeight:1.4,fontStyle:"italic"}}>{plan.forYou}</p>}
                  {(() => {
                    const copLabel = isYearly ? PLAN_PRICES[plan.id].copYear : plan.price;
                    const copNumber = Number(copLabel.replace(/\D/g, ""));
                    const usdLabel = trm && copNumber
                      ? `~$${Math.round(copNumber / trm).toLocaleString("en-US")}`
                      : (isYearly ? PLAN_PRICES[plan.id].usdYear : plan.priceUsd); // respaldo si la TRM no cargó
                    return (
                      <div style={{marginBottom:"16px"}}>
                        <span style={{fontSize:"30px",fontWeight:800,color:"var(--ink)"}}>{copLabel}</span>
                        <span style={{fontSize:"14px",color:"var(--muted)",marginLeft:"4px"}}>{isYearly?"COP/año":"COP/mes"}</span>
                        <div style={{fontSize:"12px",color:"var(--muted)",marginTop:"2px"}}>{usdLabel} USD</div>
                      </div>
                    );
                  })()}
                  <div style={{display:"grid",gap:"8px",marginBottom:"20px"}}>
                    {plan.features.map((f)=>(<div key={f} style={{display:"flex",alignItems:"flex-start",gap:"8px",fontSize:"13px",lineHeight:1.4}}><span style={{color:"var(--pink)",flexShrink:0,marginTop:"1px"}}>✓</span><span style={{color:"var(--ink)"}}>{f}</span></div>))}
                  </div>

                  {isCurrent?(
                    <div style={{padding:"12px",background:"#fdf2f4",borderRadius:"10px",textAlign:"center",color:"var(--pink)",fontWeight:700,fontSize:"14px"}}>Tu plan actual ✓</div>
                  ):(
                    <>
                      <button
                        onClick={()=>window.open(isYearly ? HOTMART_LINKS_YEAR[plan.id] : HOTMART_LINKS[plan.id],"_blank")}
                        style={{width:"100%",padding:"13px 0",borderRadius:"10px",border:"none",background:"var(--pink)",color:"#fff",fontWeight:700,fontSize:"15px",cursor:"pointer",transition:"opacity 0.2s"}}
                      >
                        Comenzar con este plan →
                      </button>
                      <p style={{margin:"8px 0 0",fontSize:"11px",color:"var(--muted)",textAlign:"center"}}>Cancela cuando quieras</p>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {effectivePlan!=="free"&&(
        <div className="card" style={{maxWidth:"1000px",margin:"28px auto 0",padding:"24px"}}>
          <h3 style={{margin:"0 0 16px"}}>Tu uso actual • Plan {effectivePlan==="free"?"Gratis":effectivePlan==="mama"?"Mamá Organizada":effectivePlan==="emprendedora"?"Emprendedora":"CEO"}</h3>
          <div style={{display:"grid",gap:"14px"}}>
            {[{label:"Movimientos",used:movements.length,limit:currentLimits.movements},{label:"Clientes",used:clients.length,limit:currentLimits.clients},{label:"Contenidos",used:contentItems.length,limit:currentLimits.content},{label:"Tareas hogar",used:homeTasks.length,limit:currentLimits.homeTasks}].map(({label,used,limit})=>(
              <div key={label}>
                <div style={{display:"flex",justifyContent:"space-between",marginBottom:"6px",fontSize:"14px"}}><span>{label}</span><span><strong>{used}</strong> / {limit===Infinity?"8":limit}</span></div>
                <Progress value={limit===Infinity?0:Math.min(Math.round((used/limit)*100),100)} tone={limit!==Infinity&&used>=limit?"pink":"green"} />
              </div>
            ))}
          </div>
        </div>
        )}

        <div className="card" style={{maxWidth:"1000px",margin:"20px auto 0",padding:"24px",border:"2px dashed var(--line)"}}>
          <h3 style={{margin:"0 0 8px"}}>🔑 ¿Tienes un código de acceso beta?</h3>
          <p style={{margin:"0 0 16px",color:"var(--muted)",fontSize:"14px"}}>Si eres parte de la incubadora o de UMP Academy, revisa tu correo de bienvenida — tienes un código de acceso CEO gratis.</p>
          {!showBetaInput?(
            <button className="primary-button" style={{padding:"10px 24px"}} onClick={()=>setShowBetaInput(true)}>Tengo un código</button>
          ):(
            <form onSubmit={activateBetaCode} style={{display:"grid",gridTemplateColumns:"1fr auto",gap:"10px",maxWidth:"480px"}}>
              <input placeholder="Ingresa tu código de acceso" value={betaCode} onChange={(e)=>setBetaCode(e.target.value)} style={{minHeight:"44px",border:"1px solid var(--line)",borderRadius:"10px",padding:"0 14px",font:"inherit"}} autoFocus />
              <button className="primary-button" type="submit" disabled={betaCodeLoading} style={{padding:"0 20px"}}>{betaCodeLoading ? "Activando..." : "Activar"}</button>
              {betaCodeError&&<p style={{gridColumn:"1/-1",margin:0,color:"var(--purple)",fontSize:"13px",fontWeight:700}}>{betaCodeError}</p>}
            </form>
          )}
          {isBetaCodeUser&&(
            <div style={{marginTop:"16px",padding:"12px 16px",background:"var(--green-soft)",borderRadius:"10px",color:"#1a5c3a",fontWeight:700,fontSize:"14px"}}>
              ✅ Código activo • Plan CEO gratis por {trialDaysLeft ?? "..."} días más
            </div>
          )}
        </div>
      </section>
    );
  }

  // ---- FIN renderPricing ----
}

function SystemsDonut({ tasks }) {
  const manual = tasks.filter((t) => t.mode === "manual").length;
  const delegado = tasks.filter((t) => t.mode === "delegado").length;
  const auto = tasks.filter((t) => t.mode === "automatizado").length;
  const total = tasks.length || 1;
  const pManual = Math.round((manual / total) * 100);
  const pDelegado = Math.round((delegado / total) * 100);
  const pAuto = Math.round((auto / total) * 100);
  const r = 40, cx = 50, cy = 50, circ = 2 * Math.PI * r;
  const segments = [
    { pct: pManual / 100, color: "#c9607a", label: `Manual ${pManual}%` },
    { pct: pDelegado / 100, color: "#c9a96e", label: `Delegado ${pDelegado}%` },
    { pct: pAuto / 100, color: "#2f9f70", label: `Automatizado ${pAuto}%` }
  ];
  let offset = 0;
  return (
    <div className="systems-donut-wrap">
      <svg width="100" height="100" viewBox="0 0 100 100">
        {segments.map((s, i) => {
          const dash = s.pct * circ;
          const el = <circle key={i} cx={cx} cy={cy} r={r} fill="none" stroke={s.color} strokeWidth="18"
            strokeDasharray={`${dash} ${circ - dash}`}
            strokeDashoffset={-offset * circ}
            style={{ transform: "rotate(-90deg)", transformOrigin: "50% 50%" }} />;
          offset += s.pct;
          return el;
        })}
        <circle cx={cx} cy={cy} r="28" fill="white" />
        <text x={cx} y={cy + 5} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#6f2f4b">{pAuto}%</text>
      </svg>
      <div className="systems-donut-labels">
        {segments.map((s) => (
          <div className="systems-donut-label" key={s.label}>
            <span className="systems-donut-dot" style={{ background: s.color }}></span>
            <span>{s.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function MetricCard({ title, value, change, tone }) {
  return <article className={`metric-card ${tone}`}><span className="metric-icon">?</span><p>{title}</p><strong>{value}</strong><small>{change}</small></article>;
}

function DataRow({ title, meta, value, onDelete }) {
  return <div className="data-row"><div><strong>{title}</strong><small>{meta}</small></div><b>{value}</b><button type="button" onClick={onDelete}>Eliminar</button></div>;
}

function MoneyAmountInput({ value, onChange, className, placeholder, min, autoFocus, required, onBlur }) {
  const display = value === "" || value === undefined || value === null || Number.isNaN(Number(value))
    ? (value ?? "")
    : Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 });
  return (
    <input
      type="text"
      inputMode="decimal"
      className={className}
      placeholder={placeholder}
      value={display}
      min={min}
      autoFocus={autoFocus}
      required={required}
      onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ""))}
      onBlur={onBlur}
    />
  );
}

function Progress({ value, tone }) {
  return <div className={`progress ${tone}`} aria-label={`Progreso ${value}%`}><span style={{ width: `${Math.min(value, 100)}%` }}></span></div>;
}

function ProgressLabel({ label, value, tone }) {
  return <div className="progress-label"><span>{label}</span><Progress value={value} tone={tone} /><b>{value}%</b></div>;
}

function MiniGoal({ label, amount, value }) {
  return <div className="mini-goal"><span>{label}</span><strong>{amount}</strong><Progress value={value} tone="green" /><small>{value}%</small></div>;
}

function LineChart({ movements }) {
  const last7 = movements.slice(0, 7).reverse();
  if (last7.length === 0) {
    return <div className="line-chart-empty">Agrega movimientos para ver la gráfica</div>;
  }
  const incomes = last7.map((m) => m.type === "income" ? m.amount : 0);
  const expenses = last7.map((m) => m.type === "expense" ? m.amount : 0);
  const maxVal = Math.max(...incomes, ...expenses, 1);
  const W = 420, H = 200, padX = 30, padY = 20;
  const chartW = W - padX * 2;
  const chartH = H - padY * 2;
  const toX = (i) => padX + (i / (last7.length - 1 || 1)) * chartW;
  const toY = (v) => padY + chartH - (v / maxVal) * chartH;
  const pointsIncome = last7.map((_, i) => `${toX(i)},${toY(incomes[i])}`).join(" ");
  const pointsExpense = last7.map((_, i) => `${toX(i)},${toY(expenses[i])}`).join(" ");
  return (
    <svg className="line-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Grafica de ingresos y gastos">
      <g className="grid-lines">
        {[0.25, 0.5, 0.75, 1].map((t) => (
          <line key={t} x1={padX} y1={padY + chartH * (1 - t)} x2={W - padX} y2={padY + chartH * (1 - t)} />
        ))}
      </g>
      <polyline className="line income-line" points={pointsIncome} />
      <polyline className="line expense-line" points={pointsExpense} />
      {last7.map((_, i) => <circle className="income-dot" cx={toX(i)} cy={toY(incomes[i])} r="6" key={`i-${i}`} />)}
      {last7.map((_, i) => <circle className="expense-dot" cx={toX(i)} cy={toY(expenses[i])} r="6" key={`e-${i}`} />)}
    </svg>
  );
}

// Donut de tareas completadas hoy vs pendientes.
function TodayTasksDonut({ done, pending }) {
  const total = done + pending;
  const R = 40, cx = 52, cy = 52, C = 2 * Math.PI * R;
  const doneLen = total > 0 ? (done / total) * C : 0;
  return (
    <div className="tasks-donut-wrap">
      <svg width="104" height="104" viewBox="0 0 104 104">
        <circle cx={cx} cy={cy} r={R} fill="none" stroke="var(--border)" strokeWidth={12} />
        {doneLen > 0 && (
          <circle cx={cx} cy={cy} r={R} fill="none" stroke="#1D9E75" strokeWidth={12}
            strokeDasharray={`${doneLen} ${C - doneLen}`}
            strokeDashoffset={C}
            style={{ transform: 'rotate(-90deg)', transformOrigin: `${cx}px ${cy}px` }}
          />
        )}
        <text x={cx} y={cy - 3} textAnchor="middle" style={{ fontSize: '22px', fontWeight: 700, fill: 'var(--text)' }}>{done}</text>
        <text x={cx} y={cy + 14} textAnchor="middle" style={{ fontSize: '10px', fill: 'var(--muted)' }}>
          {done === 1 ? 'tarea hecha' : 'tareas hechas'}
        </text>
      </svg>
      {pending > 0 && <p className="tasks-donut-pending">{pending} pendiente{pending !== 1 ? 's' : ''}</p>}
    </div>
  );
}

// Barras horizontales con lo que se enfocó hoy (vía Pomodoro) y cuánto tardó cada tarea.
function TodayFocusChart({ logs, onOpenTimer }) {
  if (!logs.length) {
    return (
      <div className="today-focus-empty">
        <p>Vincula el Temporizador a una tarea para ver cuánto tardas en cada una hoy.</p>
        {onOpenTimer && (
          <button className="focus-discover-btn-sm" onClick={onOpenTimer}>⏱️ Activar ahora</button>
        )}
      </div>
    );
  }
  const maxMin = Math.max(...logs.map((l) => l.durationMin), 1);
  return (
    <div className="today-focus-chart">
      {logs.map((l) => (
        <div className="today-focus-row" key={l.id}>
          <span className="today-focus-icon">{l.taskType === "home" ? "🌸" : "💼"}</span>
          <span className="today-focus-title" title={l.title}>{l.title}</span>
          <div className="today-focus-bar-track">
            <div className="today-focus-bar-fill" style={{ width: `${Math.max(6, (l.durationMin / maxMin) * 100)}%` }} />
          </div>
          <span className="today-focus-min">{l.durationMin} min</span>
        </div>
      ))}
    </div>
  );
}

// Resumen de lo completado — esta semana vs. la pasada + los últimos 7 días.
// Recibe solo tareas ya hechas (done && completedAt); se usa una vez para
// Mi Hogar (homeTasks) y otra para Mi Negocio (tasks), cada una con lo suyo.
function RecentProgressCard({ doneItems, color }) {
  const DAY_MS = 86400000;
  const DAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const todayStartMs = todayStart.getTime();

  const days = Array.from({ length: 7 }, (_, i) => {
    const start = todayStartMs - i * DAY_MS;
    const end = start + DAY_MS;
    const count = doneItems.filter((t) => t.completedAt >= start && t.completedAt < end).length;
    const label = i === 0 ? "Hoy" : i === 1 ? "Ayer" : DAY_NAMES[new Date(start).getDay()].slice(0, 3);
    return { label, count };
  }).reverse();

  // Semana de lunes a domingo
  const mondayOffset = (todayStart.getDay() + 6) % 7;
  const weekStartMs = todayStartMs - mondayOffset * DAY_MS;
  const lastWeekStartMs = weekStartMs - 7 * DAY_MS;
  const thisWeekCount = doneItems.filter((t) => t.completedAt >= weekStartMs).length;
  const lastWeekCount = doneItems.filter((t) => t.completedAt >= lastWeekStartMs && t.completedAt < weekStartMs).length;

  const maxCount = Math.max(1, ...days.map((d) => d.count));

  if (doneItems.length === 0) return null;

  return (
    <div className="card recent-progress-card">
      <p className="recent-progress-title">Lo que has logrado</p>
      <div className="recent-progress-stats">
        <div>
          <p className="recent-progress-stat-label">Esta semana</p>
          <p className="recent-progress-stat-val" style={{ color }}>{thisWeekCount}</p>
        </div>
        <div>
          <p className="recent-progress-stat-label">Semana pasada</p>
          <p className="recent-progress-stat-val" style={{ color: "var(--muted)" }}>{lastWeekCount}</p>
        </div>
      </div>
      <div className="recent-progress-bars">
        {days.map((d, i) => (
          <div key={i} className="recent-progress-bar-col">
            <div className="recent-progress-bar-track">
              <div className="recent-progress-bar-fill" style={{ height: `${Math.max(6, (d.count / maxCount) * 100)}%`, background: d.count > 0 ? color : "var(--line)" }} />
            </div>
            <span className="recent-progress-bar-label">{d.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Donut chart de promedios históricos por tarea.
function DonutFocusChart({ logs }) {
  const [hovered, setHovered] = React.useState(null);

  const byTitle = {};
  logs.forEach((l) => {
    if (!byTitle[l.title]) byTitle[l.title] = { total: 0, count: 0, taskType: l.taskType };
    byTitle[l.title].total += l.durationMin;
    byTitle[l.title].count += 1;
  });
  const items = Object.entries(byTitle)
    .map(([title, { total, count, taskType }]) => ({ title, avg: Math.round(total / count), count, taskType }))
    .sort((a, b) => b.avg - a.avg)
    .slice(0, 6);

  const totalAvg = items.reduce((s, i) => s + i.avg, 0);
  const totalWeekMinutes = logs.reduce((s, l) => s + l.durationMin, 0);
  const COLORS = ['#EFA576', '#e87b1e', '#1D9E75', '#6B46C1', '#C9A96E', '#0EA5E9'];
  const R = 52, cx = 68, cy = 68;
  const C = 2 * Math.PI * R;

  let cumLen = 0;
  const slices = items.map((item, i) => {
    const sliceLen = (item.avg / totalAvg) * C;
    const dashoffset = C - cumLen;
    cumLen += sliceLen;
    return { ...item, sliceLen, dashoffset, color: COLORS[i % COLORS.length] };
  });

  const hov = hovered !== null ? slices[hovered] : null;

  return (
    <div className="donut-focus-wrap">
      <svg width="136" height="136" viewBox="0 0 136 136">
        {slices.map((s, i) => (
          <circle key={i} cx={cx} cy={cy} r={R} fill="none"
            stroke={s.color}
            strokeWidth={hovered === i ? 20 : 16}
            strokeDasharray={`${s.sliceLen} ${C - s.sliceLen}`}
            strokeDashoffset={s.dashoffset}
            style={{ transform: `rotate(-90deg)`, transformOrigin: `${cx}px ${cy}px`, cursor: 'pointer', transition: 'stroke-width 0.15s' }}
            onMouseEnter={() => setHovered(i)}
            onMouseLeave={() => setHovered(null)}
            onTouchStart={() => setHovered(hovered === i ? null : i)}
          />
        ))}
        <text x={cx} y={cy - 5} textAnchor="middle" style={{ fontSize: '17px', fontWeight: 700, fill: 'var(--text)' }}>
          {hov ? fmtHrs(hov.avg) : fmtHrs(totalWeekMinutes)}
        </text>
        <text x={cx} y={cy + 13} textAnchor="middle" style={{ fontSize: '10px', fill: 'var(--muted)' }}>
          {hov ? hov.title.slice(0, 11) : 'esta semana'}
        </text>
      </svg>
      <div className="donut-legend">
        {slices.map((s, i) => (
          <div key={i}
            className={`donut-legend-row${hovered === i ? ' donut-legend-row--on' : ''}`}
            onMouseEnter={() => setHovered(i)}
            onMouseLeave={() => setHovered(null)}
          >
            <span className="donut-legend-dot" style={{ background: s.color }} />
            <span className="donut-legend-title">{s.title}</span>
            <span className="donut-legend-val">{fmtHrs(s.avg)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}










  function renderTerminos(onBack = null) {
    return (
      <section className="panel workspace-panel">
        <div className="section-title">
          <h2>Términos y Condiciones</h2>
          <button type="button" onClick={() => onBack ? onBack() : setActiveView('dashboard')} style={{border:"1px solid var(--line)",background:"#fff",borderRadius:"8px",padding:"8px 16px",cursor:"pointer",fontSize:"13px",fontWeight:700}}>← Volver</button>
        </div>
        <div className="card" style={{maxWidth:"900px",margin:"0 auto",padding:"32px"}}>
          <p style={{fontSize:"13px",color:"var(--muted)",marginBottom:"24px"}}>Última actualización: 22 de agosto de 2026</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>1. Aceptación de los Términos</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Al crear una cuenta, activar una prueba gratuita o contratar cualquier plan en Mamá CEO App, aceptas estos Términos y Condiciones, la Política de Privacidad y el Descargo de Responsabilidad de UMP S.A.S. Si no estás de acuerdo, no debes usar la aplicación.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>2. Descripción del Servicio</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Mamá CEO App es una plataforma digital de gestión integral diseñada para mamás emprendedoras. UMP S.A.S es una empresa 100% digital; todos los servicios se prestan de forma remota y la atención al cliente se realiza exclusivamente a distancia (correo electrónico y WhatsApp).</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>3. Registro y Cuenta de Usuario</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Para utilizar Mamá CEO App debes crear una cuenta con información precisa y completa. Eres responsable de mantener la confidencialidad de tu contraseña y de todas las actividades bajo tu cuenta. Al registrarte puedes proporcionar voluntariamente tu número de WhatsApp para recibir seguimiento personalizado durante tu prueba gratuita.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>4. Período de Prueba Gratuita</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Al crear tu cuenta recibes acceso gratuito a Mamá CEO App durante siete (7) días calendario, una sola vez por persona (por correo electrónico). No se requiere tarjeta de crédito ni se realiza ningún cobro durante este período. Al vencer la prueba, el uso de la app queda suspendido hasta que actives un plan de pago; tu información se conserva y puedes exportarla o eliminar tu cuenta cuando quieras. No se hacen cargos automáticos al finalizar la prueba.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>5. Conductas Prohibidas</h3>
          <p style={{lineHeight:1.7,marginBottom:"8px"}}>Mamá CEO App es una herramienta de organización y gestión empresarial. Las siguientes conductas están expresamente prohibidas:</p>
          <ul style={{lineHeight:1.7,marginBottom:"16px",paddingLeft:"24px"}}>
            <li>Usar la aplicación de manera que viole leyes locales, nacionales o internacionales</li>
            <li>Intentar acceder sin autorización a otras cuentas, sistemas o redes conectadas al servicio</li>
            <li>Interferir o interrumpir los servidores o la infraestructura del servicio</li>
            <li>Transmitir virus, malware o cualquier código malicioso</li>
            <li>Usar la aplicación para fines comerciales distintos a los que la herramienta ofrece</li>
          </ul>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>6. Propiedad Intelectual</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Todo el contenido, características y funcionalidad de Mamá CEO App son propiedad exclusiva de UMP S.A.S, protegidos por la Ley 23 de 1982 y demás normas colombianas de propiedad intelectual.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>7. Privacidad y Protección de Datos</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>El tratamiento de tus datos personales se rige por nuestra Política de Privacidad y la Ley 1581 de 2012, el Decreto 1377 de 2013 y demás normas colombianas aplicables. Al usar Mamá CEO App aceptas dicho tratamiento.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>8. Uso de Inteligencia Artificial</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Algunas funcionalidades de Mamá CEO App y los canales de atención de UMP S.A.S utilizan agentes de inteligencia artificial (IA) para orientar a las usuarias y personalizar la experiencia. Estas herramientas son automatizadas y tienen carácter orientativo; no reemplazan el criterio profesional humano. Las conversaciones con agentes de IA pueden almacenarse para mejorar el servicio, conforme a la Política de Privacidad.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>9. Grupos de Soporte y Comunidad por WhatsApp</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>UMP S.A.S administra grupos privados de WhatsApp para clientas activas de sus programas y aplicaciones. Estos grupos tienen como finalidad brindar soporte, acompañamiento y seguimiento del servicio adquirido — no son grupos de publicidad ni de terceros.</p>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>La participación es voluntaria. Al aceptar la invitación o al unirse al grupo, aceptas: (a) ser añadida a un grupo de WhatsApp administrado por UMP S.A.S; (b) recibir mensajes de soporte y seguimiento del servicio; (c) que tu número sea visible para la administradora del grupo. Puedes abandonar el grupo en cualquier momento desde WhatsApp.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>10. Suscripciones, Pagos y Facturación</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Mamá CEO App ofrece diferentes planes de suscripción. Los precios se especifican claramente antes de la compra. Las suscripciones con renovación automática pueden cancelarse antes de la fecha de renovación para evitar el cobro del siguiente período.</p>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>UMP S.A.S factura electrónicamente en pesos colombianos (COP) conforme a la regulación colombiana vigente. Para clientes en el exterior, el equivalente en dólares se indica en las observaciones del documento fiscal. Cuando el pago se procesa a través de Hotmart, esta plataforma actúa como intermediaria (marketplace) y gestiona los impuestos aplicables en el país del comprador; UMP S.A.S emite la factura en Colombia conforme a la normativa local.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>11. Cancelación y Reembolsos</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Derecho de retracto (Ley 1480 de 2011, Art. 47): en contratos celebrados a distancia tienes derecho a retractarte dentro de los cinco (5) días hábiles siguientes a la fecha de pago, comunicándolo expresamente a ayuda@umpacademy.co. El reembolso se realiza dentro de los treinta (30) días siguientes por el mismo método de pago. El retracto no aplica cuando has comenzado a consumir el contenido digital con conocimiento de que perdías dicho derecho. Fuera de ese plazo, los pagos ya procesados no son reembolsables. Puedes cancelar futuras renovaciones desde la configuración de tu cuenta.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>12. Limitación de Responsabilidad</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Mamá CEO App se proporciona "tal cual". No garantizamos que el servicio será ininterrumpido o libre de errores. UMP S.A.S no será responsable por daños indirectos, incidentales o consecuentes derivados del uso de la aplicación.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>13. Modificaciones del Servicio y Términos</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Nos reservamos el derecho de modificar el servicio o estos Términos. Cambios sustanciales serán notificados al correo registrado con al menos 10 días de anticipación. El uso continuado del servicio tras la notificación constituye aceptación.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>14. Ley Aplicable y Jurisdicción</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Estos Términos se rigen por las leyes de la República de Colombia. Cualquier disputa será sometida a los tribunales competentes de Bogotá D.C., salvo acuerdo de las partes de acudir a mecanismos alternativos de resolución de conflictos.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>15. Herramienta de Análisis de Estilo Visual</h3>
          <p style={{lineHeight:1.7,marginBottom:"8px"}}>Mamá CEO App ofrece una función que permite analizar el estilo visual de edición de un video de referencia mediante inteligencia artificial. Al usar esta función, aceptas lo siguiente:</p>
          <ul style={{lineHeight:1.7,marginBottom:"16px",paddingLeft:"24px"}}>
            <li><strong>Responsabilidad sobre el contenido cargado:</strong> Eres la única responsable de contar con los permisos, licencias o derechos necesarios sobre cualquier archivo de video que cargues para análisis. UMP S.A.S no se hace responsable por el uso de material de terceros sin autorización.</li>
            <li><strong>No se almacenan videos de referencia:</strong> Los archivos de video que subas para análisis de estilo son procesados en memoria y no son almacenados, distribuidos ni conservados en nuestros servidores. Los fotogramas extraídos se envían cifrados a nuestro servicio de IA y se descartan una vez finalizado el análisis.</li>
            <li><strong>Análisis de patrones estéticos, no de contenido:</strong> La herramienta detecta únicamente elementos abstractos de estilo visual —como paleta de color, ritmo de edición, tipo de transiciones y uso de desenfoque— que no están protegidos por derechos de autor. No se reproduce, copia ni redistribuye ningún fragmento del video original.</li>
            <li><strong>Uso legítimo:</strong> Esta función está diseñada para inspiración creativa y aprendizaje. No debes usarla para infringir derechos de propiedad intelectual, vulnerar la privacidad de terceros ni para cualquier fin que contravenga las leyes aplicables.</li>
          </ul>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>15. Contacto</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Mamá CEO App es una extensión de la marca <strong>Una Mamá con Propósito</strong>, operada por UMP S.A.S. Empresa 100% digital — atención exclusivamente a distancia.</p>
          <p style={{lineHeight:1.7,marginBottom:"4px"}}>Sitio de la marca madre: <strong>unamamaconproposito.co</strong></p>
          <p style={{lineHeight:1.7,marginBottom:"4px"}}>Email: ayuda@umpacademy.co</p>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>WhatsApp: +57 315 228 4352</p>
        </div>
      </section>
    );
  }

  function renderPrivacidad(onBack = null) {
    return (
      <section className="panel workspace-panel">
        <div className="section-title">
          <h2>Política de Privacidad</h2>
          <button type="button" onClick={() => onBack ? onBack() : setActiveView('dashboard')} style={{border:"1px solid var(--line)",background:"#fff",borderRadius:"8px",padding:"8px 16px",cursor:"pointer",fontSize:"13px",fontWeight:700}}>← Volver</button>
        </div>
        <div className="card" style={{maxWidth:"900px",margin:"0 auto",padding:"32px"}}>
          <p style={{fontSize:"13px",color:"var(--muted)",marginBottom:"24px"}}>Última actualización: 22 de agosto de 2026</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>1. Responsable del tratamiento</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Una Mamá con Propósito S.A.S («UMP S.A.S»), empresa colombiana con domicilio en Bogotá D.C., es responsable del tratamiento de los datos personales recopilados en Mamá CEO App. UMP S.A.S opera la marca madre <strong>Una Mamá con Propósito</strong> (unamamaconproposito.co) y sus aplicaciones asociadas. Somos una empresa 100% digital — atención exclusivamente a distancia. Contacto: ayuda@umpacademy.co · +57 315 228 4352. Esta política se rige por la Ley 1581 de 2012 y el Decreto 1377 de 2013.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>2. Información que Recopilamos</h3>
          <p style={{lineHeight:1.7,marginBottom:"8px"}}>Recopilamos la siguiente información cuando usas Mamá CEO App:</p>
          <ul style={{lineHeight:1.7,marginBottom:"16px",paddingLeft:"24px"}}>
            <li><strong>Información de cuenta:</strong> Nombre, correo electrónico, contraseña (cifrada), número de WhatsApp (opcional, provisto voluntariamente para seguimiento de prueba gratuita y soporte)</li>
            <li><strong>Información de perfil y negocio:</strong> Nombre del negocio, tipo, etapa empresarial, metas financieras</li>
            <li><strong>Datos de uso:</strong> Movimientos financieros, clientes, contenido, tareas del hogar y objetivos personales ingresados voluntariamente por ti</li>
            <li><strong>Información familiar:</strong> Nombres o apodos de hijos/miembros del hogar y horarios que registres para tu organización personal — solo se muestran a ti dentro de la app</li>
            <li><strong>Información técnica:</strong> IP, tipo de navegador, sistema operativo, identificadores de dispositivo</li>
            <li><strong>Cookies:</strong> Usamos cookies para mantener tu sesión activa y mejorar tu experiencia</li>
          </ul>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>3. Finalidad del tratamiento</h3>
          <p style={{lineHeight:1.7,marginBottom:"8px"}}>Utilizamos tu información personal para:</p>
          <ul style={{lineHeight:1.7,marginBottom:"16px",paddingLeft:"24px"}}>
            <li>Proporcionar, mantener y mejorar Mamá CEO App</li>
            <li>Crear y gestionar tu cuenta, incluyendo el período de prueba gratuita</li>
            <li>Hacer seguimiento personalizado a tu período de prueba (usando WhatsApp si lo proporcionaste)</li>
            <li>Procesar transacciones y gestionar suscripciones</li>
            <li>Enviarte notificaciones importantes del servicio</li>
            <li>Brindar soporte al cliente de forma remota</li>
            <li>Analizar el uso de la aplicación para mejorar el servicio</li>
            <li>Cumplir con obligaciones legales y regulatorias colombianas</li>
          </ul>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>4. Número de WhatsApp</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>El número de WhatsApp que proporciones durante el registro se usa exclusivamente para: (a) seguimiento personalizado durante tu período de prueba gratuita; (b) notificaciones relevantes del servicio; (c) atención al cliente a tu solicitud. No lo compartiremos con terceros con fines comerciales ni lo usaremos para publicidad masiva sin tu consentimiento. Puedes solicitar su eliminación escribiendo a ayuda@umpacademy.co.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>5. Proveedores de servicios (encargados del tratamiento)</h3>
          <p style={{lineHeight:1.7,marginBottom:"8px"}}>Para operar Mamá CEO App compartimos datos con terceros que actúan como encargados del tratamiento:</p>
          <ul style={{lineHeight:1.7,marginBottom:"16px",paddingLeft:"24px"}}>
            <li><strong>Amazon Web Services (AWS):</strong> almacenamiento, autenticación (Cognito) y bases de datos</li>
            <li><strong>Hotmart:</strong> procesamiento de pagos y gestión de compradores</li>
            <li><strong>Meta (WhatsApp Business API):</strong> canal de comunicación con usuarias</li>
            <li><strong>Anthropic (Claude AI):</strong> modelo de IA usado en los asistentes de atención</li>
          </ul>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Todos están sujetos a estrictas obligaciones de confidencialidad y solo procesan datos conforme a las instrucciones de UMP S.A.S.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>6. Seguridad de los Datos</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Implementamos medidas técnicas y administrativas para proteger tu información: cifrado en tránsito y en reposo, autenticación gestionada por Amazon Cognito, controles de acceso estrictos. Sin embargo, ningún sistema es 100% seguro. La autenticación con contraseñas las gestiona AWS Cognito; UMP S.A.S no tiene acceso a tus credenciales en texto claro.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>7. Retención de Datos</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Conservamos tu información mientras tu cuenta está activa y durante el tiempo que la ley colombiana exija para efectos fiscales, contables o jurídicos. Si solicitas eliminación de tu cuenta, procesaremos la solicitud dentro de 30 días, salvo que debamos retener datos por obligaciones legales.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>8. Tus Derechos</h3>
          <p style={{lineHeight:1.7,marginBottom:"8px"}}>Conforme a la Ley 1581 de 2012 tienes derecho a:</p>
          <ul style={{lineHeight:1.7,marginBottom:"16px",paddingLeft:"24px"}}>
            <li><strong>Conocer, actualizar y rectificar</strong> tus datos personales</li>
            <li><strong>Solicitar la supresión</strong> cuando no exista obligación legal de conservarlos</li>
            <li><strong>Revocar el consentimiento</strong> otorgado para el tratamiento</li>
            <li><strong>Presentar quejas</strong> ante la Superintendencia de Industria y Comercio (SIC)</li>
          </ul>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Para ejercer estos derechos escríbenos a ayuda@umpacademy.co. Atenderemos tu solicitud en los plazos legales establecidos.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>9. Transferencias Internacionales de Datos</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Tus datos pueden ser procesados en servidores fuera de Colombia (AWS us-east-1, servidores de Anthropic y Meta). Al aceptar esta política consientes dicha transferencia conforme al Art. 26 de la Ley 1581/2012.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>10. Grupos de Soporte por WhatsApp</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>UMP S.A.S administra grupos privados de WhatsApp para clientas activas. Al aceptar la invitación, consientes ser añadida al grupo, recibir mensajes de soporte y seguimiento del servicio, y que tu número sea visible para la administradora. Puedes abandonar el grupo en cualquier momento. Estos grupos no se usan para publicidad de terceros.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>11. Menores de Edad e Información Familiar</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Mamá CEO App está dirigida a mayores de 18 años: los menores de edad no pueden crear una cuenta ni usar la aplicación directamente, y no recopilamos información personal proporcionada directamente por un menor. Sin embargo, como parte de las funciones de organización familiar, la titular de la cuenta (una persona adulta) puede registrar voluntariamente información sobre sus hijos u otros menores a su cargo — por ejemplo nombres o apodos y horarios de actividades — con el único fin de organizar su hogar. Esta información es ingresada, controlada y puede ser eliminada en cualquier momento por la titular de la cuenta, se almacena con las mismas medidas de seguridad que el resto de tu información y no se usa para ningún fin distinto a mostrártela a ti dentro de la aplicación. Si eres la titular de una cuenta y deseas eliminar la información de tus hijos o de tu cuenta completa, puedes hacerlo desde la aplicación o escribiéndonos a ayuda@umpacademy.co.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>12. Cambios a esta Política</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Podemos actualizar esta Política de Privacidad periódicamente. Te notificaremos sobre cambios significativos publicando la nueva Política en la aplicación y actualizará la fecha de "Última actualización" en la parte superior. Te recomendamos revisar esta Política regularmente.</p>

          <h3 style={{marginTop:"24px",marginBottom:"12px",fontSize:"18px"}}>12. Contacto</h3>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>Para preguntas sobre esta Política o para ejercer tus derechos, contáctanos. Mamá CEO App es una extensión de la marca <strong>Una Mamá con Propósito</strong> (UMP S.A.S). Empresa 100% digital — atención exclusivamente a distancia.</p>
          <p style={{lineHeight:1.7,marginBottom:"4px"}}>Marca madre: <strong>unamamaconproposito.co</strong></p>
          <p style={{lineHeight:1.7,marginBottom:"4px"}}>Email: ayuda@umpacademy.co</p>
          <p style={{lineHeight:1.7,marginBottom:"16px"}}>WhatsApp: +57 315 228 4352</p>
        </div>
      </section>
    );
  }











