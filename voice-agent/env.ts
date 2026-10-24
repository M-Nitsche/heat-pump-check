import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Reads the OpenAI key from the app's .dev.vars (gitignored, same file the Pages Functions
// use) and falls back to the keys `livekit-server --dev` runs with. Real env vars win.

const devVars = fileURLToPath(new URL("../.dev.vars", import.meta.url));

if (existsSync(devVars)) {
  for (const line of readFileSync(devVars, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || line.trimStart().startsWith("#")) continue;
    const value = m[2].replace(/^(["'])(.*)\1$/, "$2");
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}

process.env.LIVEKIT_URL ??= "ws://127.0.0.1:7880";
process.env.LIVEKIT_API_KEY ??= "devkey";
process.env.LIVEKIT_API_SECRET ??= "secret";

export const hasOpenAiKey = () => !!process.env.OPENAI_API_KEY;
