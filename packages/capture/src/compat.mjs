#!/usr/bin/env node
// Finds the catalog listings that don't work together: a pair's patches are applied, in both
// orders, onto the T3 Code release the catalog targets. Patches that share no file can't clash,
// so only pairs that share one are applied. Nothing here knows any listing.
//   node packages/capture/src/compat.mjs [--only <slug>] [--out <file>] [--work <dir>] [catalog-origin]
// catalog-origin defaults to http://localhost:3001. --only tests one listing against the others.
// Prints (and with --out writes) { t3Version, checkedAt, tested, broken, conflicts: [{ a, b }] }.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

import { T3CODE_TAG, workDir } from "./config.mjs";
import { run } from "./processes.mjs";
import { ensureClone } from "./t3code.mjs";

const DIFF_HEADER = /^diff --git a\/(?<file>\S+) b\//gmu;

const catalog = async (origin) => {
  const response = await fetch(`${origin}/api/trpc/frontend.list`);
  if (!response.ok) {
    throw new Error(`catalog ${response.status}`);
  }
  const body = await response.json();
  return body.result.data.json.filter((item) => item.patchUrls?.length > 0);
};

const download = async (item, dir) => {
  const files = item.patchUrls.map((_, index) =>
    path.join(dir, `${item.slug}-${index}.patch`)
  );
  const texts = await Promise.all(
    item.patchUrls.map(async (url) => {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`${item.slug}: patch ${response.status}`);
      }
      return response.text();
    })
  );
  for (const [index, text] of texts.entries()) {
    writeFileSync(files[index], text);
  }
  return files;
};

const filesOf = (patchFiles) =>
  new Set(
    patchFiles.flatMap((file) =>
      [...readFileSync(file, "utf-8").matchAll(DIFF_HEADER)].map(
        (match) => match.groups.file
      )
    )
  );

const shareAFile = (a, b) => [...a].some((file) => b.has(file));

// A throwaway index on the release commit: the checkout's files and index are never touched.
const applies = (checkout, patchLists) => {
  const dir = mkdtempSync(path.join(tmpdir(), "swapui-compat-"));
  const env = { ...process.env, GIT_INDEX_FILE: path.join(dir, "index") };
  try {
    run("git", ["read-tree", "HEAD"], { cwd: checkout, env });
    return patchLists.flat().every(
      (file) =>
        run("git", ["apply", "--cached", "--3way", file], {
          cwd: checkout,
          env,
        }).status === 0
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const main = async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      only: { type: "string" },
      out: { type: "string" },
      work: { type: "string" },
    },
  });
  const origin = positionals[0] ?? "http://localhost:3001";
  const checkout = ensureClone(workDir(values.work));
  const patchDir = mkdtempSync(path.join(tmpdir(), "swapui-compat-patches-"));
  try {
    const items = await catalog(origin);
    const patches = new Map(
      await Promise.all(
        items.map(async (item) => [item.slug, await download(item, patchDir)])
      )
    );
    const files = new Map(
      items.map((item) => [item.slug, filesOf(patches.get(item.slug))])
    );
    const broken = items
      .filter((item) => !applies(checkout, [patches.get(item.slug)]))
      .map((item) => item.slug);

    const conflicts = [];
    let tested = 0;
    for (const [index, a] of items.entries()) {
      for (const b of items.slice(index + 1)) {
        const skipped =
          values.only && a.slug !== values.only && b.slug !== values.only;
        if (skipped || !shareAFile(files.get(a.slug), files.get(b.slug))) {
          continue;
        }
        tested += 1;
        const together =
          applies(checkout, [patches.get(a.slug), patches.get(b.slug)]) &&
          applies(checkout, [patches.get(b.slug), patches.get(a.slug)]);
        if (!together) {
          const [first, second] = [a.slug, b.slug].toSorted();
          conflicts.push({ a: first, b: second });
        }
      }
    }

    const result = {
      t3Version: T3CODE_TAG,
      checkedAt: new Date().toISOString(),
      tested,
      broken,
      conflicts,
    };
    const text = `${JSON.stringify(result, null, 2)}\n`;
    if (values.out) {
      writeFileSync(path.resolve(values.out), text);
    }
    process.stdout.write(text);
  } finally {
    rmSync(patchDir, { recursive: true, force: true });
  }
};

await main();
