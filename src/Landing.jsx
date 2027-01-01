import { useState, useEffect, useRef } from "react";
import Logo from "./Logo";
import "./Landing.css";
import "./Landing2027.css";
import { trackEvent } from "./analytics";
import { PLAN_BENEFITS, PUBLIC_PLAN_IDS } from "./data/planBenefits";

// Beneficios desde la fuente única (src/data/planBenefits.js).
const PLANS = PUBLIC_PLAN_IDS.map((id) => ({
  id,
  name: PLAN_BENEFITS[id].name,
  emoji: PLAN_BENEFITS[id].emoji,
  tagline: PLAN_BENEFITS[id].tagline,
  features: PLAN_BENEFITS[id].features,
  highlight: id === "ceo",
}));

const FAQS = [
  {
    q: "¿Es solo para mamás con negocio, o también para las que quieren organizar su casa?",
    a: "Para las dos. Si solo quieres organizar tu hogar — tareas, calendario familiar, presupuesto, bienestar — el plan Mamá es 100% para ti, sin nada de negocio de por medio. Y si además emprendes, el plan CEO suma todo lo de tu negocio (clientas, finanzas, contenido, cotizaciones) sin que tengas que usar otra app aparte para tu casa.",
  },
  {
    q: "¿Cómo elijo mi plan?",
    a: "Creas tu cuenta, eliges el plan que más se ajusta a tu etapa actual y te lleva al pago de forma segura. En cualquier momento puedes cambiarlo desde tu perfil.",
  },
  {
    q: "¿Puedo cancelar cuando quiera?",
    a: "Sí, puedes cancelar tu suscripción en cualquier momento desde tu perfil, sin penalizaciones ni complicaciones.",
  },
  {
    q: "¿Mis datos están seguros?",
    a: "Absolutamente. Tus datos se almacenan con cifrado y autenticación segura, y nunca se comparten con terceros. Cumplimos con la Ley 1581 de 2012 de protección de datos de Colombia.",
  },
  {
    q: "¿Funciona para cualquier tipo de negocio?",
    a: "Sí. Mamá CEO App funciona para servicios, productos físicos, digitales, mentoría, ventas directas, tiendas online — cualquier negocio que una mamá emprendedora tenga.",
  },
  {
    q: "¿Puedo cambiar de plan después?",
    a: "Claro. Puedes subir o bajar de plan cuando lo necesites. Si cambias a uno mayor, empiezas a disfrutar los beneficios de inmediato.",
  },
];

