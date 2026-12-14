#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import {
  appendFileSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, platform } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

const SITE = (process.env.SWAPUI_URL ?? "https://swapui.com").replace(
  /\/$/u,
  ""
);
const UPSTREAM = "https://github.com/pingdotgg/t3code.git";
const HOME = path.join(homedir(), ".swapui");
const ACTIVE = path.join(HOME, "active");
const LOCK = path.join(HOME, "swapui-lock.json");
const WEB_PACKAGE = "@t3tools/web";
const SLUG = /^[a-z0-9][a-z0-9-]*$/u;
const COMMIT = /^[0-9a-f]{40}$/u;
const VERSION = /^\d+\.\d+\.\d+[\w.-]*$/u;
const CATALOG_HEADERS = { "user-agent": "swapui-cli/1" };
const T3_BUNDLE_ID = "com.t3tools.t3code";
const PID = /^\s*pid\s*=\s*(?<pid>\d+)\b/mu;
const BUNDLE_PATH = /^\s*bundle path="(?<path>[^"]+)"/mu;
const ACTIVATE_LOG = path.join(HOME, "activate.log");
const QUIT_TIMEOUT_MS = 300_000;
const HANDOFF_DELAY_MS = 1500;
const QUIT_POLL_MS = 500;
const SETTINGS_MODE = 0o644;
const SWITCH_COMMAND = "__switch";

interface PlanItem {
  slug: string;
  title: string;
  sourceUrl: string;
  commit: string | null;
  testedOn: string | null;
  patches: string[];
}

class StopError extends Error {
  readonly prompt: string | null;
  constructor(message: string, prompt: string | null = null) {
    super(message);
    this.name = "StopError";
    this.prompt = prompt;
  }
}

const say = (line = "") => {
  process.stdout.write(`${line}\n`);
};

const short = (sha: string) => sha.slice(0, 10);

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const run = (
  command: string,
  args: string[],
  options: {
    cwd?: string;
    quiet?: boolean;
    input?: string;
    env?: NodeJS.ProcessEnv;
  } = {}
) => {
  const output = options.quiet ? "pipe" : "inherit";
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    env: { ...process.env, ...options.env },
    input: options.input,
    stdio: [options.input === undefined ? "inherit" : "pipe", output, output],
    encoding: "utf-8",
  });
  return {
    ok: result.status === 0,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}${result.error?.message ?? ""}`,
  };
};

const must = (
  result: { ok: boolean; output: string },
  message: string,
  prompt: string | null = null
) => {
  if (!result.ok) {
    throw new StopError(`${message}\n${result.output.trim()}`.trim(), prompt);
  }
};

const ask = async (question: string, yes: boolean, byDefault = false) => {
  if (yes) {
    say(`${question} yes (--yes)`);
    return true;
  }
  if (!process.stdin.isTTY) {
    say(`${question} no (not a terminal; pass --yes to accept)`);
    return false;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const reply = await rl.question(
      `${question} ${byDefault ? "[Y/n]" : "[y/N]"} `
    );
    const answer = reply.trim();
    return answer ? /^y(?:es)?$/iu.test(answer) : byDefault;
  } finally {
    rl.close();
  }
};

interface T3App {
  path: string;
  pid: number | null;
}

type RunningT3App = T3App & { pid: number };

const plistValue = (app: string, key: string) => {
  const read = run(
    "plutil",
    ["-extract", key, "raw", path.join(app, "Contents", "Info.plist")],
    { quiet: true }
  );
  return read.ok ? read.output.trim() : null;
};

// EPERM means the process exists but belongs to someone else.
const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "EPERM";
  }
};

// LaunchServices can list an app for a moment after its process has exited.
const runningApp = (): RunningT3App | undefined => {
  const info = run(
    "lsappinfo",
    ["info", "-only", "pid", "-only", "bundlepath", "-app", T3_BUNDLE_ID],
    { quiet: true }
  );
  const pid = Number(PID.exec(info.output)?.groups?.pid);
  const bundlePath = BUNDLE_PATH.exec(info.output)?.groups?.path;
  if (
    !(info.ok && bundlePath && Number.isInteger(pid) && pid > 0 && isAlive(pid))
  ) {
    return;
  }
  return { path: bundlePath, pid };
};

const isT3App = (app: string) =>
  app.endsWith(".app") &&
  !app.includes(".app/") &&
  !app.startsWith("/Volumes/") &&
  !app.includes("/.Trash/") &&
  existsSync(app) &&
  plistValue(app, "CFBundleIdentifier") === T3_BUNDLE_ID;

// The running T3 Code first; then the Applications folders; then Spotlight for other places.
const findApp = (): T3App | undefined => {
  if (platform() !== "darwin") {
    return;
  }
  const running = runningApp();
  if (running) {
    return running;
  }
  const scanned = ["/Applications", path.join(homedir(), "Applications")]
    .filter((folder) => existsSync(folder))
    .flatMap((folder) =>
      readdirSync(folder).map((name) => path.join(folder, name))
    )
    .filter(isT3App);
  const apps =
    scanned.length > 0
      ? scanned
      : run("mdfind", [`kMDItemCFBundleIdentifier == '${T3_BUNDLE_ID}'`], {
          quiet: true,
        })
          .output.split("\n")
          .filter(isT3App);
  const [newest] = apps
    .map((app) => ({ app, modified: statSync(app).mtimeMs }))
    .toSorted((a, b) => b.modified - a.modified);
  return newest ? { path: newest.app, pid: null } : undefined;
};

const installedVersion = () => {
  const app = findApp();
  if (!app) {
    throw new StopError(
      "T3 Code wasn't found. Pass the version shown in About T3 Code: --t3 <version>"
    );
  }
  const version = plistValue(app.path, "CFBundleShortVersionString");
  if (!version) {
    throw new StopError(`Couldn't read the version of ${app.path}.`);
  }
  say(`T3 Code ${version} found in ${app.path}`);
  return version;
};

