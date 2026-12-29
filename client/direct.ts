import { createTable, type Command, type Message } from "../shared/table.ts";
import type { Deck, Effect, Reply, State } from "../shared/game.ts";

import { Lobby, exchange, type Invitation } from "./signals";
type Events = {
  state: (s: State) => void;
  effect: (e: Effect) => void;
  closed: (reason: string) => void;
  error: (reason: string) => void;
};
const noRoute =
  "No se pudo establecer la conexión directa. Prueben desde la misma red y vuelvan a abrir el enlace.";
function connection() {
  if (!window.isSecureContext || !window.RTCPeerConnection)
    throw Error(
      "Usa un navegador actualizado y abre la web por HTTPS o localhost.",
    );
  return new RTCPeerConnection({ iceServers: [] });
}
async function gather(pc: RTCPeerConnection) {
  await pc.setLocalDescription();
  if (pc.iceGatheringState !== "complete")
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        pc.onicegatheringstatechange = null;
        reject(Error(noRoute));
      }, 10000);
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === "complete") {
          clearTimeout(timer);
          pc.onicegatheringstatechange = null;
          resolve();
        }
      };
    });
  const sdp = pc.localDescription?.sdp;
  if (!sdp?.includes("a=candidate:")) throw Error(noRoute);
  return sdp;
}
function watch(pc: RTCPeerConnection, close: () => void) {
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "failed" || pc.connectionState === "closed")
      close();
  };
}
function send(channel: RTCDataChannel, data: unknown) {
  if (channel.readyState !== "open") return false;
  if (channel.bufferedAmount > 512 * 1024) {
    channel.close();
    return false;
  }
  try {
    channel.send(JSON.stringify(data));
    return true;
  } catch {
    channel.close();
    return false;
  }
}

export class Session {
  private events: Events;
  private table?: ReturnType<typeof createTable>;
  private peers = new Set<RTCPeerConnection>();
  private lobby?: Lobby;
  private abort = new AbortController();
  async invite() {
    if (!this.lobby) throw Error("La sala se cerró.");
    return this.lobby.link();
  }
  get localOnly() {
    return this.lobby?.local;
  }
  private remote?: RTCDataChannel;
  private round?: string;
  private card?: string;
  private state?: State;
  private stopped = false;
  private seq = 0;
  private pending = new Map<number, (result: Reply) => void>();

  constructor(events: Events) {
    this.events = events;
  }
  get hosting() {
    return !!this.table;
  }

  private receive = (message: Message) => {
    if (this.stopped) return;
    if ("closed" in message) return this.end(message.closed);
    if ("effect" in message) return this.events.effect(message.effect);
    if ("collect" in message) {
      if (this.card && this.round === message.collect)
        this.dispatch({
          type: "openCard",
          round: message.collect,
          value: this.card,
        });
      return;
    }
    const s = message.state;
    if (s.round !== this.round || s.revealed) this.card = undefined;
    this.round = s.round;
    this.state = s;
    this.render();
  };
  private render() {
    const s = this.state;
    if (!s) return;
    this.events.state(
      s.revealed
        ? s
        : {
            ...s,
            players: s.players.map((p) =>
              p.id === s.me && p.voted ? { ...p, vote: this.card } : p,
            ),
          },
    );
  }
  private local?: ReturnType<ReturnType<typeof createTable>["connect"]>;
  create(room: string, name: string, deck: Deck) {
    if (!name.trim() || name.length > 28) throw Error("Revisa tu nombre.");
    if (!window.isSecureContext || !crypto.randomUUID)
      throw Error("Abre la web por HTTPS o localhost.");
    if (!room.trim()) throw Error("Escribe el nombre de la sala.");
    this.table = createTable(room, deck);
    this.lobby = new Lobby(this.table.id, (sdp) => this.answer(sdp));
    void this.lobby.link().then((link) => {
      if (!this.stopped && this.table) history.replaceState(null, "", link);
    });
    this.local = this.table.connect(this.receive, true);
    const result = this.local.command({ type: "join", name });
    if (result.error) {
      this.lobby.close();
      this.table.stop();
      this.table = undefined;
      this.local = undefined;
      throw Error(result.error);
    }
  }
  private dispatch(command: Command, done: (res: Reply) => void = () => {}) {
    if (this.local) return done(this.local.command(command));
    const seq = ++this.seq;
    if (!this.remote || !send(this.remote, { seq, command }))
      return done({ error: "Se perdió la conexión." });
    const timer = setTimeout(() => {
      if (this.pending.delete(seq)) this.end(noRoute);
    }, 12000);
    this.pending.set(seq, (res) => {
      clearTimeout(timer);
      done(res);
    });
  }
  command(
    type: string,
    fields: Record<string, unknown> = {},
    done?: () => void,
  ) {
    const data: Command = { type, round: this.round, ...fields };
    // En votación solo viaja la presencia de carta. El valor se solicita al revelar.
    if (type === "vote") {
      const value = data.value;
      if (
        value !== null &&
        (typeof value !== "string" ||
          !(
            this.state?.deck.cards.includes(value) ||
            this.state?.deck.extras.includes(value)
          ))
      )
        return;
      data.value = value !== null;
    }
    this.dispatch(data, (res) => {
      if (res.error && type !== "leave") return this.events.error(res.error);
      if (
        type === "vote" &&
        !this.state?.revealed &&
        data.round === this.round
      ) {
        this.card = (fields.value as string) || undefined;
        this.render();
      }
      done?.();
    });
  }
  private track(pc: RTCPeerConnection) {
    this.peers.add(pc);
    return () => {
      this.peers.delete(pc);
      pc.close();
    };
  }

