// Loaded into the server and its drawing processes (and their threads) by the stdio test, through
// NODE_OPTIONS=--import. It notes in FF_PRELOAD_LOG that it was loaded, and where; any attempt to listen or to reach
// the network is appended to FF_NETWORK_LOG and fails. Both files are in the test's write allowlist.
import dgram from "node:dgram";
import dns from "node:dns";
import { appendFileSync } from "node:fs";
import net from "node:net";
import { isMainThread } from "node:worker_threads";

const where = !isMainThread ? "thread" : typeof process.send === "function" ? "child" : "main";
if (process.env.FF_PRELOAD_LOG) appendFileSync(process.env.FF_PRELOAD_LOG, `loaded ${where} ${process.pid}\n`);

function refuse(what) {
  return function () {
    if (process.env.FF_NETWORK_LOG) appendFileSync(process.env.FF_NETWORK_LOG, `NETWORK ${what} (${where} ${process.pid})\n`);
    throw new Error(`network use refused in this test: ${what}`);
  };
}

net.Socket.prototype.connect = refuse("connect");
net.Server.prototype.listen = refuse("listen");
dgram.Socket.prototype.bind = refuse("udp bind");
dgram.Socket.prototype.send = refuse("udp send");
for (const name of ["lookup", "lookupService", "resolve", "resolve4", "resolve6", "resolveAny", "resolveCname", "resolveMx", "resolveNs", "resolveTxt", "resolveSrv", "resolvePtr", "reverse"]) {
  dns[name] = refuse(`dns ${name}`);
  dns.promises[name] = refuse(`dns ${name}`);
  dns.Resolver.prototype[name] = refuse(`dns Resolver ${name}`);
  dns.promises.Resolver.prototype[name] = refuse(`dns Resolver ${name}`);
}
globalThis.fetch = refuse("fetch");
globalThis.WebSocket = refuse("websocket");
