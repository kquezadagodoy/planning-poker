import { Invite } from "./Invite";
import type { Session } from "./direct";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  UsersRound,
  Link2,
  Settings,
  Eye,
  RotateCcw,
  Crown,
  Dices,
  LogOut,
  X,
  Check,
  Copy,
  Pencil,
  CircleCheck,
  ChevronDown,
} from "lucide-react";
import {
  actions,
  stats,
  special,
  type State,
  type Effect,
  type Player,
} from "../shared/game.ts";
import { DeckFields, readForm } from "./DeckFields";
import { Effects, enableSound, icons } from "./effects";
import "./room.css";

type Send = (
  type: string,
  fields?: Record<string, unknown>,
  done?: () => void,
) => void;
type Props = {
  session: Session;
  state: State;
  send: Send;
  effects: Effect[];
  notify: (s: string) => void;
};

function Modal({
  children,
  close,
  title,
}: {
  children: ReactNode;
  close: () => void;
  title: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="stack">
        <div className="row">
          <h2>{title}</h2>
          <button aria-label="Cerrar" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function Results({ state: s }: { state: State }) {
  const { distribution, specials, mode, match, summary } = stats(
    s.players,
    s.deck,
  );
  return (
    <section className="panel results">
      <h2>Resultados</h2>
      <div className="metrics">
        <span>
          Moda<b>{mode.join(", ") || "—"}</b>
        </span>
        <span>
          Coincidencia<b>{mode.length ? match + " %" : "—"}</b>
        </span>
        {summary &&
          Object.entries(summary).map(([key, n]) => (
            <span key={key}>
              {key}
              <b>{n.toLocaleString("es", { maximumFractionDigits: 2 })}</b>
            </span>
          ))}
      </div>
      {distribution.map(({ card, count }) => (
        <div className="bar" key={card}>
          <b>{card}</b>
          <meter
            min="0"
            max={
              s.players.filter(
                (p) =>
                  p.voted && !p.spectator && s.deck.cards.includes(p.vote!),
              ).length
            }
            value={count}
          />
          {count}
        </div>
      ))}
      {!!specials.length && (
        <p>
          Especiales ·{" "}
          {specials.map(({ card, count }) => card + " × " + count).join(" · ")}
        </p>
      )}
    </section>
  );
}
function avatar(p: Player) {
  return (
    <span
      className="avatar"
      style={{
        background: ["#004092", "#007e72", "#ab5110", "#64449d", "#05758b"][
          parseInt(p.id[0], 16) % 5
        ],
      }}
    >
      {p.name
        .split(/\s+/)
        .slice(0, 2)
        .map((x) => Array.from(x)[0])
        .join("")
        .toUpperCase()}
    </span>
  );
}
export function Room({ session, state: s, send, effects, notify }: Props) {
  const [modal, open] = useState("");
  const [sound, audio] = useState(false);
  const [motion, reduce] = useState(
    matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [animate, toggle] = useState(true);
  const [cursor, rotate] = useState(0);
  const me = s.players.find((p) => p.id === s.me)!;
  const owner = s.owner === s.me;
  const target = s.players.find((p) => p.id === modal);
  const voters = s.players.filter((p) => !p.spectator && p.connected);
  const pending = voters.filter((p) => !p.voted);
  const candidates = voters.filter((p) => p.voted);
  const votes = s.players.filter((p) => p.voted);
  const winner = s.players.find((p) => p.id === s.winner);
  const spinning =
    s.spinning && animate && !motion && effects.some((x) => x.kind === "spin");
  useEffect(() => {
    if (!spinning) return;
    const t = setInterval(() => rotate((n) => n + 1), 105);
    return () => clearInterval(t);
  }, [spinning]);
  const chosen =
    spinning && candidates.length
      ? candidates[cursor % candidates.length]
      : winner;
  const close = () => open("");
  function reveal() {
    if (
      pending.length &&
      !confirm(
        "Falta el voto de " +
          pending.map((p) => p.name).join(", ") +
          ". ¿Revelar de todos modos?",
      )
    )
      return;
    send("reveal");
  }
  const compact = s.players.length > 6;
  return (
    <main className={"room" + (motion ? " reduce" : "")}>
      <header>
        <div className="brand">
          <img src="./icon.svg" alt="" />
          Planning Poker
        </div>
        <div className="tools">
          {session.hosting && (
            <button onClick={() => open("invite")}>
              <Link2 />
              Invitar
            </button>
          )}
          <button title="Configuración" onClick={() => open("settings")}>
            <Settings />
          </button>
          <button
            title={session.hosting ? "Cerrar sala" : "Salir de la sala"}
            onClick={() => {
              if (
                confirm(
                  session.hosting
                    ? "¿Cerrar la sala para todo el equipo?"
                    : "¿Salir de la sala?",
                )
              )
                send("leave");
            }}
          >
            <LogOut />
          </button>
        </div>
      </header>
      <div className="workspace">
        <div className="row heading">
          <h1>{s.name}</h1>
          <span>
            <UsersRound />
            {s.players.filter((p) => p.connected).length} en línea
          </span>
        </div>
        {!me.host && (
          <div className="guest-profile">
            <label>
              Tu nombre
              <input
                key={me.name}
                name="name"
                autoComplete="off"
                maxLength={28}
                defaultValue={me.name}
                placeholder={me.name}
                aria-label="Tu nombre"
                onBlur={(e) => {
                  const name = e.currentTarget.value.trim();
                  if (name && name !== me.name) send("rename", { value: name });
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={me.spectator}
                disabled={s.revealed || me.voted}
                onChange={(e) => send("spectator", { value: e.target.checked })}
              />
              Solo observar
            </label>
          </div>
        )}
        <section className={"board" + (compact ? " large" : "")}>
          <div className={s.consensus ? "table consensus" : "table"}>
            <small>
              {s.revealed ? "Resultados de la ronda" : "Votación en curso"}
            </small>
            <strong aria-live="polite">
              {s.consensus
                ? "¡Consenso total! " + s.consensus
                : candidates.length + " de " + voters.length + " votos"}
            </strong>
            {owner && (
              <button
                className="primary"
                disabled={!s.revealed && !votes.length}
                onClick={() => (s.revealed ? send("reset") : reveal())}
              >
                {s.revealed ? (
                  <>
                    <RotateCcw />
                    Nueva ronda
                  </>
                ) : (
                  <>
                    <Eye />
                    Revelar votos
                  </>
                )}
              </button>
            )}
            {!owner && !s.revealed && <small>Esperando a quien modera</small>}
            {s.revealed && owner && (
              <button
                className="spin"
                disabled={s.spinning || !candidates.length}
                onClick={() => send("spin")}
              >
                <Dices />
                {s.spinning
                  ? "Girando…"
                  : winner
                    ? "Volver a girar"
                    : "Girar ruleta"}
              </button>
            )}
            {s.revealed && !candidates.length && (
              <small>No hay votantes conectados para girar.</small>
            )}
          </div>
          <div className="seats">
            {s.players.map((p, i) => {
              const self = p.id === s.me;
              const angle = (2 * Math.PI * i) / s.players.length;
              const side = Math.sin(angle);
              const top = Math.cos(angle);
              return (
                <button
                  key={p.id}
                  data-id={p.id}
                  style={{
                    left: 50 + side * 41 + "%",
                    top: 50 + top * 39 + "%",
                  }}
                  className={
                    "seat" +
                    (p.connected ? "" : " away") +
                    (p.id === chosen?.id ? " chosen" : "")
                  }
                  onClick={() => open(self ? "settings" : p.id)}
                >
                  {avatar(p)}
                  <span className="name">
                    {p.id === s.owner && <Crown />}
                    {p.name}
                    {self ? " (tú)" : ""}
                  </span>
                  <small>
                    {!p.connected
                      ? "Desconectado"
                      : p.spectator
                        ? "Espectador"
                        : p.voted
                          ? "Votó"
                          : s.revealed
                            ? "Sin voto"
                            : "Pensando…"}
                  </small>
                  {!p.spectator && (
                    <span
                      key={s.revealed ? "visible" : "hidden"}
                      className={
                        "back" +
                        (s.revealed ? " flip" : p.voted ? " ready" : "")
                      }
                    >
                      {s.revealed ? (
                        (p.vote ?? "—")
                      ) : p.voted ? (
                        <Check />
                      ) : null}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
        {chosen && (
          <div className="winner" role="status">
            {spinning ? (
              <span className="wheel" aria-hidden="true" />
            ) : (
              avatar(chosen)
            )}
            <b>{chosen.name}</b>
            {spinning ? "Girando…" : "Explica tu estimación"}
          </div>
        )}
        {s.revealed ? (
          <Results state={s} />
        ) : me.spectator ? (
          <div className="panel row">
            Estás como espectador
            {owner && (
              <button onClick={() => send("play")}>
                Participar en la votación
              </button>
            )}
          </div>
        ) : (
          <section className="panel">
            <div className="row">
              <h3>{me.vote ? "Tu voto · " + me.vote : "Elige tu carta"}</h3>
              <button className="plain" onClick={() => open("deck")}>
                {s.deck.scale}
                <ChevronDown />
              </button>
            </div>
            <div className="cards">
              {[...s.deck.cards, ...s.deck.extras].map((c) => (
                <button
                  key={c}
                  className={s.deck.extras.includes(c) ? "extra" : ""}
                  aria-pressed={me.vote === c}
                  title={
                    Object.getOwnPropertyDescriptor(special, c)?.value || c
                  }
                  onClick={() =>
                    send("vote", { value: me.vote === c ? null : c })
                  }
                >
                  {c}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
      {modal === "invite" && (
        <Modal title="Invitar a la sala" close={close}>
          <Invite session={session} />
        </Modal>
      )}
      {modal === "settings" && (
        <Modal title="Configuración" close={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(
                "rename",
                { value: new FormData(e.currentTarget).get("name") },
                close,
              );
            }}
          >
            <label>
              Tu nombre
              <input
                name="name"
                required
                maxLength={28}
                defaultValue={me.name}
              />
            </label>
            <button>Guardar nombre</button>
          </form>
          <div>
            <label className="check">
              <input
                type="checkbox"
                checked={sound}
                onChange={() => {
                  enableSound(!sound);
                  audio(!sound);
                }}
              />
              Sonidos
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={motion}
                onChange={() => reduce(!motion)}
              />
              Reducir movimiento
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={animate}
                onChange={() => toggle(!animate)}
              />
              Animaciones recreativas
            </label>
          </div>
          {owner && (
            <>
              <h3>Opciones de la sala</h3>
              <label className="check">
                <input
                  type="checkbox"
                  checked={s.interactions}
                  onChange={() => send("settings", { value: !s.interactions })}
                />
                Permitir interacciones
              </label>
              <button onClick={() => open("deck")}>Cambiar mazo</button>
            </>
          )}
        </Modal>
      )}
      {modal === "deck" && (
        <Modal title="Mazo de la sala" close={close}>
          {owner ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                try {
                  const deck = readForm(new FormData(e.currentTarget));
                  if (
                    votes.length &&
                    !confirm(
                      "El cambio descartará los votos y comenzará una ronda nueva. ¿Continuar?",
                    )
                  )
                    return;
                  send("deck", { deck, confirmed: !!votes.length }, close);
                } catch (err) {
                  notify((err as Error).message);
                }
              }}
            >
              <DeckFields deck={s.deck} />
              <button className="primary">Cambiar y reiniciar</button>
            </form>
          ) : (
            <p>{s.deck.scale} · Solo quien modera puede cambiar el mazo.</p>
          )}
        </Modal>
      )}
      {target && (
        <Modal title={target.name} close={close}>
          <p>
            {target.host
              ? "Aloja la sala"
              : target.spectator
                ? "Espectador"
                : target.id === s.owner
                  ? "Anfitrión"
                  : "Participante"}{" "}
            · {target.connected ? "En línea" : "Desconectado"}
          </p>
          {target.connected && s.interactions && !me.spectator && (
            <div className="games">
              {actions.map((x, i) => (
                <button
                  key={x}
                  onClick={() =>
                    send("interact", { value: i, target: target.id }, close)
                  }
                >
                  {icons[i]} {x}
                </button>
              ))}
            </div>
          )}
          {owner && (
            <>
              {target.connected && (
                <button
                  onClick={() =>
                    confirm(
                      "Tu pestaña seguirá conectando al equipo. ¿Pasar la moderación a " +
                        target.name +
                        "?",
                    ) && send("transfer", { target: target.id }, close)
                  }
                >
                  Pasar moderación
                </button>
              )}
              {!target.host && (
                <button
                  className="danger"
                  onClick={() =>
                    confirm("¿Expulsar a " + target.name + "?") &&
                    send("kick", { target: target.id }, close)
                  }
                >
                  Expulsar
                </button>
              )}
            </>
          )}
        </Modal>
      )}
      <Effects effects={effects} sound={sound} animate={animate && !motion} />
    </main>
  );
}
