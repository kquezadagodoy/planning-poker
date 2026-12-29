import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createTable, limits, type Message } from "./table.ts";
import {
  decks,
  special,
  makeDeck,
  stats,
  consensus,
  type State,
  type Effect,
  type Reply,
  type Player,
} from "./game.ts";

const deck = makeDeck("Fibonacci modificada", "", Object.keys(special));
async function setup(t: TestContext) {
  const game = createTable("Equipo", deck, { ...limits, spin: 50 });
  t.after(game.stop);
  function client(local = false) {
    let state: State;
    let card: string | undefined;
    const effects: Effect[] = [];
    const messages: Message[] = [];
    let closed = "";
    const socket = game.connect((message) => {
      messages.push(message);
      if ("state" in message) {
        state = message.state;
        if (state.revealed) card = undefined;
      }
      if ("effect" in message) effects.push(message.effect);
      if ("closed" in message) closed = message.closed;
      if ("collect" in message)
        socket.command({
          type: "openCard",
          value: card,
          round: message.collect,
        });
    }, local);
    function request(type: string, fields: Record<string, unknown> = {}) {
      const data = { type, round: state?.round, ...fields };
      if (type === "vote") {
        if (
          fields.value !== null &&
          ![...state.deck.cards, ...state.deck.extras].includes(
            String(fields.value),
          )
        )
          return { error: "Inválida" };
        Object.assign(data, { value: fields.value !== null });
      }
      const reply = socket.command(data);
      if (type === "vote" && !reply.error)
        card = (fields.value as string) || undefined;
      return reply;
    }
    function run(type: string, fields: Record<string, unknown> = {}) {
      const reply = request(type, fields);
      assert.equal(reply.error, undefined, type + " · " + reply.error);
      return reply;
    }
    function deny(type: string, fields: Record<string, unknown> = {}) {
      assert.ok(request(type, fields).error, type);
    }
    return {
      socket,
      run,
      deny,
      effects,
      messages,
      get state() {
        return state!;
      },
      get closed() {
        return closed;
      },
    };
  }
  const host = client(true);
  const { token } = host.run("join", { name: "Ana" });
  function join(spectator = false) {
    const guest = client();
    const credentials = guest.run("join", { name: "Ana", spectator });
    return { ...credentials, guest };
  }
  return { host, client, token, join, ...game };
}
test("cada emisor puede volver a lanzar después de un segundo", async (t) => {
  const { host, join } = await setup(t);
  const { guest } = await join();
  const tomato = { value: 2, target: guest.state.me };
  await host.run("interact", tomato);
  await host.deny("interact", { ...tomato, value: 1 });
  await guest.run("interact", { value: 0, target: host.state.me });
  await new Promise((resolve) => setTimeout(resolve, 1010));
  await host.run("interact", { ...tomato, value: 1 });
  assert.deepEqual(
    host.effects.map((e) => e.index),
    [2, 0, 1],
  );
});

test("mazos ordenados, resultados numéricos, empates y especiales", () => {
  for (const key of Object.keys(decks))
    assert.ok(makeDeck(key, "M,S,L", []).cards.length);
  assert.throws(() => makeDeck("Personalizado", "M,M", []));
  const players = (...cards: string[]) =>
    cards.map(
      (vote) => ({ vote, connected: true, spectator: false }) as Player,
    );
  const r = stats(players("0", "½", "3", "5", "?"), deck);
  assert.deepEqual(r.summary, {
    Promedio: 2.125,
    Mediana: 1.75,
    Mínimo: 0,
    Máximo: 5,
  });
  assert.deepEqual(r.mode, ["0", "½", "3", "5"]);
  assert.equal(r.match, 25);
  assert.equal(r.specials[0].count, 1);
  assert.equal(
    stats(players("M", "L"), makeDeck("Personalizado", "M,L", [])).summary,
    undefined,
  );
  assert.equal(consensus(players("?", "?"), deck), undefined);
  assert.equal(consensus(players("3", "3", ""), deck), undefined);
  assert.equal(consensus(players("0", "0"), deck), "0");
});

