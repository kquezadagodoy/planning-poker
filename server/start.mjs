import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import { signaling } from "./signals.mjs";

const contentTypes = {
  html: "text/html; charset=utf-8",
  css: "text/css",
  js: "text/javascript",
  woff2: "font/woff2",
  svg: "image/svg+xml",
  txt: "text/plain; charset=utf-8",
  mp3: "audio/mpeg",
};
const signals = signaling();
const server = createServer((req, res) => {
  signals(req, res, async () => {
    const url = req.url?.split("?")[0];
    const file = url === "/" ? "/index.html" : url;
    if (
      file &&
      /^\/(?:assets\/)?[\w.-]+$/.test(file) &&
      (req.method === "GET" || req.method === "HEAD")
    ) {
      const mime = contentTypes[file.split(".").pop()];
      if (typeof mime === "string") {
        try {
          const buffer = await readFile(
            new URL("../dist" + file, import.meta.url),
          );
          res.writeHead(200, {
            "Content-Type": mime,
            "Referrer-Policy": "no-referrer",
            "X-Content-Type-Options": "nosniff",
          });
          return res.end(buffer);
        } catch {}
      }
    }
    res.writeHead(404).end();
  });
});

const host = process.env.HOST || "127.0.0.1";
let port = Number(process.env.PORT || 3000);
while (true) {
  try {
    server.listen(port, host);
    await once(server, "listening");
    break;
  } catch (e) {
    if (e.code !== "EADDRINUSE" || port >= 65535) throw e;
    port++;
  }
}
const label = host.includes(":") ? "[" + host + "]" : host;
console.log(
  "Planning Poker · http://" + label + ":" + server.address().port + "/",
);