const detectVersion = (override: string | undefined) => {
  const version = override?.replace(/^v/u, "") ?? installedVersion();
  if (!VERSION.test(version)) {
    throw new StopError(`"${version}" isn't a T3 Code version.`);
  }
  return version;
};

const PATCH_HOSTS = new Set(["github.com", "raw.githubusercontent.com"]);

const isPatchUrl = (value: unknown) => {
  if (typeof value !== "string" || !URL.canParse(value)) {
    return false;
  }
  const url = new URL(value);
  return (
    url.protocol === "https:" &&
    PATCH_HOSTS.has(url.hostname) &&
    url.port === "" &&
    url.username === "" &&
    url.password === ""
  );
};

const isOptionalString = (value: unknown) =>
  value === null || typeof value === "string";

// The plan comes over the network, so anything that reaches a path, git or fetch gets checked first.
const isSafe = (item: unknown): item is PlanItem => {
  if (typeof item !== "object" || item === null) {
    return false;
  }
  const { slug, title, sourceUrl, commit, testedOn, patches } = item as Record<
    keyof PlanItem,
    unknown
  >;
  return (
    typeof slug === "string" &&
    SLUG.test(slug) &&
    typeof title === "string" &&
    typeof sourceUrl === "string" &&
    isOptionalString(testedOn) &&
    (commit === null || (typeof commit === "string" && COMMIT.test(commit))) &&
    Array.isArray(patches) &&
    patches.every(isPatchUrl)
  );
};

const slugsOf = (spec: string) => [...new Set(spec.split("+"))];

const matchesSpec = (plan: PlanItem[], spec: string) =>
  plan.map((item) => item.slug).join("+") === slugsOf(spec).join("+");

