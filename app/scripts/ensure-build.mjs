#!/usr/bin/env node
// Wrangler runs this before every deploy, preview and dev (`build.command` in
// wrangler.jsonc). Cloudflare's branch builds call `wrangler preview` on a bare
// checkout, with nothing installed and nothing built. When the bundle is already
// there, as after `bun run build`, this does nothing.
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const cwd = fileURLToPath(new URL("..", import.meta.url));

if (existsSync(`${cwd}dist/server/server.js`) && existsSync(`${cwd}dist/client`)) process.exit(0);

const hasBun = spawnSync("bun", ["--version"], { stdio: "ignore" }).status === 0;
const bun = (...args) => {
  const [cmd, ...rest] = hasBun ? ["bun", ...args] : ["npx", "--yes", "bun", ...args];
  const { status } = spawnSync(cmd, rest, { cwd, stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
};

if (!existsSync(`${cwd}node_modules/vite`)) bun("install", "--frozen-lockfile");
bun("run", "build");
