// Every long-lived process a run starts goes through here, so the run can stop all of them, and
// whatever they started in turn, by PID: never by matching names or paths.
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";

const GRACE_MS = 3000;
const POLL_MS = 100;
const WHITESPACE = /\s+/u;
const OUTPUT_TAIL = 64 * 1024;

// Group leaders the run started; each runs in its own process group.
const leaders = new Set();
const exited = new Set();

export const run = (command, args, options = {}) =>
  spawnSync(command, args, {
    encoding: "utf-8",
    maxBuffer: 256 * 1024 * 1024,
    ...options,
  });

export const runChecked = (command, args, options = {}) => {
  const result = run(command, args, options);
  if (result.status !== 0) {
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
    throw new Error(
      `${command} ${args.join(" ")} failed (exit ${result.status})\n${output.slice(-2000)}`
    );
  }
  return result.stdout ?? "";
};

export const spawnOwned = (command, args, options = {}) => {
  const child = spawn(command, args, { ...options, detached: true });
  leaders.add(child.pid);
  child.once("exit", () => exited.add(child.pid));
  return child;
};

// For long commands (installs, builds): unlike spawnSync, the run can still stop them if it's
// told to quit halfway.
export const runOwned = async (command, args, options = {}) => {
  const child = spawnOwned(command, args, {
    ...options,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  const keep = (chunk) => {
    output = `${output}${chunk}`.slice(-OUTPUT_TAIL);
  };
  child.stdout.on("data", keep);
  child.stderr.on("data", keep);
  const [status] = await once(child, "close");
  return { status, output };
};

export const runOwnedChecked = async (command, args, options = {}) => {
  const { status, output } = await runOwned(command, args, options);
  if (status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed (exit ${status})\n${output.trim().slice(-2000)}`
    );
  }
  return output;
};

// A process started by a tool that daemonizes it (the browser daemon): stopped with the rest.
// Its exit isn't observed, so it's only adopted while it's known to be running.
export const adopt = (pid) => {
  leaders.add(pid);
};

const processTable = () =>
  run("ps", ["-A", "-o", "pid=,ppid=,pgid="])
    .stdout.split("\n")
    .map((line) => line.trim().split(WHITESPACE).map(Number))
    .filter(([pid]) => pid > 0)
    .map(([pid, ppid, pgid]) => ({ pid, ppid, pgid }));

// A leader that already exited may have left its group behind. The system doesn't hand out a
// PID while a process group with that id exists, so members of that group are still ours.
const ownedTree = () => {
  const table = processTable();
  const alive = new Set(table.map((entry) => entry.pid));
  const children = new Map();
  for (const { pid, ppid } of table) {
    children.set(ppid, [...(children.get(ppid) ?? []), pid]);
  }
  const roots = [];
  for (const leader of leaders) {
    if (!exited.has(leader) && alive.has(leader)) {
      roots.push(leader);
    }
    roots.push(
      ...table
        .filter((entry) => entry.pgid === leader)
        .map((entry) => entry.pid)
    );
  }
  const tree = new Set();
  const queue = [...roots];
  while (queue.length > 0) {
    const pid = queue.shift();
    if (tree.has(pid) || pid === process.pid) {
      continue;
    }
    tree.add(pid);
    queue.push(...(children.get(pid) ?? []));
  }
  return tree;
};

const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const signal = (pids, name) => {
  for (const pid of pids) {
    try {
      process.kill(pid, name);
    } catch {
      // Already gone.
    }
  }
};

// The whole tree is read before anything is signalled: a child reparented after its parent
// exits would otherwise be lost.
export const stopAll = async () => {
  const tree = ownedTree();
  signal(tree, "SIGTERM");
  const deadline = Date.now() + GRACE_MS;
  while (Date.now() < deadline && [...tree].some(isAlive)) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- polling until the processes exit
    await sleep(POLL_MS);
  }
  signal([...tree].filter(isAlive), "SIGKILL");
  leaders.clear();
};

export const stopAllSync = () => {
  signal(ownedTree(), "SIGKILL");
  leaders.clear();
};
