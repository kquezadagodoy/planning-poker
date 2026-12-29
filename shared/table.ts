import {
  actions,
  consensus,
  makeDeck,
  type Deck,
  type Player,
  type State,
  type Reply,
  type Effect,
} from "./game.ts";

export const limits = {
  grace: 120000,
  idle: 86400000,
  cooldown: 1000,
  spin: 2500,
  people: 60,
};
export type Command = { type: string; round?: string; [key: string]: unknown };
export type Message =
  | { state: State }
  | { effect: Effect }
  | { closed: string }
  | { collect: string };
type Deliver = (message: Message) => void;
type Member = Player & {
  token: string;
  deliver?: Deliver;
  leftAt: number;
  lastAction: number;
};

function check(ok: unknown, message = "Acción no permitida."): asserts ok {
  if (!ok) throw Error(message);
}
function label(value: unknown, max: number) {
  check(
    typeof value === "string" &&
      value.trim() &&
      value.length <= max &&
      !/[\x00-\x1f\x7f]/.test(value),
    "Revisa el nombre.",
  );
  return value.trim();
}
function readDeck(input: unknown) {
  const d = input as Deck;
  check(
    d &&
      typeof d.scale === "string" &&
      Array.isArray(d.cards) &&
      d.cards.every((x) => typeof x === "string"),
    "Mazo inválido.",
  );
  return makeDeck(d.scale, d.cards.join(","), d.extras);
}
function uuid() {
  return crypto.randomUUID();
}

