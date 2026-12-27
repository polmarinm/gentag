/**
 * npm run dev:free [-- -p 3001]
 *
 * The app with a pretend AI (see fake-ai.mts): everything can be tried and nothing
 * is spent. Any made-up key works in Settings, and it never leaves this computer.
 */
import { spawn } from "node:child_process";
import { serve } from "./fake-ai.mts";

const PORT = 8787;
await serve(PORT);
console.log(`Pretend AI: nothing here costs money. What it hears: http://127.0.0.1:${PORT}/hear/Goddag`);
const app = spawn("npx", ["next", "dev", ...process.argv.slice(2)], {
  stdio: "inherit",
  env: { ...process.env, NEXT_PUBLIC_OPENROUTER_URL: `http://127.0.0.1:${PORT}/api/v1` },
});
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => app.kill(signal));
app.on("exit", (code) => process.exit(code ?? 0));