const fetchPlan = async (spec: string) => {
  const url = `${SITE}/api/install/${spec}`;
  const body = await fetch(url, { headers: CATALOG_HEADERS })
    .then((response) => response.json())
    .catch(() => null);
  const { plan, error } = (body ?? {}) as {
    plan?: unknown[];
    error?: string;
  };
  if (!Array.isArray(plan)) {
    throw new StopError(
      error ?? `Couldn't read ${url}. Set SWAPUI_URL to the catalog.`
    );
  }
  if (!(plan.every(isSafe) && matchesSpec(plan, spec))) {
    throw new StopError(`The catalog at ${SITE} sent a plan swapui won't run.`);
  }
  return plan;
};

const AGENT_HANDOFF =
  "Read the code before you build: building runs the authors' code as me, and loading it gives it my T3 Code permissions. Tell me if anything reaches outside apps/web.";

const listing = (plan: PlanItem[]) =>
  plan.map(
    (item) =>
      `- ${item.title}: ${item.sourceUrl}${item.commit ? ` at commit ${item.commit}` : ""}`
  );

const agentPrompt = (plan: PlanItem[], base: string, reason: string) =>
  [
    `Install these T3 Code custom frontends together in ${base}, following docs/user/custom-frontends.md:`,
    ...listing(plan),
    `swapui stopped here: ${reason}`,
    AGENT_HANDOFF,
    "Resolve conflicts keeping each frontend's intent, build apps/web, then tell me to pick apps/web/dist in View → Use Custom Frontend…",
  ].join("\n");

const describe = (item: PlanItem, version: string) => {
  say(`• ${item.title} (${item.slug})`);
  say(`  ${item.sourceUrl}${item.commit ? ` at ${short(item.commit)}` : ""}`);
  const sameVersion =
    item.testedOn === version || item.testedOn?.startsWith(`${version} `);
  if (item.testedOn && !sameVersion) {
    say(`  Tested on T3 Code ${item.testedOn}, you have ${version}`);
  }
  say(`  Applies ${item.patches.length} diff(s) to T3 Code`);
};

const prepareCheckout = (tag: string) => {
  const dir = path.join(HOME, `t3code-${tag}`);
  if (existsSync(path.join(dir, ".git"))) {
    must(
      run("git", ["reset", "--quiet", "--hard", tag], { cwd: dir }),
      "Couldn't reset the T3 Code checkout."
    );
    must(
      run("git", ["clean", "--quiet", "-fd"], { cwd: dir }),
      "Couldn't clean the T3 Code checkout."
    );
    return dir;
  }
  const tags = run(
    "git",
    ["ls-remote", "--tags", UPSTREAM, `refs/tags/${tag}`],
    { quiet: true }
  );
  must(tags, "Couldn't reach GitHub.");
  if (tags.output.trim() === "") {
    throw new StopError(
      `T3 Code has no ${tag} release tag. Your app may be a local or preview build, so swapui can't match it.`
    );
  }
  say(`Downloading T3 Code ${tag}…`);
  must(
    run(
      "git",
      ["clone", "--quiet", "--depth", "1", "--branch", tag, UPSTREAM, dir],
      { quiet: true }
    ),
    `Couldn't download T3 Code ${tag}.`
  );
  return dir;
};

const download = async (url: string) => {
  const response = await fetch(url).catch(() => null);
  if (!response?.ok) {
    throw new StopError(`Couldn't download ${url}.`);
  }
  return response.text();
};

const INCLUDES = [
  "--include=apps/web/*",
  "--include=packages/*",
  "--include=pnpm-lock.yaml",
];
// A fork's diff is pinned to where it left T3 Code: compare/<base>...<owner>:<repo>:<commit>.diff
const FORK_DIFF_BASE =
  /^https:\/\/github\.com\/pingdotgg\/t3code\/compare\/(?<base>[0-9a-f]{40})\.\.\./u;

