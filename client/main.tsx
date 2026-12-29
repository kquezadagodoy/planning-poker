import { useState, useEffect, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { Session } from "./direct";
import { readInvite } from "./signals";
import { ArrowRight, DoorOpen, UserRound, LockKeyhole } from "lucide-react";
import { type State, type Effect } from "../shared/game.ts";
import { DeckFields, readForm } from "./DeckFields";
import { Room } from "./Room";
import "./style.css";

const roomId = location.hash.startsWith("#sala=");
const home = () => {
  history.replaceState(null, "", location.pathname);
  location.reload();
};
function Artwork() {
  return (
    <div className="art" aria-hidden="true">
      <div className="orbit" />
      {[3, 5, 8].map((x, i) => (
        <div className={"ace a" + i} key={x}>
          <span>
            {x}
            <i>♦</i>
          </span>
          <b>{x}</b>
          <span>
            {x}
            <i>♦</i>
          </span>
        </div>
      ))}
      {["✦", "✦", "✦", "✦", "•", "•", "•", "•"].map((x, i) => (
        <i key={i} className={"star s" + i}>
          {x}
        </i>
      ))}
    </div>
  );
}
function Welcome({
  closed,
  submit,
  busy,
}: {
  closed: string;
  submit: (e: FormEvent<HTMLFormElement>) => void;
  busy: boolean;
}) {
  return (
    <main className="welcome">
      <div className="landing">
        <section className="hero">
          <div className="stripes">
            <i />
            <i />
            <i />
          </div>
          <h1>Planning Poker</h1>
          <p>Estima en equipo, en tiempo real.</p>
          <Artwork />
        </section>
        <section className="formbox">
          {closed ? (
            <>
              <h2>Sala no disponible</h2>
              <p>{closed}</p>
              <a className="primary" href="./">
                Crear otra sala <ArrowRight />
              </a>
            </>
          ) : (
            <>
              <h2>{roomId ? "Entrar a la sala" : "Crear sala"}</h2>
              <p>
                {roomId
                  ? "Escribe tu nombre para unirte a la mesa."
                  : "Mantén esta pestaña abierta durante la sesión."}
              </p>
              <form onSubmit={submit}>
                <label>
                  Tu nombre
                  <span className="input">
                    <UserRound />
                    <input
                      name="name"
                      autoFocus={roomId}
                      required
                      maxLength={28}
                      autoComplete="off"
                      placeholder="Ej. Camila"
                    />
                  </span>
                </label>
                {!roomId && (
                  <>
                    <label>
                      Nombre de la sala
                      <span className="input">
                        <DoorOpen />
                        <input
                          name="room"
                          required
                          maxLength={60}
                          autoComplete="off"
                          placeholder="Ej. Equipo de desarrollo"
                        />
                      </span>
                    </label>
                    <DeckFields />
                  </>
                )}
                <button className="primary" disabled={busy}>
                  {roomId
                    ? busy
                      ? "Conectando…"
                      : "Entrar a la sala"
                    : "Crear sala"}
                  <ArrowRight />
                </button>
              </form>
            </>
          )}
        </section>
      </div>
      <footer>
        <LockKeyhole />
        Sin registro · Salas temporales
      </footer>
    </main>
  );
}
function App() {
  const [state, set] = useState<State>();
  const [closed, close] = useState(
    !isSecureContext
      ? "Abre la página por HTTPS o localhost para habilitar las conexiones directas."
      : "",
  );
  const [message, notify] = useState("");
  const [busy, working] = useState(false);
  const [effects, update] = useState<Effect[]>([]);
  const [session] = useState(
    () =>
      new Session({
        state: (s) => {
          set(s);
          working(false);
        },
        error: notify,
        closed: (reason) => {
          set(undefined);
          close(reason);
          working(false);
        },
        effect: (e) => {
          update((old) => [...old.slice(-11), e]);
          setTimeout(
            () => update((old) => old.filter((x) => x.id !== e.id)),
            3000,
          );
        },
      }),
  );
  useEffect(() => {
    if (roomId && isSecureContext) {
      try {
        readInvite(location.hash);
      } catch (err) {
        close((err as Error).message);
      }
    }
    const change = () => {
      if (location.hash.startsWith("#sala=") && !session.hosting)
        location.reload();
    };
    window.addEventListener("hashchange", change);
    const shutdown = () => session.end("La pestaña de la sala se cerró.");
    window.addEventListener("pagehide", shutdown);
    return () => {
      window.removeEventListener("hashchange", change);
      window.removeEventListener("pagehide", shutdown);
      session.end();
    };
  }, [session]);
  useEffect(() => {
    const timer = setTimeout(() => notify(""), 4000);
    return () => clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (!state || !session.hosting || state.players.length < 2) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [session, !!state && state.players.length > 1]);
  async function enter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name")).trim();
    if (!name || name.length > 28) return notify("Escribe tu nombre.");
    working(true);
    try {
      if (roomId) {
        await session.join(readInvite(location.hash), name, false);
      } else {
        session.create(String(form.get("room")), name, readForm(form));
      }
    } catch (err) {
      notify((err as Error).message);
      working(false);
    }
  }
  return (
    <>
      {state ? (
        <Room
          session={session}
          state={state}
          notify={notify}
          effects={effects.filter((e) => e.round === state.round)}
          send={(type, fields, done) =>
            session.command(type, fields, () => {
              if (type === "leave") {
                try {
                  sessionStorage.removeItem("poker:" + state.id);
                } catch {}
                session.end();
                home();
              }
              done?.();
            })
          }
        />
      ) : (
        <Welcome closed={closed} busy={busy} submit={enter} />
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
