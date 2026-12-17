import { useEffect, useState } from "react";
import { awsAuth } from "./lib/awsClient";
import RegisterGate from "./RegisterGate";
import Logo from "./Logo";
import "./VisionBoard.css";

/**
 * Mini app "Vision Board 2027" (ruta /visionboard). Pide cuenta de Mamá CEO
 * para usarla: las nuevas se registran gratis y las que ya tienen cuenta
 * inician sesión normal (RegisterGate, igual que Business Plan y Editor).
 *
 * La plantilla en sí es una página estática (public/visionboard-2027.html)
 * que se muestra en un iframe una vez hay sesión. Es un candado de
 * experiencia, no de seguridad: quien conozca la URL del archivo puede
 * abrirlo, y está bien así porque no maneja datos de la cuenta — todo se
 * guarda en el dispositivo de la usuaria.
 */
export default function VisionBoard() {
  const [status, setStatus] = useState("checking"); // "checking" | "guest" | "in"
  const [showGate, setShowGate] = useState(true);

  useEffect(() => {
    awsAuth.getSession()
      .then(({ data }) => setStatus(data?.session ? "in" : "guest"))
      .catch(() => setStatus("guest"));
  }, []);

  if (status === "checking") {
    return <div className="vb-shell vb-center"><p className="vb-muted">Cargando tu Vision Board…</p></div>;
  }

  if (status === "in") {
    return (
      <div className="vb-shell">
        <header className="vb-bar">
          <a className="vb-back" href="/">← Volver a Mamá CEO</a>
          <span className="vb-bar-title">Vision Board 2027</span>
        </header>
        <iframe className="vb-frame" src="/visionboard-2027.html" title="Vision Board 2027" allow="web-share" />
      </div>
    );
  }

  return (
    <div className="vb-shell vb-center">
      <main className="vb-intro">
        <Logo />
        <p className="vb-kicker">Mini app gratuita</p>
        <h1 className="vb-title">Mi Vision Board <span>2027</span></h1>
        <p className="vb-text">
          Escribe lo que Dios puso en tu corazón para este año: tu vida espiritual, tu llamado, tu maternidad
          y todo lo que quieres cuidar. Al final te llevas tu fondo de pantalla para el celular y el computador.
        </p>
        <button type="button" className="vb-cta" onClick={() => setShowGate(true)}>Crear mi Vision Board gratis</button>
        <p className="vb-muted">¿Ya tienes cuenta en Mamá CEO? Entra con tu mismo correo y contraseña.</p>
      </main>
      {showGate && (
        <RegisterGate
          title="Crea tu Vision Board 2027"
          subtitle="Regístrate gratis o inicia sesión con tu cuenta de Mamá CEO para empezar."
          ctaLabel="Crear cuenta gratis"
          onClose={() => setShowGate(false)}
          onSuccess={() => { setShowGate(false); setStatus("in"); }}
        />
      )}
    </div>
  );
}