// --index keeps the index in step with the files, which a later --3way apply needs.
const gitApply = (checkout: string, text: string, mode: "--index" | "--3way") =>
  run("git", ["apply", "--whitespace=nowarn", mode, ...INCLUDES, "-"], {
    cwd: checkout,
    quiet: true,
    input: text,
  });

// Like the capture: a diff that doesn't apply as is gets a three-way merge, from the fork's base
// when it has one, so a fork that left main after this release still installs.
const applyDiff = (
  checkout: string,
  url: string,
  text: string,
  prompt: string
) => {
  const plain = gitApply(checkout, text, "--index");
  if (plain.ok) {
    return plain;
  }
  const base = FORK_DIFF_BASE.exec(url)?.groups?.base;
  if (base) {
    must(
      run("git", ["fetch", "--quiet", "--depth=1", "origin", base], {
        cwd: checkout,
        quiet: true,
      }),
      `Couldn't download T3 Code at ${short(base)}.`,
      prompt
    );
  }
  return gitApply(checkout, text, "--3way");
};

const applyPatches = async (
  plan: PlanItem[],
  checkout: string,
  prompt: (reason: string) => string
) => {
  const diffs = await Promise.all(
    plan.map(async (item) => ({
      item,
      patches: await Promise.all(
        item.patches.map(async (url) => ({ url, text: await download(url) }))
      ),
    }))
  );
  for (const { item, patches } of diffs) {
    for (const { url, text } of patches) {
      say(`Applying ${item.title}…`);
      const reason = `${item.title} doesn't apply cleanly.`;
      must(
        applyDiff(checkout, url, text, prompt(reason)),
        reason,
        prompt(reason)
      );
    }
  }
};

const buildWeb = (checkout: string, prompt: string) => {
  const manifest = (() => {
    try {
      return JSON.parse(
        readFileSync(path.join(checkout, "package.json"), "utf-8")
      ) as { packageManager?: string };
    } catch {
      throw new StopError(`${checkout} has no readable package.json.`, prompt);
    }
  })();
  const [pnpm = "pnpm"] = (manifest.packageManager ?? "pnpm").split("+");
  const env = { CI: "1" };
  say("Installing T3 Code's dependencies…");
  must(
    run(
      "npx",
      [
        "-y",
        pnpm,
        "install",
        "--no-frozen-lockfile",
        "--filter",
        `${WEB_PACKAGE}...`,
        "--child-concurrency=2",
      ],
      { cwd: checkout, env }
    ),
    "Installing dependencies failed.",
    prompt
  );
  say("Building the web app…");
  must(
    run("npx", ["-y", pnpm, "--filter", WEB_PACKAGE, "build"], {
      cwd: checkout,
      env,
    }),
    "The build failed.",
    prompt
  );
  return path.join(checkout, "apps", "web", "dist");
};

// T3 Code watches the chosen folder and reloads when index.html changes: new files land first,
// then index.html, and only then the old files go, so a window on the old build keeps working.
const publish = (output: string) => {
  if (!existsSync(path.join(output, "index.html"))) {
    throw new StopError(`The build has no index.html in ${output}.`);
  }
  mkdirSync(ACTIVE, { recursive: true });
  for (const entry of readdirSync(output)) {
    if (entry !== "index.html") {
      cpSync(path.join(output, entry), path.join(ACTIVE, entry), {
        recursive: true,
        force: true,
      });
    }
  }
  cpSync(path.join(output, "index.html"), path.join(ACTIVE, "index.html"));
  const incoming = new Set(
    readdirSync(output, { recursive: true, encoding: "utf-8" })
  );
  for (const entry of readdirSync(ACTIVE, {
    recursive: true,
    encoding: "utf-8",
  }).toReversed()) {
    if (!incoming.has(entry)) {
      rmSync(path.join(ACTIVE, entry), { recursive: true, force: true });
    }
  }
};

