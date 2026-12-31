// An isolated T3 Code server seeded with the demo world (no personal chats or repos), behind a
// single-origin proxy that serves whichever web build --dist points to at request time.
//   node demo-server.mjs --dist <dir-or-symlink> --t3code <checkout> --state-dir <dir>
// Prints one JSON line {"base","token","workspaces"} once ready, and runs until SIGTERM.
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import { connect, createServer as createNetServer } from "node:net";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

import { DEMO_THREADS } from "./demo-world.mjs";
import { runChecked } from "./processes.mjs";

const PROXIED_PREFIXES = ["/api", "/oauth", "/.well-known", "/ws", "/mcp"];
const SERVER_READY_TIMEOUT_MS = 45_000;
const MODELS_TIMEOUT_MS = 60_000;
const LEADING_SLASHES = /^\/+/u;
const RETRYABLE = /not advertised|not ready|unavailable|NotFound/iu;

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

const DEMO_PROJECTS = [
  {
    name: "lumen",
    branch: "feat/clamp-helper",
    files: {
      "package.json": JSON.stringify(
        {
          name: "lumen",
          version: "0.4.0",
          type: "module",
          scripts: { test: "vp test run" },
        },
        null,
        2
      ),
      "src/math.ts":
        "export function sum(a: number, b: number) {\n  return a + b;\n}\n",
      "src/math.test.ts":
        'import { expect, test } from "vitest";\nimport { sum } from "./math";\n\ntest("sum", () => {\n  expect(sum(2, 3)).toBe(5);\n});\n',
    },
    // The hero thread's work, left uncommitted so the diff panel has something to show.
    uncommitted: {
      "src/math.ts":
        "export function sum(a: number, b: number) {\n  return a + b;\n}\n\nexport function clamp(value: number, min: number, max: number) {\n  return Math.min(Math.max(value, min), max);\n}\n",
    },
  },
  {
    name: "atelier",
    branch: "main",
    files: {
      "package.json": JSON.stringify(
        { name: "atelier", version: "1.2.0", type: "module" },
        null,
        2
      ),
      "src/tokens.css":
        ":root {\n  --surface: #18181b;\n  --accent: #f59e0b;\n}\n",
    },
  },
  {
    name: "harbor",
    branch: "fix/retry-header",
    files: {
      "package.json": JSON.stringify(
        { name: "harbor", version: "0.9.1", type: "module" },
        null,
        2
      ),
      "src/router.ts": "export const retryAfterSeconds = 30;\n",
    },
  },
];

const listen = async (server) => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
};

const freePort = async () => {
  const server = createNetServer();
  const port = await listen(server);
  server.close();
  await once(server, "close");
  return port;
};

const isProxied = (pathname) =>
  PROXIED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

const proxyRequest = (backendPort, req, res) => {
  const upstream = httpRequest(
    {
      hostname: "127.0.0.1",
      port: backendPort,
      method: req.method,
      path: req.url,
      headers: req.headers,
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
      upstreamRes.pipe(res);
    }
  );
  upstream.on("error", (error) => {
    if (!res.headersSent) {
      res.writeHead(502);
    }
    res.end(String(error));
  });
  req.pipe(upstream);
};

// The dist path is resolved per request, so pointing a symlink elsewhere switches builds.
const serveStatic = (distDir, pathname, res) => {
  const relative = decodeURIComponent(pathname).replace(LEADING_SLASHES, "");
  let filePath = path.resolve(distDir, relative || "index.html");
  if (!filePath.startsWith(distDir + path.sep) && filePath !== distDir) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
    filePath = path.join(distDir, "index.html");
  }
  res.writeHead(200, {
    "content-type":
      MIME_TYPES[path.extname(filePath).toLowerCase()] ??
      "application/octet-stream",
    "cache-control": "no-store",
  });
  createReadStream(filePath).pipe(res);
};

const proxyUpgrade = (backendPort, req, socket, head) => {
  const upstream = connect(backendPort, "127.0.0.1", () => {
    const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    }
    upstream.write(`${lines.join("\r\n")}\r\n\r\n`);
    if (head.length > 0) {
      upstream.write(head);
    }
    upstream.pipe(socket);
    socket.pipe(upstream);
  });
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
};

const startProxy = async (backendPort, distDir) => {
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (isProxied(url.pathname)) {
      proxyRequest(backendPort, req, res);
    } else {
      serveStatic(distDir, url.pathname, res);
    }
  });
  server.on("upgrade", (req, socket, head) =>
    proxyUpgrade(backendPort, req, socket, head)
  );
  return { server, port: await listen(server) };
};

