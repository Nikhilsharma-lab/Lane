// A slow database for local e2e runs (#552 retro).
//
// Lane Staging's database is a cross-region round trip away, so pages load later there and races that never show on
// a local database do. This TCP proxy sits in front of the local Postgres and holds every message, in both
// directions, for the given delay, keeping their order.
//
//   node scripts/e2e/slow-database.mjs <listen port> <Postgres host:port> <delay ms>
//
// playwright.config.ts starts it when LANE_E2E_DB_DELAY_MS is set (docs/agents/local-browser-checks.md §7).
import net from "node:net";

const [listenPort, target, delay] = process.argv.slice(2);
const [targetHost, targetPort] = target?.split(":") ?? [];
const delayMs = Number(delay);
if (!Number(listenPort) || !targetHost || !Number(targetPort) || !(delayMs >= 0)) {
  console.error("Usage: node scripts/e2e/slow-database.mjs <listen port> <Postgres host:port> <delay ms>");
  process.exit(1);
}

/** Copies `from` to `to`, each chunk `delayMs` late and never ahead of the one before it. */
function pipeLate(from, to) {
  let last = 0;
  from.on("data", (chunk) => {
    last = Math.max(Date.now() + delayMs, last);
    setTimeout(() => to.writable && to.write(chunk), last - Date.now());
  });
  // A close travels as late as the data before it.
  from.on("close", () => setTimeout(() => to.destroy(), Math.max(last - Date.now(), 0) + 1));
  from.on("error", () => to.destroy());
}

net
  .createServer((client) => {
    const server = net.connect(Number(targetPort), targetHost);
    pipeLate(client, server);
    pipeLate(server, client);
  })
  .listen(Number(listenPort), "127.0.0.1", () => {
    console.log(`[slow-database] 127.0.0.1:${listenPort} -> ${target}, ${delayMs} ms each way`);
  });
