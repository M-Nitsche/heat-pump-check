// Starts the agent on this laptop (as heat-pump-check-dev), plus a local LiveKit dev server
// unless .dev.vars points at LiveKit Cloud. Room tokens come from the app's own
// /api/voice/token Function, so also run `npm run build && npm run dev:api`. Ctrl+C stops it.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { connect } from "node:net";

const portOpen = (port) =>
  new Promise((done) => {
    const s = connect(port, "127.0.0.1");
    s.once("connect", () => (s.destroy(), done(true)));
    s.once("error", () => done(false));
  });

const procs = [];
function start(name, cmd, args) {
  const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], env: process.env });
  const tag = (chunk) => chunk.toString().replace(/^(?=.)/gm, `[${name}] `);
  p.stdout.on("data", (c) => process.stdout.write(tag(c)));
  p.stderr.on("data", (c) => process.stderr.write(tag(c)));
  p.on("exit", (code) => console.log(`[${name}] exited with ${code}`));
  procs.push(p);
}

// A LIVEKIT_URL in .dev.vars that isn't local means LiveKit Cloud: no local server needed.
const devVars = new URL("../.dev.vars", import.meta.url);
const cloudUrl = existsSync(devVars) && readFileSync(devVars, "utf8").match(/^\s*LIVEKIT_URL\s*=\s*["']?(\S+?)["']?\s*$/m)?.[1];

if (cloudUrl && !/localhost|127\.0\.0\.1/.test(cloudUrl)) {
  console.log(`[livekit] using ${cloudUrl} from .dev.vars`);
} else if (await portOpen(7880)) {
  console.log("[livekit] already running on :7880");
} else if (spawnSync("livekit-server", ["--version"]).error) {
  console.error("livekit-server not found. Install it with: brew install livekit");
  process.exit(1);
} else {
  start("livekit", "livekit-server", ["--dev"]);
}
start("agent", "npx", ["tsx", "agent.ts", "dev"]);
console.log("Tokens come from /api/voice/token: keep `npm run build && npm run dev:api` running too.");

const stop = () => {
  for (const p of procs) p.kill("SIGINT");
  setTimeout(() => process.exit(0), 1500);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