const createWorkspaces = (rootDir) => {
  const paths = {};
  for (const project of DEMO_PROJECTS) {
    const dir = path.join(rootDir, "workspaces", project.name);
    for (const [file, contents] of Object.entries(project.files)) {
      mkdirSync(path.join(dir, file, ".."), { recursive: true });
      writeFileSync(path.join(dir, file), contents);
    }
    runChecked("git", ["init", "-q", "-b", project.branch], { cwd: dir });
    runChecked("git", ["config", "user.name", "Alex Rivera"], { cwd: dir });
    runChecked("git", ["config", "user.email", "alex@example.com"], {
      cwd: dir,
    });
    runChecked("git", ["add", "."], { cwd: dir });
    runChecked("git", ["commit", "-q", "-m", "Initial commit"], { cwd: dir });
    for (const [file, contents] of Object.entries(project.uncommitted ?? {})) {
      writeFileSync(path.join(dir, file), contents);
    }
    paths[project.name] = dir;
  }
  return paths;
};

const waitForServer = async (port, child, logs) => {
  const deadline = Date.now() + SERVER_READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(
        `T3 Code server exited early (code ${child.exitCode}):\n${logs()}`
      );
    }
    try {
      // oxlint-disable-next-line eslint/no-await-in-loop -- polling until the server answers
      const response = await fetch(
        `http://127.0.0.1:${port}/api/server/config`
      );
      if (response.status < 500) {
        return;
      }
    } catch {
      // Not listening yet.
    }
    // oxlint-disable-next-line eslint/no-await-in-loop -- polling until the server answers
    await sleep(300);
  }
  throw new Error(`T3 Code server didn't start on port ${port}:\n${logs()}`);
};

const main = async () => {
  const { values } = parseArgs({
    options: {
      dist: { type: "string" },
      t3code: { type: "string" },
      "state-dir": { type: "string" },
    },
  });
  const t3code = path.resolve(values.t3code);
  const stateDir = path.resolve(values["state-dir"]);
  const homeDir = path.join(stateDir, "home");
  mkdirSync(homeDir, { recursive: true });
  const bin = path.join(t3code, "apps", "server", "src", "bin.ts");
  const serverEnv = {
    ...process.env,
    T3CODE_HOME: homeDir,
    T3CODE_NO_BROWSER: "1",
  };
  const cli = (args) =>
    runChecked(process.execPath, [bin, ...args], {
      cwd: t3code,
      env: serverEnv,
    }).trim();

  const serverPort = await freePort();
  const proxy = await startProxy(serverPort, path.resolve(values.dist));
  const uiOrigin = `http://127.0.0.1:${proxy.port}`;
  const workspaces = createWorkspaces(stateDir);

  // The machine name shown in the app: never the real hostname.
  cli(["environment", "name", "Studio Mac", "--base-dir", homeDir]);

  let logs = "";
  const server = spawn(
    process.execPath,
    [
      bin,
      "--base-dir",
      homeDir,
      "--port",
      String(serverPort),
      "--dev-url",
      uiOrigin,
      "--no-browser",
    ],
    { cwd: workspaces.lumen, env: serverEnv, stdio: ["ignore", "pipe", "pipe"] }
  );
  const keep = (chunk) => {
    logs = `${logs}${chunk}`.slice(-20_000);
  };
  server.stdout.on("data", keep);
  server.stderr.on("data", keep);
  const stop = () => {
    server.kill("SIGTERM");
    proxy.server.close();
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);

  await waitForServer(serverPort, server, () => logs);

  for (const project of DEMO_PROJECTS) {
    try {
      cli([
        "project",
        "add",
        workspaces[project.name],
        "--title",
        project.name,
        "--base-dir",
        homeDir,
      ]);
    } catch (error) {
      // The server registers the folder it starts in by itself.
      if (!String(error.message).includes("An active project already exists")) {
        throw error;
      }
    }
  }

  // Providers advertise their models a moment after the server starts: retry until they do.
  for (const thread of DEMO_THREADS) {
    const deadline = Date.now() + MODELS_TIMEOUT_MS;
    for (;;) {
      try {
        cli([
          "thread",
          "start",
          "--base-dir",
          homeDir,
          "--provider",
          thread.provider,
          "--model",
          thread.model,
          "--title",
          thread.title,
          workspaces[thread.project],
          thread.prompt,
        ]);
        break;
      } catch (error) {
        if (!RETRYABLE.test(String(error.message)) || Date.now() > deadline) {
          throw error;
        }
        // oxlint-disable-next-line eslint/no-await-in-loop -- threads are created one by one, in order
        await sleep(1000);
      }
    }
    // oxlint-disable-next-line eslint/no-await-in-loop -- threads are created one by one, in order
    await sleep(300);
  }
  await sleep(3500);

  const pairing = JSON.parse(
    cli(["auth", "pairing", "create", "--base-dir", homeDir, "--json"])
  );
  console.log(
    JSON.stringify({
      base: uiOrigin,
      token: pairing.credential,
      workspaces,
    })
  );
};

try {
  await main();
} catch (error) {
  console.error(`demo server: ${error.message}`);
  process.exit(1);
}