  private async answer(offer: string) {
    const table = this.table!;
    if (this.stopped || this.peers.size >= 60)
      throw Error("La mesa está llena.");
    const pc = connection();
    const dispose = this.track(pc);
    let opened = false;
    const expiry = setTimeout(cleanup, 25000);
    function cleanup() {
      clearTimeout(expiry);
      dispose();
    }
    pc.ondatachannel = ({ channel }) => {
      if (opened || channel.label !== "planning") {
        channel.close();
        return;
      }
      opened = true;
      clearTimeout(expiry);
      const peer = table.connect((msg) => {
        send(channel, msg);
        if ("closed" in msg) channel.close();
      });
      channel.onclose = () => {
        peer.disconnect();
        cleanup();
      };
      let joined = false;
      const wait = setTimeout(() => {
        if (!joined) channel.close();
      }, 15000);
      channel.onmessage = ({ data }) => {
        try {
          if (typeof data !== "string" || data.length > 8192) throw Error();
          const { seq, command } = JSON.parse(data);
          if (
            !Number.isSafeInteger(seq) ||
            !command ||
            typeof command.type !== "string"
          )
            throw Error();
          const reply = peer.command(command);
          send(channel, { seq, reply });
          if (reply.id) {
            joined = true;
            clearTimeout(wait);
          }
          if (command.type === "leave" && !reply.error) channel.close();
        } catch {
          channel.close();
        }
      };
    };
    try {
      await pc.setRemoteDescription({ type: "offer", sdp: offer });
      return await gather(pc);
    } catch (err) {
      cleanup();
      throw err;
    }
  }
  async join(offer: Invitation, name: string, spectator: boolean) {
    const pc = connection();
    const dispose = this.track(pc);
    const key = "poker:" + offer.room;
    const failure = () =>
      this.end(
        "Se perdió la conexión con el anfitrión. Si la sala sigue activa, abre de nuevo el mismo enlace.",
      );
    const expiry = setTimeout(() => {
      if (!this.state) this.end(noRoute);
    }, 45000);
    watch(pc, () => (this.state ? failure() : this.end(noRoute)));
    const channel = pc.createDataChannel("planning");
    this.remote = channel;
    channel.onclose = failure;
    channel.onmessage = ({ data }) => {
      try {
        if (typeof data !== "string" || data.length > 65536) throw Error();
        const message = JSON.parse(data);
        if ("seq" in message) {
          this.pending.get(message.seq)?.(message.reply);
          this.pending.delete(message.seq);
        } else this.receive(message);
      } catch {
        failure();
      }
    };
    const enter = () => {
      clearTimeout(expiry);
      let token: string | null = null;
      try {
        token = sessionStorage.getItem(key);
      } catch {}
      function joined(res: Reply) {
        try {
          if (res.token) sessionStorage.setItem(key, res.token);
        } catch {}
      }
      const fresh = () =>
        this.dispatch({ type: "join", name, spectator }, (res) =>
          res.error ? this.end(res.error) : joined(res),
        );
      if (token)
        this.dispatch({ type: "resume", token, name }, (res) =>
          res.error ? fresh() : joined(res),
        );
      else fresh();
    };
    if (channel.readyState === "open") enter();
    else channel.onopen = enter;
    try {
      const sdp = await gather(pc);
      const answer = await exchange(offer, sdp, this.abort.signal);
      await pc.setRemoteDescription({ type: "answer", sdp: answer });
    } catch (err) {
      clearTimeout(expiry);
      dispose();
      this.end((err as Error).message || noRoute);
    }
  }
  end(reason?: string) {
    if (this.stopped) return;
    this.stopped = true;
    this.table?.stop();
    for (const pc of this.peers) pc.close();
    this.peers.clear();
    this.abort.abort();
    this.lobby?.close();
    this.pending.clear();
    this.card = undefined;
    if (reason) this.events.closed(reason);
  }
}
