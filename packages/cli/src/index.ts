#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, platform } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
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

const ask = async (question: string, yes: boolean) => {
  if (yes) {
    say(`${question} yes (--yes)`);
    return true;
  }
  if (!process.stdin.isTTY) {
    say(`${question} no (not a terminal; pass --yes to accept)`);
    return false;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${question} [y/N] `);
  rl.close();
  return /^y(?:es)?$/iu.test(answer.trim());
};

const findApp = () => {
  const folders = ["/Applications", path.join(homedir(), "Applications")];
  const apps = folders
    .filter((folder) => existsSync(folder))
    .flatMap((folder) =>
      readdirSync(folder)
        .filter((name) => name.startsWith("T3 Code") && name.endsWith(".app"))
        .map((name) => path.join(folder, name))
    );
  return apps.toSorted((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
};

const installedVersion = () => {
  const app = platform() === "darwin" ? findApp() : undefined;
  if (!app) {
    throw new StopError(
      "T3 Code wasn't found. Pass its version from About T3 Code: --t3 0.1.16"
    );
  }
  const plist = path.join(app, "Contents", "Info.plist");
  const read = run(
    "plutil",
    ["-extract", "CFBundleShortVersionString", "raw", plist],
    { quiet: true }
  );
  must(read, `Couldn't read the version of ${app}.`);
  const version = read.output.trim();
  say(`T3 Code ${version} found in ${app}`);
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

const finish = async (spec: string) => {
  // The build outlasts the plan request's connection, so a first try can hit a closed socket.
  const report = () =>
    fetch(`${SITE}/api/install/${spec}`, {
      method: "POST",
      headers: CATALOG_HEADERS,
    });
  await report()
    .catch(report)
    .catch(() => null);
  say("Done. If T3 Code doesn't show it yet, do this once:");
  say("  In T3 Code, open View → Use Custom Frontend…, choose Browse…, pick");
  say(`  ${ACTIVE}`);
  say(
    "  and choose Trust and Use. Later installs reload T3 Code by themselves."
  );
  say("  To go back to the stock interface: View → Restore Bundled Frontend.");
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
  await finish(spec);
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
  say("Updated. T3 Code reloads by itself.");
};

const HELP = `swapui: install T3 Code custom frontends from the catalog.

Usage:
  swapui use <slug>[+<slug>…] [--yes] [--t3 <version>]
  swapui check [--t3 <version>]   Tell what changed since the last build
  swapui update [--yes] [--t3 <version>]
  swapui where

Options:
  --yes          Install without asking.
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
    throw new StopError(`${(error as Error).message}\n\n${HELP}`);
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