const manualSteps = () => {
  say("To use it, do this once in T3 Code:");
  say("  View → Use Custom Frontend…, choose Browse…, pick");
  say(`  ${ACTIVE}`);
  say(
    "  and choose Trust and Use. Later installs reload T3 Code by themselves."
  );
  say("  To go back to the stock interface: View → Restore Bundled Frontend.");
};

type Settings = Record<string, unknown>;

// T3 Code is relaunched by launchd, so it sees launchd's T3CODE_HOME, not this shell's.
const settingsPath = () => {
  const configured = run("launchctl", ["getenv", "T3CODE_HOME"], {
    quiet: true,
  }).output.trim();
  const base = path.isAbsolute(configured)
    ? configured
    : path.join(homedir(), ".t3");
  return path.join(base, "userdata", "desktop-settings.json");
};

const readSettings = (file: string): Settings | null => {
  if (!existsSync(file)) {
    return existsSync(path.dirname(file)) ? {} : null;
  }
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, "utf-8"));
    const isObject =
      typeof parsed === "object" && parsed !== null && !Array.isArray(parsed);
    return isObject ? (parsed as Settings) : null;
  } catch {
    return null;
  }
};

const frontendDirectory = (settings: Settings) => {
  const chosen = settings.customFrontend;
  if (
    typeof chosen !== "object" ||
    chosen === null ||
    !("directory" in chosen)
  ) {
    return null;
  }
  return typeof chosen.directory === "string" ? chosen.directory : null;
};

// The backup keeps the settings from before swapui first changed them.
const writeSettings = (file: string, directory: string | null) => {
  const settings = readSettings(file);
  if (!settings) {
    throw new StopError(`${file} isn't a settings file swapui can edit.`);
  }
  const exists = existsSync(file);
  const backup = `${file}.swapui-backup`;
  if (exists && !existsSync(backup)) {
    copyFileSync(file, backup);
  }
  const rest = Object.fromEntries(
    Object.entries(settings).filter(([key]) => key !== "customFrontend")
  );
  const next =
    directory === null ? rest : { ...rest, customFrontend: { directory } };
  const temp = `${file}.${process.pid}.swapui-tmp`;
  try {
    writeFileSync(temp, JSON.stringify(next), {
      mode: exists ? statSync(file).mode : SETTINGS_MODE,
    });
    renameSync(temp, file);
  } catch (error) {
    try {
      rmSync(temp, { force: true });
    } catch {
      // The write error matters more than a leftover temp file.
    }
    throw error;
  }
};

interface SwitchRequest {
  app: string;
  pid: number;
  directory: string | null;
}

const isSwitchRequest = (value: unknown): value is SwitchRequest => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { app, pid, directory } = value as Record<string, unknown>;
  return (
    typeof app === "string" &&
    app.length > 0 &&
    typeof pid === "number" &&
    Number.isInteger(pid) &&
    pid > 0 &&
    (directory === null || (typeof directory === "string" && directory !== ""))
  );
};

const parseSwitchRequest = (payload: string) => {
  try {
    const parsed: unknown = JSON.parse(payload);
    if (isSwitchRequest(parsed)) {
      return parsed;
    }
  } catch {
    // Reported below like any other malformed request.
  }
  throw new StopError("That isn't a frontend switch request.");
};

const logSwitch = (line: string) => {
  mkdirSync(HOME, { recursive: true });
  appendFileSync(ACTIVATE_LOG, `${new Date().toISOString()} ${line}\n`);
};

const waitForExit = async (pid: number, deadline: number): Promise<boolean> => {
  if (!isAlive(pid)) {
    return true;
  }
  if (Date.now() > deadline) {
    return false;
  }
  await sleep(QUIT_POLL_MS);
  return waitForExit(pid, deadline);
};

const quitT3 = () =>
  run(
    "osascript",
    [
      "-e",
      "on run argv",
      "-e",
      "if application id (item 1 of argv) is running then",
      "-e",
      `with timeout of ${QUIT_TIMEOUT_MS / 1000} seconds`,
      "-e",
      "tell application id (item 1 of argv) to quit",
      "-e",
      "end timeout",
      "-e",
      "end if",
      "-e",
      "end run",
      T3_BUNDLE_ID,
    ],
    { quiet: true }
  );

