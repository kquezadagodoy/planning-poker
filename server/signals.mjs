import { randomUUID } from "node:crypto";

// Cada solicitud de ingreso queda abierta solo hasta que el anfitrión responde.
// La aplicación y las cartas siguen viajando por WebRTC entre navegadores.
export function signaling() {
  const rooms = new Map();
  const uuid = /^[0-9a-f-]{36}$/;
  return async function signals(req, res, next) {
    if (!req.url?.split("?")[0].endsWith("/_poker")) return next();
    function reply(status, body) {
      if (res.destroyed || res.writableEnded) return;
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(body));
    }
    if (
      req.method !== "POST" ||
      req.headers["content-type"] !== "application/json" ||
      req.headers["sec-fetch-site"] === "cross-site"
    )
      return reply(403);
    try {
      let data = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        data += chunk;
        if (data.length > 24000) return reply(413);
      }
      const { type, room, key, id, sdp } = JSON.parse(data);
      if (typeof room !== "string" || !uuid.test(room)) return reply(400);
      let r = rooms.get(room);
      if (type === "register" || type === "listen" || type === "stop") {
        if (typeof key !== "string" || !uuid.test(key)) return reply(400);
        if (r && r.key !== key) return reply(403);
        if (type === "stop") {
          r?.dispose();
          return reply(200, {});
        }
        if (!r) {
          if (rooms.size >= 500) return reply(503);
          const entry = {
            key,
            waiting: new Map(),
            poll: null,
            expiry: null,
            dispose() {
              clearTimeout(entry.expiry);
              entry.poll?.(410);
              for (const pending of entry.waiting.values()) pending.finish(410);
              rooms.delete(room);
            },
          };
          r = entry;
          rooms.set(room, r);
        }
        clearTimeout(r.expiry);
        r.expiry = setTimeout(r.dispose, 90000);
        if (type === "register") return reply(200, { ready: true });
        r.poll?.(200);
        const finish = (status) => {
          clearTimeout(timer);
          if (r.poll === finish) r.poll = null;
          const offers = [];
          if (status === 200) {
            for (const [id, p] of r.waiting)
              if (!p.sent) {
                offers.push({ id, sdp: p.sdp });
                p.sent = true;
                if (offers.length === 4) break;
              }
          }
          reply(status, { offers });
        };
        const timer = setTimeout(() => finish(200), 20000);
        r.poll = finish;
        res.on("close", () => {
          if (r.poll === finish) finish(200);
        });
        if ([...r.waiting.values()].some((p) => !p.sent)) finish(200);
        return;
      }
      if (!r) return reply(404);
      if (
        typeof sdp !== "string" ||
        !sdp.startsWith("v=0") ||
        sdp.length > 12000
      )
        return reply(400);
      if (type === "offer") {
        if (r.waiting.size >= 60) return reply(429);
        const id = randomUUID();
        const finish = (status, answer) => {
          clearTimeout(timer);
          r.waiting.delete(id);
          reply(status, { sdp: answer });
        };
        const timer = setTimeout(() => finish(504), 22000);
        res.on("close", () => {
          clearTimeout(timer);
          r.waiting.delete(id);
        });
        r.waiting.set(id, { sdp, finish, sent: false });
        r.poll?.(200);
        return;
      }
      if (type === "answer" && key === r.key) {
        const pending = r.waiting.get(id);
        if (!pending) return reply(410);
        pending.finish(200, sdp);
        return reply(200, {});
      }
      reply(403);
    } catch {
      reply(400);
    }
  };
}