test("voto privado, cambios, retiro, permisos y mensajes de rondas anteriores", async (t) => {
  const { host, join, token } = await setup(t);
  const { guest } = await join();
  const { guest: observer } = await join(true);
  const round = guest.state.round;
  await observer.deny("vote", { value: "8" });
  await guest.deny("vote", { value: "987" });
  for (const type of [
    "reveal",
    "reset",
    "settings",
    "transfer",
    "kick",
    "deck",
    "spin",
  ])
    await guest.deny(type, {
      target: host.state.me,
      deck,
      value: false,
      owner: true,
    });
  await guest.run("vote", { value: "8" });
  await guest.run("vote", { value: null });
  assert.equal(
    guest.state.players.find((x) => x.id === guest.state.me)?.voted,
    false,
  );
  await guest.run("vote", { value: "5" });
  await host.run("vote", { value: "3" });
  for (const p of [host, guest, observer]) {
    await p.run("rename", { value: "Ana" });
    assert(!JSON.stringify(p.state).includes(token!));
    assert(
      p.state.players
        .filter((x) => x.id !== p.state.me)
        .every((x) => !("vote" in x)),
    );
  }
  await host.deny("deck", { deck });
  await host.run("reveal");
  await host.deny("reveal");
  await guest.deny("vote", { value: null });
  assert.equal(
    host.state.players.find((x) => x.id === guest.state.me)?.vote,
    "5",
  );
  assert.equal(host.effects.length, 0);
  await host.run("reset");
  await host.deny("reset");
  await guest.deny("vote", { round, value: "8" });
  assert(host.state.players.every((p) => !p.voted));
});

test("eventos sincronizados, límites, consenso y ruleta", async (t) => {
  const { host, join } = await setup(t);
  const { guest } = await join();
  const { guest: observer } = await join(true);
  const action = { value: 0, target: guest.state.me };
  await host.run("interact", action);
  await host.deny("interact", action);
  await observer.deny("interact", action);
  await host.run("settings", { value: false });
  await guest.deny("interact", { ...action, target: host.state.me });
  await guest.run("vote", { value: "3" });
  await host.run("vote", { value: "3" });
  await host.run("reveal");
  await host.deny("reveal");
  await host.run("spin");
  await host.deny("spin");
  await observer.run("rename", { value: "Eva" });
  assert.deepEqual(
    host.effects.map((e) => e.kind),
    ["interact", "consensus", "spin"],
  );
  assert.deepEqual(observer.effects, host.effects);
  assert.equal(observer.state.winner, host.state.winner);
  assert.ok([host.state.me, guest.state.me].includes(observer.state.winner!));
  await guest.run("leave");
  assert.equal(host.state.consensus, "3");
  await host.run("reset");
  assert.equal(host.state.winner, undefined);
});

test("la mesa no recibe la carta antes de revelar y descarta aperturas fuera de fase", async (t) => {
  const { host, join } = await setup(t);
  const { guest } = join();
  const round = guest.state.round;
  await guest.run("vote", { value: "13" });
  assert.equal(
    host.messages.some((x) => JSON.stringify(x).includes('"vote":"13"')),
    false,
  );
  assert.ok(
    guest.socket.command({ type: "openCard", round, value: "13" }).error,
  );
  assert.ok(guest.socket.command({ type: "vote", round, value: "13" }).error);
  await host.run("reveal");
  assert.equal(host.state.players[1].vote, "13");
});
test("reconexión, expulsión, moderación y cierre de la pestaña anfitriona", async (t) => {
  const { host, client, join, clean } = await setup(t);
  const { guest, token } = join();
  const { guest: next } = join();
  const id = guest.state.me;
  guest.socket.disconnect();
  const back = client();
  await back.run("resume", { token, name: "Valentina" });
  assert.equal(host.state.players.find((p) => p.id === id)?.name, "Valentina");
  assert.equal(back.state.me, id);
  await host.run("transfer", { target: next.state.me });
  await host.deny("reveal");
  await next.deny("kick", { target: host.state.me });
  await next.run("kick", { target: id });
  await back.deny("resume", { token });
  next.socket.disconnect();
  clean(Date.now() + limits.grace + 1);
  assert.equal(host.state.owner, host.state.me);
  const { guest: last } = join();
  host.socket.disconnect();
  assert.match(last.closed, /cerró/);
});
test("expira una sala inactiva incluso con conexión abierta", async (t) => {
  const { host, clean } = await setup(t);
  clean(Date.now() + limits.idle + 1);
  assert.ok(host.closed);
});

test("los invitados entran de inmediato y pueden observar antes de votar", async (t) => {
  const { host, join } = await setup(t);
  const { guest } = await join();
  const me = () => host.state.players.find((p) => p.id === guest.state.me)!;
  assert.ok(me().connected);
  assert.equal(me().spectator, false);
  await guest.run("spectator", { value: true });
  assert.equal(me().spectator, true);
  await guest.deny("vote", { value: "5" });
  await guest.run("spectator", { value: false });
  await guest.run("vote", { value: "5" });
  await guest.deny("spectator", { value: true });
  assert.ok(me().voted);
});

test("la sala rechaza los nombres vacíos antes de añadir un invitado", async (t) => {
  const { host, client } = await setup(t);
  const guest = client();
  for (const name of ["", "   ", "a".repeat(29)]) {
    await guest.deny("join", { name });
    assert.equal(host.state.players.length, 1);
  }
  await guest.run("join", { name: "  Camila  " });
  assert.equal(host.state.players[1].name, "Camila");
});
