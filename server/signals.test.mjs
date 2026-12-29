import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { signaling } from "./signals.mjs";

test(
  "un solo enlace acepta ingresos paralelos y entrega cada respuesta a su invitado",
  { timeout: 7500 },
  async (t) => {
    const route = signaling();
    const server = createServer((req, res) =>
      route(req, res, () => res.writeHead(404).end()),
    );
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const endpoint = "http://127.0.0.1:" + server.address().port + "/_poker";
    const room = randomUUID(),
      key = randomUUID();
    const post = (type, fields = {}) =>
      fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, room, ...fields }),
      });
    t.after(async () => {
      await post("stop", { key });
      server.closeAllConnections();
      server.close();
    });
    assert.equal((await post("register", { key })).status, 200);
    assert.equal((await post("listen", { key: randomUUID() })).status, 403);
    const visitors = ["Ana", "Bea", "Camila"];
    const arrivals = visitors.map((name) =>
      post("offer", { sdp: "v=0 " + name }).then((r) => r.json()),
    );
    const batch = [];
    while (batch.length < visitors.length) {
      const reply = await post("listen", { key });
      batch.push(...(await reply.json()).offers);
    }
    for (const { id, sdp } of batch.reverse()) {
      assert.equal(
        (await post("answer", { key: randomUUID(), id, sdp })).status,
        403,
      );
      assert.equal(
        (await post("answer", { key, id, sdp: sdp + " recibido" })).status,
        200,
      );
      assert.equal((await post("answer", { key, id, sdp })).status, 410);
    }
    assert.deepEqual(
      await Promise.all(arrivals),
      visitors.map((name) => ({ sdp: "v=0 " + name + " recibido" })),
    );
    const joined = post("offer", { sdp: "v=0 extra" });
    await post("listen", { key });
    await post("stop", { key });
    assert.equal((await joined).status, 410);
    assert.equal((await post("offer", { sdp: "v=0 test" })).status, 404);
  },
);
