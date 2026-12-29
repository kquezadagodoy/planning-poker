export type Invitation = { room: string; local: boolean };
type Request = { id: string; sdp: string };
type Answer = (offer: string) => Promise<string>;
const endpoint = new URL("./_poker", location.href);
const unavailable =
  "No se encontró la sala. Comprueba el enlace y que la pestaña anfitriona siga abierta.";
const sameBrowser =
  "Este sitio solo permite conectar pestañas del mismo navegador. Para entrar desde otro equipo hace falta habilitar la conexión interna.";
const uuid = /^[a-f0-9-]{36}$/;

export function readInvite(hash: string): Invitation {
  const parts = new URLSearchParams(hash.slice(1));
  const room = parts.get("sala");
  if (!room || !uuid.test(room)) throw Error(unavailable);
  return { room, local: parts.has("local") };
}
async function request(data: Record<string, unknown>, signal: AbortSignal) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal,
    cache: "no-store",
  });
  if (!response.ok)
    throw Error(
      response.status === 504
        ? "El anfitrión tardó en responder. Vuelve a abrir el enlace."
        : unavailable,
    );
  return response.json();
}

export class Lobby {
  private key = crypto.randomUUID();
  private abort = new AbortController();
  private channel?: BroadcastChannel;
  private mode: "local" | "team" = "team";
  private registering?: Promise<void>;
  private room: string;
  constructor(room: string, answer: Answer) {
    this.room = room;
    this.registering = this.start(answer);
  }
  get local() {
    return this.mode === "local";
  }
  async link() {
    await this.registering;
    return (
      location.origin + location.pathname +
      "#sala=" +
      this.room +
      (this.local ? "&local=1" : "")
    );
  }
  private async start(answer: Answer) {
    const { signal } = this.abort;
    const room = this.room,
      key = this.key;
    try {
      const ready = await request(
        { type: "register", room, key },
        AbortSignal.any([signal, AbortSignal.timeout(5000)]),
      );
      if (!ready.ready) throw Error(unavailable);
    } catch {
      if (signal.aborted) return;
      // Una publicación puramente estática solo puede descubrir otras pestañas del mismo perfil.
      this.mode = "local";
      if (!window.BroadcastChannel) return;
      const channel = (this.channel = new BroadcastChannel("planning:" + room));
      channel.onmessage = async ({ data }) => {
        if (
          !uuid.test(data?.id) ||
          typeof data.offer !== "string" ||
          data.offer.length > 12000
        )
          return;
        try {
          const sdp = await answer(data.offer);
          if (!signal.aborted) channel.postMessage({ id: data.id, sdp });
        } catch {}
      };
      return;
    }
    async function respond({ id, sdp }: Request) {
      const reply = await answer(sdp);
      if (!signal.aborted)
        await request({ type: "answer", room, key, id, sdp: reply }, signal);
    }
    async function listen() {
      while (!signal.aborted) {
        try {
          const { offers } = await request(
            { type: "listen", room, key },
            AbortSignal.any([signal, AbortSignal.timeout(30000)]),
          );
          for (const offer of offers) void respond(offer).catch(() => {});
        } catch {
          if (!signal.aborted) await new Promise((r) => setTimeout(r, 1800));
        }
      }
    }
    void listen();
  }
  close() {
    this.abort.abort();
    this.channel?.close();
    if (!this.local)
      void fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "stop", room: this.room, key: this.key }),
        keepalive: true,
      }).catch(() => {});
  }
}

export async function exchange(
  { room, local }: Invitation,
  sdp: string,
  signal: AbortSignal,
): Promise<string> {
  if (!local) {
    const result = await request(
      { type: "offer", room, sdp },
      AbortSignal.any([signal, AbortSignal.timeout(26000)]),
    );
    if (typeof result.sdp !== "string") throw Error(unavailable);
    return result.sdp;
  }
  const channel = new BroadcastChannel("planning:" + room);
  const id = crypto.randomUUID();
  try {
    return await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error(sameBrowser)), 12000);
      channel.onmessage = ({ data }) => {
        if (data?.id !== id || typeof data.sdp !== "string") return;
        clearTimeout(timer);
        resolve(data.sdp);
      };
      channel.postMessage({ id, offer: sdp });
    });
  } finally {
    channel.close();
  }
}
