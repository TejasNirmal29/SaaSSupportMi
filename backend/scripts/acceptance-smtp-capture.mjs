import { createServer as createTcpServer } from "node:net";
import { createServer as createHttpServer } from "node:http";
import { randomUUID } from "node:crypto";

const messages = [];
const maxMessageBytes = 15_000_000;

function smtpReply(socket, line) {
  socket.write(`${line}\r\n`);
}

function messageHeaders(raw) {
  const head = raw.split(/\r?\n\r?\n/, 1)[0] ?? "";
  const unfolded = head.replace(/\r?\n[ \t]+/g, " ");
  const get = (name) => unfolded.match(new RegExp(`^${name}:\\s*(.+)$`, "im"))?.[1] ?? "";
  return { from: get("From"), to: get("To"), subject: get("Subject"), date: get("Date") };
}

const smtp = createTcpServer((socket) => {
  socket.setEncoding("utf8");
  socket.setTimeout(120_000);
  let buffer = "";
  let inData = false;
  let dataLines = [];
  let dataBytes = 0;
  smtpReply(socket, "220 localhost ESMTP acceptance capture ready");

  socket.on("data", (chunk) => {
    buffer += chunk;
    let boundary;
    while ((boundary = buffer.indexOf("\r\n")) >= 0) {
      const line = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      if (inData) {
        if (line === ".") {
          inData = false;
          const raw = dataLines.join("\r\n");
          messages.unshift({ id: randomUUID(), receivedAt: new Date().toISOString(), ...messageHeaders(raw), raw });
          dataLines = [];
          smtpReply(socket, "250 Message captured locally");
        } else {
          const decodedLine = line.startsWith("..") ? line.slice(1) : line;
          dataBytes += Buffer.byteLength(decodedLine, "utf8");
          if (dataBytes > maxMessageBytes) {
            inData = false;
            dataLines = [];
            smtpReply(socket, "552 Message too large");
          } else dataLines.push(decodedLine);
        }
        continue;
      }

      const [command = ""] = line.trim().split(/\s+/, 1);
      switch (command.toUpperCase()) {
        case "EHLO":
        case "HELO":
          socket.write("250-localhost\r\n250-SIZE 15000000\r\n250-8BITMIME\r\n250-PIPELINING\r\n250 OK\r\n");
          break;
        case "MAIL":
        case "RCPT":
          smtpReply(socket, "250 OK");
          break;
        case "AUTH":
          // The capture service is loopback-only; accept the synthetic local
          // credentials used by the isolated acceptance backend.
          smtpReply(socket, "235 2.7.0 Local capture authentication accepted");
          break;
        case "DATA":
          inData = true;
          dataLines = [];
          dataBytes = 0;
          smtpReply(socket, "354 End data with <CR><LF>.<CR><LF>");
          break;
        case "RSET":
          smtpReply(socket, "250 Reset");
          break;
        case "NOOP":
          smtpReply(socket, "250 OK");
          break;
        case "QUIT":
          smtpReply(socket, "221 Bye");
          socket.end();
          break;
        default:
          smtpReply(socket, "502 Command not supported by local capture");
      }
    }
  });
  socket.on("timeout", () => socket.destroy());
});

const http = createHttpServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  res.setHeader("Cache-Control", "no-store");
  if (url.pathname === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ healthy: true, messages: messages.length }));
    return;
  }
  if (url.pathname === "/api/messages") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(messages.map(({ raw, ...message }) => message)));
    return;
  }
  if (url.pathname.startsWith("/api/messages/")) {
    const message = messages.find((item) => item.id === url.pathname.slice("/api/messages/".length));
    res.writeHead(message ? 200 : 404, { "Content-Type": "application/json" });
    res.end(JSON.stringify(message ?? { error: "Message not found" }));
    return;
  }
  if (url.pathname === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><meta charset="utf-8"><title>Support MI Local Mail Capture</title><style>body{font:15px system-ui;max-width:1050px;margin:32px auto;padding:0 16px;color:#222}h1{color:#701a40}article{border:1px solid #ddd;border-radius:8px;padding:14px;margin:12px 0}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f6f6f6;padding:12px;max-height:440px;overflow:auto}.muted{color:#666}</style><h1>Support MI Local Mail Capture</h1><p class="muted">Loopback-only SMTP capture. Messages are held in memory for this process.</p><main id="messages"></main><script>async function load(){const r=await fetch('/api/messages');const items=await r.json();document.querySelector('#messages').innerHTML=items.map(m=>'<article><b>'+esc(m.subject||'(no subject)')+'</b><p>To: '+esc(m.to)+'<br>From: '+esc(m.from)+'<br>Received: '+esc(m.receivedAt)+'</p><pre>'+esc(m.raw||'')+'</pre></article>').join('')||'<p>No messages captured.</p>'}function esc(s){return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}load();setInterval(load,3000)</script>`);
    return;
  }
  res.writeHead(404, { "Content-Type": "text/plain" });
  res.end("Not found");
});

smtp.listen(1025, "127.0.0.1", () => console.log("[acceptance-smtp] listening on 127.0.0.1:1025"));
http.listen(8025, "127.0.0.1", () => console.log("[acceptance-smtp] viewer at http://127.0.0.1:8025"));

function shutdown() {
  smtp.close();
  http.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