export default function Landing({ onLogin, onSignup, onTerminos, onPrivacidad, prices, hotmartLinks, hotmartLinksYear }) {
  const [isYearly, setIsYearly] = useState(false);
  const [openFaq, setOpenFaq] = useState(null);
  const [imgError, setImgError] = useState(false);
  const [urlCopied, setUrlCopied] = useState(false);
  const [emailInput, setEmailInput] = useState("");
  const [trm, setTrm] = useState(null);

  const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });

  // TRM oficial del día (datos.gov.co — Superfinanciera) para mostrar el precio en
  // USD real, no una conversión vieja hardcodeada. Si falla, se usan los valores
  // de respaldo fijos en PLANS (nunca se rompe el precio por un fetch fallido).
  useEffect(() => {
    fetch("https://www.datos.gov.co/resource/32sa-8pi3.json?$order=vigenciadesde%20DESC&$limit=1")
      .then((r) => r.json())
      .then((data) => {
        const v = Number(data?.[0]?.valor);
        if (Number.isFinite(v) && v > 0) setTrm(v);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    ["utm_source", "utm_medium", "utm_campaign", "utm_content"].forEach((k) => {
      const v = params.get(k);
      if (v) sessionStorage.setItem(k, v);
    });
  }, []);

  const pricingRef = useRef(null);
  useEffect(() => {
    const el = document.getElementById("precios");
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) { trackEvent("scroll_pricing"); observer.disconnect(); } },
      { threshold: 0.2 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const isIOS      = /iPad|iPhone|iPod/.test(ua);
  const isAndroid  = /Android/.test(ua);
  const isChromeIOS = isIOS && /CriOS/.test(ua);
  const isSafariIOS = isIOS && !isChromeIOS;
  const isMobileKnown = isIOS || isAndroid;

  const copyLink = () => {
    navigator.clipboard?.writeText(window.location.href).then(() => {
      setUrlCopied(true);
      setTimeout(() => setUrlCopied(false), 3000);
    });
  };

  return (
    <div className="landing">

      {/* ── NAVBAR ── */}
      <nav className="landing-nav">
        <div className="landing-nav-inner">
          <Logo width={150} className="landing-nav-logo" />
          <div className="landing-nav-actions">
            <button className="lbtn-ghost" onClick={onLogin}>Iniciar sesión</button>
            <a
              className="lbtn-wa-nav"
              href="https://wa.me/573181751966?text=Hola%21+Me+interesa+Mam%C3%A1+CEO+App+%C2%BFme+pueden+orientar%3F"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Solicitar acceso por WhatsApp"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" style={{flexShrink:0}}>
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/>
                <path d="M12 0C5.373 0 0 5.373 0 12c0 2.125.558 4.122 1.532 5.856L.057 23.882l6.198-1.625A11.938 11.938 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.818a9.794 9.794 0 01-5.001-1.374l-.358-.214-3.722.976.994-3.629-.233-.372A9.794 9.794 0 012.182 12C2.182 6.57 6.57 2.182 12 2.182S21.818 6.57 21.818 12 17.43 21.818 12 21.818z"/>
              </svg>
              <span className="lbtn-wa-nav-label">Solicitar acceso</span>
            </a>
            <button className="lbtn-primary" onClick={() => { trackEvent("cta_click", { location: "navbar" }); scrollTo("precios"); }}>Comenzar</button>
          </div>
        </div>
      </nav>

      {/* ── HERO ── */}
      <section className="landing-hero">
        <div className="landing-hero-text">
          <span className="landing-badge">✨ Organiza tu hogar y tu negocio · En un solo lugar</span>
          <h1 className="landing-h1">
            Organiza tu casa<br />y tu negocio
            <span className="landing-h1-accent"> en un solo lugar.</span>
          </h1>
          <p className="landing-hero-sub">
            Deja de sentirte abrumada entre el hogar y el negocio. Mamá CEO App te ayuda a{" "}
            <strong>organizar tu casa, vender más y cuidarte</strong> — todo desde el teléfono, sin perder el hilo de nada.
          </p>
          <div className="landing-hero-ctas">
            <button className="lbtn-hero" onClick={() => { trackEvent("cta_click", { location: "hero" }); scrollTo("precios"); }}>
              Empieza ahora
            </button>
            {onSignup && (
              <button type="button" className="landing-hero-secondary landing-hero-trial" onClick={() => { trackEvent("cta_click", { location: "hero_trial" }); onSignup(); }}>
                Pruébala 7 días gratis · sin tarjeta →
              </button>
            )}
            <a className="landing-hero-secondary" href="/clase" onClick={() => trackEvent("cta_click", { location: "hero_secondary" })}>
              ¿Prefieres verlo primero? Mira la clase gratis →
            </a>
          </div>
          <p className="landing-hero-trust">🌸 7 días gratis · sin tarjeta · 🛡️ Garantía de 7 días al pagar · Cancela cuando quieras</p>
        </div>

        <div className="m27-hero-visual" aria-hidden="true">
          <div className="m27-phone m27-phone--hero">
            <div className="m27-isla" />
            <video src={`${import.meta.env.BASE_URL}videos/mockups/hogar.mp4#t=0.1`} autoPlay muted loop playsInline preload="auto" />
          </div>
          <div className="m27-flota m27-flota--a"><b>Movimiento nuevo</b><span>Llegó solo desde el correo del banco</span></div>
          <div className="m27-flota m27-flota--b"><b>Abi</b><span>Tu semana ya está organizada</span></div>
        </div>
      </section>

      {/* ── STATS BAR ── */}
      <div className="landing-stats-bar">
        <div className="landing-container">
          <div className="landing-stats-inner">
            <div className="lstat-item">
              <span className="lstat-num">7</span>
              <span className="lstat-label">herramientas en 1 app</span>
            </div>
            <div className="lstat-divider" />
            <div className="lstat-item">
              <span className="lstat-num">+100</span>
              <span className="lstat-label">mamás en nuestra comunidad</span>
            </div>
            <div className="lstat-divider" />
            <div className="lstat-item">
              <span className="lstat-num">2</span>
              <span className="lstat-label">planes para cada etapa</span>
            </div>
            <div className="lstat-divider" />
            <div className="lstat-item">
              <span className="lstat-num">📱</span>
              <span className="lstat-label">funciona como app nativa</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── VIDEO: POR QUÉ EXISTE ── */}
      <section className="landing-section">
        <div className="landing-container">
          <h2 className="landing-h2">Por qué existe Mamá CEO</h2>
          <video src={`${import.meta.env.BASE_URL}videos/mama-ceo.mp4`} autoPlay muted loop playsInline controls preload="metadata" aria-label="Video: por qué existe Mamá CEO" style={{width:"100%",maxWidth:"520px",aspectRatio:"1 / 1",borderRadius:"24px",display:"block",margin:"0 auto",boxShadow:"0 10px 30px rgba(0,0,0,0.12)"}} />
        </div>
      </section>

      {/* ── PARA QUIÉN ── */}
      <section className="landing-section landing-forwhom">
        <div className="landing-container">
          <h2 className="landing-h2">¿Esto es para ti?</h2>
          <p className="landing-section-sub">Si te identificas con alguna de estas situaciones, Mamá CEO App es lo que necesitas.</p>
          <div className="landing-fw-grid">
            {[
              { emoji: "🏠", text: "Tu casa nunca está del todo organizada — las tareas del hogar, el mercado y los compromisos de los niños viven en tu cabeza o en chats dispersos." },
              { emoji: "📅", text: "La cita del pediatra, la reunión del colegio, el pago del recibo — todo lo manejas de memoria y con miedo a olvidar algo importante." },
              { emoji: "👩‍👧‍👦", text: "Eres mamá y emprendedora, y sientes que en ninguno de los dos roles lo estás haciendo completamente bien." },
              { emoji: "💸", text: "No sabes exactamente cuánto estás ganando ni en qué se fue el dinero a fin de mes — en el hogar ni en el negocio." },
              { emoji: "🔥", text: "Tienes un millón de tareas pendientes entre la casa y el trabajo pero no sabes por cuál empezar hoy." },
              { emoji: "😮‍💨", text: "Llegas a la noche agotada con la sensación de que corriste todo el día pero no avanzaste nada importante." },
            ].map((item, i) => (
              <div key={i} className="landing-fw-card">
                <span className="landing-fw-emoji">{item.emoji}</span>
                <p>{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FEATURES ── */}
      <section className="landing-section landing-features" id="funciones">
        <div className="landing-container">
          <h2 className="landing-h2">Todo lo que necesitas, en un solo lugar</h2>
          <p className="landing-section-sub">Diseñado especialmente para la mamá emprendedora: sin complejidad, sin apps dispersas.</p>

          <div className="landing-feat-block">
            <div className="landing-feat-label">Para tu hogar 🏠</div>
            <div className="landing-feat-grid">
              {[
                { icon: "🛒", title: "Todo el hogar organizado", desc: "Lista de compras, tareas del hogar, presupuesto familiar y recordatorios — todo en un panel claro para que no se te escape nada." },
                { icon: "📅", title: "Calendario familiar", desc: "Citas médicas, actividades de tus hijos, compromisos del hogar — organizados en un solo lugar para toda la familia." },
                { icon: "🌿", title: "Tu bienestar", desc: "Check-in emocional diario, temporizador Pomodoro y seguimiento de tus metas personales. Porque tú también importas." },
                { icon: "🔔", title: "Recordatorios que sí llegan", desc: "Notificaciones push a la hora que elijas, con tus citas y tareas de hoy — en el celular, la tablet o el computador, con o sin la app abierta." },
              ].map((f, i) => (
                <div key={i} className="landing-feat-card">
                  <span className="landing-feat-icon">{f.icon}</span>
                  <h3>{f.title}</h3>
                  <p>{f.desc}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="landing-feat-block">
            <div className="landing-feat-label">Y también para tu negocio 💼</div>
            <div className="landing-feat-grid">
              {[
                { icon: "💰", title: "Finanzas claras", desc: "Registra ingresos y gastos, sigue tus metas de venta y entiende el flujo de tu negocio de un vistazo." },
                { icon: "🤝", title: "Seguimiento de Clientas IA", desc: "Organiza tus leads de frío a cerrado y deja que la IA te sugiera el mensaje exacto de WhatsApp para retomar cada conversación." },
                { icon: "✍️", title: "Studio de contenido IA", desc: "Guiones con IA, teleprompter para grabarlos, y ReelCut para cortar silencios y sacar tus mejores Reels — todo el proceso, de la idea al video listo para publicar." },
                { icon: "🧾", title: "Cotizaciones profesionales", desc: "Sube tu logo, guarda tu catálogo de servicios con precios, y arma una cotización en PDF lista para enviar en menos de 2 minutos." },
              ].map((f, i) => (
                <div key={i} className="landing-feat-card">
                  <span className="landing-feat-icon">{f.icon}</span>
                  <h3>{f.title}</h3>
                  <p>{f.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── ASÍ SE VE POR DENTRO ── */}
      <section className="landing-section m27-dentro">
        <div className="landing-container">
          <h2 className="landing-h2">Así se ve por dentro</h2>
          <p className="landing-section-sub">Grabaciones reales de la app, tal como la vas a usar.</p>
          <div className="m27-dentro-grid">
            {[
              { src: "ideas.mp4", title: "Guiones con IA en Studio", desc: "Escribe el tema, elige la plataforma y la IA te arma el guion, o pégalo y úsalo como teleprompter." },
              { src: "hogar.mp4", title: "Tu día, de un vistazo", desc: "Agenda, menú del día y pagos próximos, todo tu hogar en una sola pantalla." },
              { src: "finanzas-hogar.mp4", title: "Finanzas de tu hogar", desc: "Ingresos, gastos y deudas del hogar, separados del negocio y siempre claros." },
              { src: "finanzas.mp4", title: "Finanzas de tu negocio", desc: "Lo que entra y sale de tu negocio, tu meta de ventas y tu ganancia real." },
            ].map((m) => (
              <div key={m.src} className="m27-dentro-item">
                <div className="m27-phone">
                  <div className="m27-isla" />
                  <video src={`${import.meta.env.BASE_URL}videos/mockups/${m.src}#t=0.1`} autoPlay muted loop playsInline preload="auto" />
                </div>
                <h3>{m.title}</h3>
                <p>{m.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── MOVIMIENTOS QUE LLEGAN SOLOS ── */}
      <section className="landing-section m27-correo">
        <div className="landing-container m27-correo-grid">
          <div className="m27-correo-texto">
            <p className="m27-etq">Finanzas en automático</p>
            <h2 className="landing-h2">Tus movimientos llegan solos desde el correo del banco</h2>
            <p>Ya no tienes que escribir cada ingreso y cada gasto. Configuras una vez que tu Gmail reenvíe los correos de tu banco a tu dirección personal de Mamá CEO, y la app lee cada correo y registra el movimiento por ti.</p>
            <ol className="m27-pasos">
              <li><b>Tu banco te escribe</b> como siempre, cada vez que compras o recibes un pago.</li>
              <li><b>Tu Gmail lo reenvía</b> a tu dirección de Mamá CEO con un filtro que configuras una sola vez.</li>
              <li><b>Mamá CEO lo registra</b> con su monto, fecha y categoría. Si el correo viene de un banco que marcaste como tuyo, se agrega solo; si no, te queda por revisar.</li>
            </ol>
          </div>
          <div className="m27-flujo" aria-hidden="true">
            <div className="m27-mail">
              <div className="m27-mail-cab"><span className="m27-g">M</span><b>Tu banco</b><small>ahora</small></div>
              <p className="m27-mail-asunto">Compra aprobada en supermercado</p>
              <p className="m27-mail-monto">$45.000</p>
            </div>
            <div className="m27-flecha"><span>Reenvío automático</span></div>
            <div className="m27-mov">
              <p className="m27-mov-t">Mis finanzas · Hogar</p>
              <div className="m27-mov-fila"><span className="m27-mov-cat">Mercado</span><b>-$45.000</b></div>
              <p className="m27-mov-ok">Agregado solo</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── HERRAMIENTAS ── */}
      <section className="landing-section m27-herr">
        <div className="landing-container">
          <h2 className="landing-h2">Herramientas dentro de Mamá CEO</h2>
          <p className="landing-section-sub">Todo lo que ya trae la app, en el mismo lugar.</p>
          <div className="m27-herr-grid">
            {[
              { t: "Studio con IA", d: "Guiones, hooks, ideas, lead magnets y lanzamientos.", p: "CEO" },
              { t: "Teleprompter", d: "Graba tus guiones sin que se te olviden.", p: "CEO" },
              { t: "ReelCut", d: "Corta silencios y saca tus mejores reels.", p: "CEO" },
              { t: "Cotizaciones en PDF", d: "Con tu logo y tu catálogo de servicios.", p: "CEO" },
              { t: "Temporizador de foco", d: "Pomodoro para trabajar por bloques.", p: "Todos" },
              { t: "Calendario", d: "Citas y compromisos de toda la familia.", p: "Todos" },
              { t: "Calculadora y reinversión", d: "Cuánto reinvertir de lo que ganas.", p: "Todos" },
              { t: "Recordatorio diario", d: "Tus citas y tareas en el celular.", p: "Todos" },
              { t: "Vision Board 2027", d: "Tu mapa de sueños del año.", p: "Todos" },
              { t: "UMP Business Plan", d: "Tu plan de negocio, guiado paso a paso.", p: "Todos" },
            ].map((h) => (
              <div key={h.t} className="m27-herr-card">
                <span className={`m27-herr-plan ${h.p === "CEO" ? "ceo" : ""}`}>{h.p === "CEO" ? "Plan CEO" : "Todos los planes"}</span>
                <b>{h.t}</b>
                <p>{h.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── TESTIMONIOS ── */}
      <section className="landing-section landing-testimonials">
        <div className="landing-container">
          <h2 className="landing-h2">Lo que están viviendo otras mamás</h2>
          <p className="landing-section-sub">Mensajes reales, directo de WhatsApp.</p>
          <div className="ltst-grid">
            {[
              { name: "Catalina R.", avatar: "👩🏽", time: "10:42 a.m.", text: "Ya no se me olvida nada 😭🙏 las citas del pediatra, el mercado, hasta lo que vamos a comer... todo me llega al celular a la hora que yo elegí. Sentí que me quité un peso de encima." },
              { name: "Juliana M.", avatar: "👩🏻", time: "8:15 p.m.", text: "El teleprompter me cambió la vida para grabar reels 🎥✨ ya no se me traba la lengua ni se me olvida el guión. Y las cotizaciones en PDF se ven súper profesionales, mis clientas lo notaron." },
              { name: "Paola S.", avatar: "👩🏼", time: "6:03 p.m.", text: "Por fin sé cuánto me queda de ganancia real cada mes 💰 y el seguimiento de clientas con la IA me dice exactamente qué mandarles por WhatsApp. He cerrado ventas que se me iban a perder." },
              { name: "Daniela V.", avatar: "👩🏽", time: "7:28 a.m.", text: "Tenía el calendario en una app, las finanzas en otra, mis clientas en el chat de WhatsApp... vivía con la cabeza llena 🤯. Ahora todo está en un solo lugar y por fin puedo respirar." },
              { name: "Marcela T.", avatar: "👩🏻", time: "1:17 p.m.", text: "Llevaba meses cobrando lo que me daba pena cobrar 😅 porque no tenía ni idea si mi precio estaba bien. Organicé mis costos en la app y ahora mando cotizaciones profesionales sin dudar." },
              { name: "Laura G.", avatar: "👩🏾", time: "9:50 p.m.", text: "Sentía que estaba fallando como mamá por estar metida en el negocio todo el día 💔. El check-in diario y tener la casa organizada ahí mismo me ayudó a poner límites reales entre las dos cosas, sin culpa." },
              { name: "Andrea P.", avatar: "👩🏼", time: "11:05 a.m.", text: "No tenía ni idea hacia dónde iba mi negocio, todo era improvisar 😩. El generador de plan de negocio y ver qué me genera más plata me hizo tener clarísimo en qué enfocarme." },
              { name: "Vanessa C.", avatar: "👩🏽", time: "4:36 p.m.", text: "Cuando mi negocio empezó a crecer, perdí el control de mis clientas — se me olvidaban conversaciones, se me cruzaban pedidos 😓. Con clientas ilimitadas y mi equipo metido en la misma app, ya no se pierde nada." },
              { name: "Natalia F.", avatar: "👩🏻", time: "5:52 p.m.", text: "Me congelaba frente a la cámara porque no sabía ni cómo empezar el video 🎬. Con Studio IA me da el gancho y la idea lista, yo solo la grabo. Ya no le tengo miedo a mostrarme." },
            ].map((t, i) => (
              <div key={i} className="ltst-card">
                <div className="ltst-header">
                  <span className="ltst-avatar">{t.avatar}</span>
                  <div className="ltst-headertext">
                    <strong>{t.name}</strong>
                    <span className="ltst-status">en línea</span>
                  </div>
                </div>
                <div className="ltst-body">
                  <div className="ltst-bubble">
                    <p>{t.text}</p>
                    <span className="ltst-meta">{t.time} <span className="ltst-check">✓✓</span></span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── TRANSFORMACIÓN ── */}
      <section className="landing-section landing-transform">
        <div className="landing-container">
          <h2 className="landing-h2">Lo que cambia cuando usas Mamá CEO</h2>
          <p className="landing-section-sub">Deja de improvisar cada día. Con Mamá CEO tienes claridad, enfoque y control.</p>
          <div className="landing-transform-grid">
            {[
              { before: "El hogar y el negocio se mezclan en tu cabeza todo el día", after: "Cada área tiene su espacio — todo separado, todo claro" },
              { before: "No sabes cuánto ganaste este mes ni en qué se fue el dinero", after: "Ves tus ingresos y gastos del hogar y negocio en tiempo real" },
              { before: "Olvidas hacer seguimiento a clientas y pierdes ventas", after: "Tu pipeline con IA te dice quién necesita atención hoy" },
              { before: "Terminas el día agotada sin claridad de avance", after: "Claridad, enfoque y progreso visible cada día" },
            ].map((t, i) => (
              <div key={i} className="landing-transform-card">
                <div className="ltc-before">
                  <span className="ltc-label">Antes</span>
                  <p>{t.before}</p>
                </div>
                <span className="ltc-arrow">→</span>
                <div className="ltc-after">
                  <span className="ltc-label">Con Mamá CEO</span>
                  <p>{t.after}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── PRICING ── */}
      <section className="landing-section landing-pricing" id="precios">
        <div className="landing-container">
          <h2 className="landing-h2">Elige tu plan</h2>
          <p className="landing-section-sub">Planes flexibles para cada etapa. Cancela cuando quieras.</p>

          <div className="landing-toggle">
            <button className={`ltoggle-btn${!isYearly ? " active" : ""}`} onClick={() => setIsYearly(false)}>
              Mensual
            </button>
            <button className={`ltoggle-btn${isYearly ? " active" : ""}`} onClick={() => setIsYearly(true)}>
              Anual <span className="ltoggle-save">Ahorra hasta 26%</span>
            </button>
          </div>

          <div className="landing-plans-grid">
            {PLANS.map((plan) => {
              const p = prices[plan.id];
              const priceLabel = isYearly ? p.copYear : p.cop;
              const copNumber  = Number(priceLabel.replace(/\D/g, ""));
              const usdLabel   = trm && copNumber
                ? `~$${Math.round(copNumber / trm).toLocaleString("en-US")}`
                : (isYearly ? p.usdYear : p.usd); // respaldo si la TRM no cargó
              const link       = isYearly ? hotmartLinksYear[plan.id] : hotmartLinks[plan.id];
              return (
                <div key={plan.id} className={`landing-plan-card${plan.highlight ? " landing-plan-featured" : ""}`}>
                  {plan.highlight && <div className="landing-plan-badge">⭐ Más completo</div>}
                  <div className="landing-plan-header">
                    <span className="landing-plan-emoji">{plan.emoji}</span>
                    <h3 className="landing-plan-name">{plan.name}</h3>
                    <p className="landing-plan-tagline">{plan.tagline}</p>
                  </div>
                  <div className="landing-plan-price">
                    <span className="lpp-amount">{priceLabel}</span>
                    <span className="lpp-period">COP / {isYearly ? "año" : "mes"}</span>
                    <span className="lpp-usd">({usdLabel} USD)</span>
                  </div>
                  <ul className="landing-plan-features">
                    {plan.features.map((f, i) => (
                      <li key={i}><span className="lplan-check">✓</span>{f}</li>
                    ))}
                  </ul>
                  <button
                    className={`landing-plan-btn${plan.highlight ? " featured" : ""}`}
                    onClick={() => { trackEvent("cta_click", { location: "pricing", plan: plan.id }); window.open(link, "_blank"); }}
                  >
                    Comenzar con este plan →
                  </button>
                </div>
              );
            })}
          </div>

          <p className="landing-guarantee-badge">🛡️ Garantía de 7 días — si no es para ti, te devolvemos tu dinero.</p>
          {onSignup && (
            <p className="landing-trial-line">
              ¿Aún no te decides?{" "}
              <button type="button" className="landing-trial-link" onClick={() => { trackEvent("cta_click", { location: "pricing_trial" }); onSignup(); }}>
                Pruébala 7 días gratis, sin tarjeta →
              </button>
            </p>
          )}

          <p className="landing-pricing-note">
            ¿Ya tienes cuenta?{" "}
            <button className="landing-link-btn" onClick={onLogin}>Inicia sesión aquí</button>
            {" "}y actualiza tu plan desde la app cuando estés lista.
          </p>
        </div>
      </section>


      {/* ── FAQ ── */}
      <section className="landing-section landing-faq">
        <div className="landing-container landing-container--narrow">
          <h2 className="landing-h2">Preguntas frecuentes</h2>
          <div className="landing-faq-list">
            {FAQS.map((faq, i) => (
              <div key={i} className={`landing-faq-item${openFaq === i ? " open" : ""}`}>
                <button className="landing-faq-q" onClick={() => setOpenFaq(openFaq === i ? null : i)}>
                  <span>{faq.q}</span>
                  <span className="landing-faq-icon">{openFaq === i ? "−" : "+"}</span>
                </button>
                {openFaq === i && <p className="landing-faq-a">{faq.a}</p>}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── REGISTRO ── */}
      <section className="landing-final-cta" id="registro">
        <div className="landing-container landing-final-cta-inner">
          <h2>¿Lista para organizar tu casa y tu negocio?</h2>
          <p>Pruébalo con total tranquilidad — si en 7 días sientes que no es para ti, te devolvemos tu dinero, sin preguntas.</p>
          <blockquote className="landing-final-quote">
            "Por fin sé cuánto me queda de ganancia real cada mes 💰 y el seguimiento de clientas con la IA me dice exactamente qué mandarles por WhatsApp. He cerrado ventas que se me iban a perder." <span>— Paola S.</span>
          </blockquote>
          <button className="lbtn-cta-white" onClick={() => { trackEvent("cta_click", { location: "final_cta" }); scrollTo("precios"); }}>
            Ver planes y comenzar
          </button>
          <p className="landing-cta-note">🛡️ Garantía de 7 días · Cancela cuando quieras · Datos seguros</p>
        </div>
      </section>

      {/* ── FOOTER ── */}
      <footer className="landing-footer">
        <div className="landing-container landing-footer-inner">
          <Logo width={130} />
          <p className="landing-footer-tagline">Organiza tu casa y tu negocio. Todo en un solo lugar.</p>
          <div className="landing-footer-links">
            <a className="landing-link-btn" href="/blog/">Blog</a>
            <span>·</span>
            <button className="landing-link-btn" onClick={onTerminos}>Términos y Condiciones</button>
            <span>·</span>
            <button className="landing-link-btn" onClick={onPrivacidad}>Política de Privacidad</button>
          </div>
          <p className="landing-footer-copy">Hecho por Una mamá con propósito® · Todos los derechos reservados UMP S.A.S 2026</p>
        </div>
      </footer>

      {/* ── BOTÓN WA FLOTANTE ── */}
      <WaFloat />

    </div>
  );
}

function WaFloat() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setVisible(true), 3500);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="lwa-wrapper">
      {visible && (
        <div className="lwa-bubble">¿Tienes dudas sobre Mamá CEO App? Escríbenos 💬</div>
      )}
      <a
        className="lwa-float"
        href="https://wa.me/573181751966?text=Hola%21+Me+interesa+Mam%C3%A1+CEO+App+%C2%BFme+pueden+orientar%3F"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Escríbenos por WhatsApp"
      >
        <svg width="28" height="28" viewBox="0 0 24 24" fill="white">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/>
          <path d="M12 0C5.373 0 0 5.373 0 12c0 2.125.558 4.122 1.532 5.856L.057 23.882l6.198-1.625A11.938 11.938 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.818a9.794 9.794 0 01-5.001-1.374l-.358-.214-3.722.976.994-3.629-.233-.372A9.794 9.794 0 012.182 12C2.182 6.57 6.57 2.182 12 2.182S21.818 6.57 21.818 12 17.43 21.818 12 21.818z"/>
        </svg>
      </a>
    </div>
  );
}