export function createTable(name: string, initial: Deck, config = limits) {
  const members = new Map<string, Member>();
  const roomName = label(name, 60);
  let deck = readDeck(initial);
  const id = uuid();
  let owner = "",
    round = uuid(),
    revealed = false,
    interactions = true,
    active = Date.now();
  let agreed: string | undefined,
    winner: string | undefined,
    until = 0;
  let stopped = false;
  let revealTimer: ReturnType<typeof setTimeout> | undefined;
  let spinTimer: ReturnType<typeof setTimeout> | undefined;
  const all = () => Array.from(members.values());
  function broadcast(message: Message) {
    for (const p of all()) p.deliver?.(message);
  }
  function effect(kind: string, from: string, target = "", index = 0) {
    broadcast({ effect: { id: uuid(), kind, from, target, round, index } });
  }
  function publish() {
    const players = all().map(
      ({ id, name, spectator, connected, voted, vote, host }) => ({
        id,
        name,
        spectator,
        connected,
        voted,
        host,
        ...(revealed ? { vote } : {}),
      }),
    );
    for (const m of all()) {
      m.deliver?.({
        state: {
          id,
          name: roomName,
          deck,
          owner,
          me: m.id,
          round,
          players,
          revealed,
          interactions,
          consensus: agreed,
          winner,
          spinning: until > Date.now(),
        },
      });
    }
  }
  function remove(m: Member, reason?: string) {
    members.delete(m.id);
    if (m.id === owner) {
      const online = all().filter((p) => p.connected);
      owner = (online.find((p) => !p.spectator) ?? online[0])?.id ?? "";
    }
    if (reason) m.deliver?.({ closed: reason });
    m.deliver = undefined;
  }
  function reset() {
    for (const p of all()) {
      p.voted = false;
      delete p.vote;
    }
    round = uuid();
    revealed = false;
    until = 0;
    winner = agreed = undefined;
    clearTimeout(spinTimer);
  }
  function finish() {
    if (!revealTimer) return;
    clearTimeout(revealTimer);
    revealTimer = undefined;
    for (const p of all()) p.voted = p.vote !== undefined;
    revealed = true;
    agreed = consensus(all(), deck);
    publish();
    if (agreed) effect("consensus", owner);
  }
  function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    clearTimeout(revealTimer);
    clearTimeout(spinTimer);
    broadcast({ closed: "El anfitrión cerró la sala." });
    members.clear();
  }
  function clean(now = Date.now()) {
    if (now - active >= config.idle) return stop();
    const expired = all().filter(
      (p) => !p.connected && now - p.leftAt >= config.grace,
    );
    for (const p of expired) remove(p);
    if (expired.length) publish();
  }
  const timer = setInterval(clean, 5000);
  function connect(deliver: Deliver, local = false) {
    let member: Member | undefined;
    let start = 0,
      requests = 0;
    function command(data: Command): Reply {
      try {
        const now = Date.now();
        check(!stopped, "La sala se cerró.");
        if (now - start >= 1000) {
          start = now;
          requests = 0;
        }
        check(++requests <= 20, "Demasiadas acciones. Espera un segundo.");
        const { type, value, target } = data;
        if (!member) {
          if (type === "resume") {
            const found = all().find((p) => p.token === data.token);
            check(
              found && !found.connected && now - found.leftAt < config.grace,
              "La sesión venció. Vuelve a ingresar.",
            );
            if (data.name !== undefined) found.name = label(data.name, 28);
            member = found;
          } else {
            check(
              type === "join" && members.size < config.people,
              "La sala está llena o el ingreso es inválido.",
            );
            member = {
              id: uuid(),
              host: local,
              token: uuid(),
              name: label(data.name, 28),
              spectator: !local && data.spectator === true,
              connected: true,
              voted: false,
              leftAt: 0,
              lastAction: 0,
            };
            members.set(member.id, member);
          }
          owner ||= member.id;
          member.connected = true;
          member.deliver = deliver;
          active = now;
          publish();
          return { id, token: member.token };
        }
        const m = member;
        check(m.deliver === deliver && members.has(m.id));
        const other =
          typeof target === "string" ? members.get(target) : undefined;
        const isOwner = m.id === owner;
        if (type === "openCard") {
          check(
            revealTimer &&
              data.round === round &&
              m.voted &&
              !m.vote &&
              typeof value === "string" &&
              (deck.cards.includes(value) || deck.extras.includes(value)),
            "Carta inválida.",
          );
          m.vote = value;
          if (!all().some((p) => p.voted && !p.vote)) finish();
          return {};
        }
        if (type === "leave") {
          if (local) stop();
          else {
            remove(m);
            publish();
          }
          return {};
        }
        check(!revealTimer, "Se están revelando las cartas.");
        if (type === "rename") m.name = label(value, 28);
        else if (type === "spectator") {
          check(
            !m.host &&
              !m.voted &&
              !revealed &&
              data.round === round &&
              typeof value === "boolean",
          );
          m.spectator = value;
        } else if (type === "play") {
          check(isOwner && m.spectator && !revealed);
          m.spectator = false;
        } else if (type === "interact") {
          check(
            !m.spectator &&
              interactions &&
              other?.connected &&
              other !== m &&
              typeof value === "number" &&
              Number.isInteger(value) &&
              actions[value],
          );
          check(
            now - m.lastAction >= config.cooldown,
            "Espera un segundo entre interacciones.",
          );
          m.lastAction = active = now;
          effect("interact", m.id, other.id, value);
          return {};
        } else if (type === "vote") {
          check(
            data.round === round && !revealed && !m.spectator,
            "Votación cerrada o sin permiso.",
          );
          check(typeof value === "boolean");
          m.voted = value;
        } else {
          check(isOwner, "Solo quien modera puede hacerlo.");
          check(data.round === round, "La ronda cambió.");
          switch (type) {
            case "transfer":
              check(other?.connected && other !== m);
              owner = other.id;
              break;
            case "kick":
              check(other && other !== m && !other.host);
              remove(other, "Te retiraron de la sala.");
              break;
            case "settings":
              check(typeof value === "boolean");
              interactions = value;
              break;
            case "deck":
              check(
                !all().some((p) => p.voted) || data.confirmed === true,
                "Confirma el cambio para descartar los votos.",
              );
              deck = readDeck(data.deck);
              reset();
              break;
            case "reveal":
              check(
                !revealed && all().some((p) => p.voted && p.connected),
                "Se necesita al menos un voto en línea.",
              );
              active = now;
              // Se cierra la votación antes de solicitar los valores a los navegadores.
              revealTimer = setTimeout(finish, 4000);
              for (const p of all())
                if (p.voted && p.connected) p.deliver?.({ collect: round });
              return {};
            case "reset":
              check(revealed);
              reset();
              break;
            case "spin": {
              const candidates = all().filter(
                (p) => p.connected && p.vote && !p.spectator,
              );
              check(
                revealed && until <= now && candidates.length,
                "Ruleta no disponible.",
              );
              const index = Math.floor(
                (crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) *
                  candidates.length,
              );
              winner = candidates[index].id;
              until = now + config.spin;
              spinTimer = setTimeout(publish, config.spin + 10);
              break;
            }
            default:
              throw Error("Acción desconocida.");
          }
        }
        active = now;
        publish();
        if (type === "spin") effect("spin", m.id);
        return {};
      } catch (e) {
        return {
          error:
            e instanceof TypeError ? "Datos inválidos." : (e as Error).message,
        };
      }
    }
    function disconnect() {
      if (!member || member.deliver !== deliver || stopped) return;
      if (local) return stop();
      member.connected = false;
      member.deliver = undefined;
      member.leftAt = Date.now();
      if (!revealed) {
        member.voted = false;
        delete member.vote;
      }
      if (revealTimer && !all().some((p) => p.voted && !p.vote))
        return finish();
      publish();
    }
    return { command, disconnect };
  }
  return { connect, stop, clean, id, name: roomName };
}
