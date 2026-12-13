// Deploys the agent to LiveKit Cloud (`npm run voice:deploy`), or builds the same image
// locally (`npm run voice:deploy -- --docker`). LiveKit builds from source and wants
// @livekit/agents in the package.json at the root of the upload, while the agent imports its
// tool specs, prompt and names from src/. So this copies exactly those files into a
// temporary folder with that layout and deploys from there. LiveKit credentials and the
// OpenAI key come from .dev.vars; the key goes in as a LiveKit secret and is never printed.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const repo = join(here, "..");
const docker = process.argv.includes("--docker");

// livekit.toml names your LiveKit project and agent. `lk agent create` writes it, git ignores it.
const PACKAGE = ["package.json", "package-lock.json", ".npmrc", "Dockerfile", ...(docker ? [] : ["livekit.toml"])];
const AGENT = ["agent.ts", "env.ts"];
const SHARED = ["src/chat/toolSpecs.ts", "src/chat/instructions.ts", "src/shared/voice.ts"];

function devVars() {
  const file = join(repo, ".dev.vars");
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trimStart().startsWith("#")) out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  return out;
}

const vars = { ...devVars(), ...process.env };
const missing = ["LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET", "OPENAI_API_KEY"].filter((k) => !vars[k]);
if (!docker && missing.length) {
  console.error(`Missing in .dev.vars: ${missing.join(", ")}`);
  process.exit(1);
}
if (!docker && !existsSync(join(here, "livekit.toml"))) {
  console.error("voice-agent/livekit.toml is missing. Create your own agent once with `lk agent create` in voice-agent/.");
  process.exit(1);
}

const stage = mkdtempSync(join(tmpdir(), "heatpump-agent-"));
const secrets = join(mkdtempSync(join(tmpdir(), "heatpump-agent-secrets-")), "secrets.env");
let status = 1;
try {
  for (const f of PACKAGE) copyFileSync(join(here, f), join(stage, f));
  mkdirSync(join(stage, "voice-agent"));
  for (const f of AGENT) copyFileSync(join(here, f), join(stage, "voice-agent", f));
  for (const f of SHARED) {
    mkdirSync(dirname(join(stage, f)), { recursive: true });
    copyFileSync(join(repo, f), join(stage, f));
  }
  if (docker) {
    status = spawnSync("docker", ["build", "--platform", "linux/amd64", "-t", "heatpump-voice-agent:local", stage], { stdio: "inherit" }).status ?? 1;
  } else {
    writeFileSync(secrets, `OPENAI_API_KEY=${vars.OPENAI_API_KEY}\n`, { mode: 0o600 });
    // The dashboard shows this; "-dirty" says the deployed code had uncommitted changes on top.
    const git = (...a) => spawnSync("git", a, { cwd: repo, encoding: "utf8" }).stdout.trim();
    const commit = git("rev-parse", "--short", "HEAD") + (git("status", "--porcelain", "--", "voice-agent", ...SHARED) ? "-dirty" : "");
    const env = { ...process.env, LIVEKIT_URL: vars.LIVEKIT_URL, LIVEKIT_API_KEY: vars.LIVEKIT_API_KEY, LIVEKIT_API_SECRET: vars.LIVEKIT_API_SECRET };
    const args = ["agent", "deploy", "--yes", "--secrets-file", secrets, "--no-default-attributes", "--attribute", `commit=${commit}`, stage];
    status = spawnSync("lk", args, { stdio: "inherit", env }).status ?? 1;
  }
} finally {
  rmSync(stage, { recursive: true, force: true });
  rmSync(dirname(secrets), { recursive: true, force: true });
}
process.exit(status);
