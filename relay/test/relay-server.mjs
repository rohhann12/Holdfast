import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function startRelay(port) {
  const base = `http://127.0.0.1:${port}`;
  const state = mkdtempSync(join(tmpdir(), "holdfast-relay-"));
  let server;
  const kill = () => server && process.kill(-server.pid);

  return {
    base,
    async start(extra) {
      let output = "";
      server = spawn(
        "node_modules/.bin/wrangler",
        ["dev", "--ip", "127.0.0.1", "--port", String(port), "--inspector-port", String(port + 1000),
          "--persist-to", state, ...extra],
        { detached: true },
      );
      server.stdout.on("data", (d) => (output += d));
      server.stderr.on("data", (d) => (output += d));
      await sleep(500);
      for (let i = 0; i < 100; i++) {
        try {
          await fetch(base);
          return;
        } catch {
          await sleep(200);
        }
      }
      throw new Error(`wrangler dev did not start:\n${output}`);
    },
    restart(extra) {
      kill();
      return this.start(extra);
    },
    stop() {
      kill();
      rmSync(state, { recursive: true, force: true });
    },
  };
}