const reopen = (app: string) => {
  const opened = run("open", [app], { quiet: true });
  return opened.ok || run("open", ["-b", T3_BUNDLE_ID], { quiet: true }).ok;
};

// T3 Code keeps its settings in memory and saves them when it quits, so the choice is written
// after it has quit. This runs detached from the CLI, which may itself run inside T3 Code.
const switchWhenQuit = async (request: SwitchRequest) => {
  if (plistValue(request.app, "CFBundleIdentifier") !== T3_BUNDLE_ID) {
    logSwitch(`${request.app} isn't T3 Code, so nothing was changed.`);
    return;
  }
  await sleep(HANDOFF_DELAY_MS);
  const deadline = Date.now() + QUIT_TIMEOUT_MS;
  if (isAlive(request.pid)) {
    const quit = quitT3();
    if (!quit.ok && isAlive(request.pid)) {
      logSwitch(`Couldn't quit T3 Code: ${quit.output.trim()}`);
      return;
    }
  }
  const exited = await waitForExit(request.pid, deadline);
  if (!exited || runningApp()) {
    logSwitch("T3 Code was still running, so its frontend wasn't changed.");
    return;
  }
  const file = settingsPath();
  try {
    writeSettings(file, request.directory);
    logSwitch(
      `T3 Code frontend set to ${request.directory ?? "the bundled one"}.`
    );
  } catch (error) {
    logSwitch(`Couldn't write ${file}: ${messageOf(error)}`);
  } finally {
    if (!reopen(request.app)) {
      logSwitch(`Couldn't reopen ${request.app}.`);
    }
  }
};

const switchNow = (app: T3App, file: string, directory: string | null) => {
  writeSettings(file, directory);
  say(
    reopen(app.path) ? "Opening T3 Code." : "Open T3 Code to see the change."
  );
};

const switchAfterQuit = (app: RunningT3App, directory: string | null) => {
  const request: SwitchRequest = { app: app.path, pid: app.pid, directory };
  mkdirSync(HOME, { recursive: true });
  const helper = spawn(
    process.execPath,
    [import.meta.filename, SWITCH_COMMAND, JSON.stringify(request)],
    { cwd: HOME, detached: true, stdio: "ignore" }
  );
  helper.on("error", (error) =>
    logSwitch(`Couldn't start the switch: ${messageOf(error)}`)
  );
  if (helper.pid === undefined) {
    return false;
  }
  helper.unref();
  say(
    `T3 Code quits and reopens in a few seconds. If it doesn't, see ${ACTIVATE_LOG}.`
  );
  return true;
};

const switchFrontend = async (
  directory: string | null,
  question: string,
  yes: boolean
): Promise<"already" | "switched" | "skipped"> => {
  const app = findApp();
  const file = settingsPath();
  const settings = app ? readSettings(file) : null;
  if (!(app && settings)) {
    return "skipped";
  }
  const current =
    directory === null
      ? (settings.customFrontend ?? null)
      : frontendDirectory(settings);
  if (current === directory) {
    return "already";
  }
  const warning =
    app.pid === null
      ? ""
      : " T3 Code restarts, which stops agents that are running.";
  if (!(await ask(`${question}${warning}`, yes, true))) {
    return "skipped";
  }
  // T3 Code may have started or quit while the question was open; a quitting one may still be saving.
  const quitting =
    app.pid !== null && isAlive(app.pid)
      ? { path: app.path, pid: app.pid }
      : undefined;
  const running = runningApp() ?? quitting;
  if (!running) {
    switchNow(app, file, directory);
    return "switched";
  }
  if (app.pid === null && !yes) {
    say("T3 Code started in the meantime, so it wasn't restarted.");
    return "skipped";
  }
  return switchAfterQuit(running, directory) ? "switched" : "skipped";
};

