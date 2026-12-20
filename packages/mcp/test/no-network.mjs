// Loaded into the server and its drawing processes by the stdio test (NODE_OPTIONS=--import): any attempt to listen
// or to reach the network is reported on stderr and fails.
import dgram from "node:dgram";
import dns from "node:dns";
import net from "node:net";

function refuse(what) {
  return function () {
    process.stderr.write(`NETWORK ${what}\n`);
    throw new Error(`network use refused in this test: ${what}`);
  };
}

net.Socket.prototype.connect = refuse("connect");
net.Server.prototype.listen = refuse("listen");
dgram.Socket.prototype.bind = refuse("udp bind");
dgram.Socket.prototype.send = refuse("udp send");
dns.lookup = refuse("dns lookup");
dns.resolve = refuse("dns resolve");
dns.promises.lookup = refuse("dns lookup");
globalThis.fetch = refuse("fetch");
globalThis.WebSocket = refuse("websocket");
