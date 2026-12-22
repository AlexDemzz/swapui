import { spawnSync } from "node:child_process";

// A fork's diff carries its binary files: well over Node's 1 MB default.
const MAX_OUTPUT_BYTES = 256 * 1024 * 1024;

export const run = (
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
    maxBuffer: MAX_OUTPUT_BYTES,
  });
  const stdout = result.stdout ?? "";
  return {
    ok: result.status === 0,
    stdout,
    output: `${stdout}${result.stderr ?? ""}${result.error?.message ?? ""}`,
  };
};