const activate = async (yes: boolean) => {
  const directory = realpathSync(ACTIVE);
  const result = await switchFrontend(
    directory,
    "Switch T3 Code to this frontend? It gets the same access as T3 Code.",
    yes
  );
  if (result === "already") {
    say("T3 Code already uses it and reloads by itself.");
  }
  if (result === "skipped") {
    manualSteps();
  }
};

const restore = async (yes: boolean) => {
  const result = await switchFrontend(
    null,
    "Switch T3 Code back to its bundled frontend?",
    yes
  );
  if (result === "already") {
    say("T3 Code already uses its bundled frontend.");
  }
  if (result === "skipped") {
    say("In T3 Code: View → Restore Bundled Frontend.");
    process.exitCode = 1;
  }
};

const finish = async (spec: string, yes: boolean) => {
  // The build outlasts the plan request's connection, so a first try can hit a closed socket.
  const report = () =>
    fetch(`${SITE}/api/install/${spec}`, {
      method: "POST",
      headers: CATALOG_HEADERS,
    });
  await report()
    .catch(report)
    .catch(() => null);
  say("Done.");
  await activate(yes);
};

// A frontend with no diff swapui can apply goes to the agent.
const handOff = (plan: PlanItem[], unhandled: PlanItem[], version: string) => {
  const names = unhandled.map((item) => item.title).join(", ");
  throw new StopError(
    `swapui can't install ${names} by itself: there's no diff to apply.`,
    [
      `Install these T3 Code custom frontends for my T3 Code ${version}, following each author's instructions:`,
      ...listing(plan),
      AGENT_HANDOFF,
      "When it's built, tell me which folder to pick in View → Use Custom Frontend…",
    ].join("\n")
  );
};

interface Lock {
  spec: string;
  t3Version: string;
  frontends: { slug: string; commit: string | null }[];
}

const isSpec = (spec: string) =>
  spec.split("+").every((slug) => SLUG.test(slug));

const readLock = () => {
  try {
    const lock = JSON.parse(readFileSync(LOCK, "utf-8")) as Lock;
    return isSpec(lock.spec) && Array.isArray(lock.frontends) ? lock : null;
  } catch {
    return null;
  }
};

const writeLock = (spec: string, plan: PlanItem[], version: string) => {
  const lock: Lock = {
    spec,
    t3Version: version,
    frontends: plan.map(({ slug, commit }) => ({ slug, commit })),
  };
  writeFileSync(LOCK, `${JSON.stringify(lock, null, 2)}\n`);
};

const build = async (
  spec: string,
  plan: PlanItem[],
  version: string,
  yes: boolean
) => {
  const tag = `v${version}`;
  const unhandled = plan.filter((item) => item.patches.length === 0);
  if (unhandled.length > 0) {
    handOff(plan, unhandled, version);
  }

  say();
  for (const item of plan) {
    describe(item, version);
  }
  say();
  say(
    "Building runs this code on your machine, and T3 Code gives the frontend your desktop permissions."
  );
  if (!(await ask("Install?", yes))) {
    throw new StopError("Nothing was installed.");
  }

  const base = `a T3 Code checkout started from the ${tag} release tag`;
  const prompt = (reason: string) => agentPrompt(plan, base, reason);
  const checkout = prepareCheckout(tag);
  await applyPatches(plan, checkout, prompt);
  publish(buildWeb(checkout, prompt("The build failed.")));
  writeLock(spec, plan, version);
};

const install = async (spec: string, flags: { yes: boolean; t3?: string }) => {
  const plan = await fetchPlan(spec);
  await build(spec, plan, detectVersion(flags.t3), flags.yes);
  await finish(spec, flags.yes);
};

const describeCommit = (commit: string | null) =>
  commit ? short(commit) : "unknown";

// What changed since the last build: the installed T3 Code, or a frontend's commit in the catalog.
const pendingChanges = async (t3: string | undefined) => {
  const lock = readLock();
  if (!lock) {
    throw new StopError(
      "Nothing was installed with swapui yet. Run swapui use <slug> first."
    );
  }
  const plan = await fetchPlan(lock.spec);
  const version = detectVersion(t3);
  const changes =
    lock.t3Version === version
      ? []
      : [`T3 Code: built for ${lock.t3Version}, you have ${version}`];
  for (const item of plan) {
    const was =
      lock.frontends.find((entry) => entry.slug === item.slug)?.commit ?? null;
    if (was !== item.commit) {
      changes.push(
        `${item.title}: ${describeCommit(was)} → ${describeCommit(item.commit)}`
      );
    }
  }
  return { lock, plan, version, changes };
};

const check = async (t3: string | undefined) => {
  const { lock, changes } = await pendingChanges(t3);
  if (changes.length === 0) {
    say(`${lock.spec} is up to date.`);
    return;
  }
  for (const change of changes) {
    say(change);
  }
  say("Run `npx swapui update` to rebuild.");
  process.exitCode = 1;
};

const update = async (flags: { yes: boolean; t3?: string }) => {
  const { lock, plan, version, changes } = await pendingChanges(flags.t3);
  if (changes.length === 0) {
    say(`${lock.spec} is up to date.`);
    return;
  }
  for (const change of changes) {
    say(change);
  }
  await build(lock.spec, plan, version, flags.yes);
  say("Updated.");
  await activate(flags.yes);
};

const HELP = `swapui: install T3 Code custom frontends from the catalog.

Usage:
  swapui use <slug>[+<slug>…] [--yes] [--t3 <version>]
  swapui check [--t3 <version>]   Tell what changed since the last build
  swapui update [--yes] [--t3 <version>]
  swapui restore [--yes]           Switch T3 Code back to its bundled frontend
  swapui where

Options:
  --yes          Install and switch T3 Code without asking; restarts it if it's open.
  --t3 <version> Build for this T3 Code version instead of the detected one.

Catalog: ${SITE} (set SWAPUI_URL to change it)`;

const readArgs = () => {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        yes: { type: "boolean", short: "y", default: false },
        t3: { type: "string" },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (error) {
    throw new StopError(`${messageOf(error)}\n\n${HELP}`);
  }
};

const main = async () => {
  const { values, positionals } = readArgs();
  const [command, spec = "", ...extra] = positionals;
  if (values.help) {
    say(HELP);
    return;
  }
  if (command === "use" && spec && extra.length === 0) {
    if (!isSpec(spec)) {
      throw new StopError(
        `"${spec}" isn't a list of slugs like quiet+recent-models.`
      );
    }
    await install(spec, { yes: values.yes, t3: values.t3 });
    return;
  }
  if (command === "check" && !spec) {
    await check(values.t3);
    return;
  }
  if (command === "update" && !spec) {
    await update({ yes: values.yes, t3: values.t3 });
    return;
  }
  if (command === "restore" && !spec) {
    await restore(values.yes);
    return;
  }
  if (command === SWITCH_COMMAND && spec) {
    // Detached with no output, so failures go to the log.
    try {
      await switchWhenQuit(parseSwitchRequest(spec));
    } catch (error) {
      logSwitch(messageOf(error));
      process.exitCode = 1;
    }
    return;
  }
  if (command === "where") {
    say(ACTIVE);
    return;
  }
  say(HELP);
  process.exitCode = 1;
};

try {
  await main();
} catch (error) {
  if (!(error instanceof StopError)) {
    throw error;
  }
  process.stderr.write(`\n${error.message}\n`);
  if (error.prompt) {
    process.stderr.write(
      `\nAn agent can finish this for you. Paste this into a T3 Code thread:\n\n${error.prompt}\n`
    );
  }
  process.exitCode = 1;
}
