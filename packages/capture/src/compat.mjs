#!/usr/bin/env node
// Finds the catalog listings that don't work together: a pair's patches are applied the way
// `npx swapui` applies them, onto the T3 Code release the catalog targets, or onto the nightly one
// of them needs. Patches that share no file can't clash, so only pairs that share one are applied.
// Nothing here knows any listing.
//   node packages/capture/src/compat.mjs [--only <slug>] [--out <file>] [--work <dir>] [catalog-origin]
// catalog-origin defaults to http://localhost:3001. --only tests one listing against the others.
// Prints (and with --out writes) { t3Version, checkedAt, only, tested, broken, unreachable,
// conflicts: [{ a, b }] }, the body POST /api/compat takes. broken lists the listings that don't
// apply on their own, unreachable the ones whose patches or fork base couldn't be downloaded, even
// on a second try; neither is paired.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

import {
  addFolder,
  applyPatch,
  fetchFolder,
  patchesFor,
} from "../../cli/src/assemble.ts";
import {
  newerTag,
  newestReleaseTag,
  nightliesAfter,
  T3CODE_REPO,
  versionOf,
  workDir,
} from "./config.mjs";
import { ensureClone, fetchBase, fetchTag, forkPatch } from "./t3code.mjs";

const DIFF_HEADER = /^diff --git a\/(?<file>\S+) b\//gmu;

const FORK_DIFF =
  /^https:\/\/github\.com\/pingdotgg\/t3code\/compare\/(?<base>[0-9a-f]{40})\.\.\.(?<owner>[\w.-]+):(?<repo>[\w.-]+):(?<commit>[0-9a-f]{40})\.diff$/u;
const RAW_PATCH =
  /^https:\/\/raw\.githubusercontent\.com\/(?<repo>[^/]+\/[^/]+)\/(?<commit>[0-9a-f]{40})\//u;
const OMITTED_BINARY = /^Binary files .+ differ$/mu;
const THEME = "whole-ui";
// The CLI applies the theme first, then the layout, then components in the order they're asked
// for, which isn't fixed: a pair of the same rank is tested both ways.
const KIND_RANK = new Map([
  [THEME, 0],
  ["layout", 1],
]);
const COMPONENT_RANK = 2;

const rankOf = (item) => KIND_RANK.get(item.kind) ?? COMPONENT_RANK;

const installOrders = (a, b) => {
  if (rankOf(a) === rankOf(b)) {
    return [
      [a, b],
      [b, a],
    ];
  }
  return rankOf(a) < rankOf(b) ? [[a, b]] : [[b, a]];
};

const RETRY_DELAY_MS = 3000;

// One more try after a network error or a server error.
const fetchTwice = async (url) => {
  const attempt = () => fetch(url).catch(() => null);
  const first = await attempt();
  if (first && first.status < 500) {
    return first;
  }
  await sleep(RETRY_DELAY_MS);
  return (await attempt()) ?? first;
};

const catalog = async (origin) => {
  const response = await fetchTwice(`${origin}/api/trpc/frontend.list`);
  if (!response) {
    throw new Error(`catalog unreachable at ${origin}`);
  }
  if (!response.ok) {
    throw new Error(`catalog ${response.status}`);
  }
  const body = await response.json();
  return body.result.data.json.filter((item) => item.patchUrls?.length > 0);
};

const forkOf = (url) => FORK_DIFF.exec(url)?.groups;

// GitHub's diff of a fork leaves binary files out; like the CLI, git makes the full one then.
const patchText = async (url, checkout) => {
  const response = await fetchTwice(url);
  if (!response?.ok) {
    return null;
  }
  const text = await response.text();
  const fork = forkOf(url);
  if (!(fork && OMITTED_BINARY.test(text))) {
    return text;
  }
  const { owner, repo, commit, base } = fork;
  try {
    return forkPatch({ repo: `${owner}/${repo}`, commit, base }, checkout);
  } catch {
    return null;
  }
};

// The folders the listing copies into T3 Code, from the commit its patches are pinned to.
const copiesOf = ({ install, patchUrls }) => {
  const pinned = RAW_PATCH.exec(patchUrls[0])?.groups;
  return (install?.copy ?? []).map((copy) => ({ ...pinned, ...copy }));
};

// Null when a patch can't be downloaded: the listing isn't checked this run.
const download = async (item, checkout) => {
  const texts = await Promise.all(
    item.patchUrls.map((url) => patchText(url, checkout))
  );
  return texts.includes(null)
    ? null
    : new Map(item.patchUrls.map((url, index) => [url, texts[index]]));
};

// Everything the listing writes: its patches' files, and the ones it copies in.
const filesOf = (item, texts) =>
  new Set([
    ...[...texts.values()].flatMap((text) =>
      [...text.matchAll(DIFF_HEADER)].map((match) => match.groups.file)
    ),
    ...(item.install ? (item.changedFiles ?? []) : []),
    // Two listings can't both copy to one place, whatever their files are called.
    ...copiesOf(item).map(({ to }) => to),
  ]);

const shareAFile = (a, b) => [...a].some((file) => b.has(file));

// The CLI fetches a fork's base before its three-way merge. Here every base is fetched up front,
// with one more try, and so are the commits listings copy folders from: a listing whose base or
// folders still can't be fetched isn't checked this run.
const unfetchable = (checkout, items) => {
  const fetched = new Map();
  const attempt = (base) => {
    try {
      fetchBase(checkout, base);
      return true;
    } catch {
      return false;
    }
  };
  const fetches = (base) => {
    if (!fetched.has(base)) {
      fetched.set(base, attempt(base) || attempt(base));
    }
    return fetched.get(base);
  };
  const slugs = items
    .filter(
      (item) =>
        item.patchUrls
          .map((url) => forkOf(url)?.base)
          .some((base) => base && !fetches(base)) ||
        copiesOf(item).some(
          (copy) =>
            !(fetchFolder(checkout, copy).ok || fetchFolder(checkout, copy).ok)
        )
    )
    .map((item) => item.slug);
  // Not one base fetched: GitHub is out of reach, and a report would clear every fork's conflicts.
  if (fetched.size > 0 && ![...fetched.values()].some(Boolean)) {
    throw new Error(`couldn't fetch any fork's base from ${T3CODE_REPO}`);
  }
  return slugs;
};

// A listing whose cover was built on a nightly of a later release needs that nightly at least, so
// it's checked there. Any other listing is checked on the newest release.
const targetOf = (release) => {
  const nightlies = new Set(nightliesAfter(release));
  return ({ builtFor, coverCommit, commitSha }) => {
    const tag = `v${builtFor}`;
    return coverCommit === commitSha && nightlies.has(tag) ? tag : release;
  };
};

// The tree with the listing on it, as the CLI puts it there, or null when it doesn't apply.
const withListing = (checkout, tag, tree, { item, texts }) => {
  const steps = [
    ...copiesOf(item).map((copy) => (from) => addFolder(checkout, from, copy)),
    ...patchesFor(versionOf(tag), item.patchUrls).map(
      (url) => (from) => applyPatch(checkout, from, texts.get(url))
    ),
  ];
  let current = tree;
  for (const step of steps) {
    const assembled = step(current);
    if (!assembled.ok) {
      return null;
    }
    current = assembled.tree;
  }
  return current;
};

// Two themes never install together: the newer one takes the other's place.
const pairsToTest = (items, only) =>
  items.flatMap((a, index) =>
    items
      .slice(index + 1)
      .filter((b) => !only || a.slug === only || b.slug === only)
      .filter((b) => !(a.kind === THEME && b.kind === THEME))
      .map((b) => [a, b])
  );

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
  const release = newestReleaseTag();
  const checkout = ensureClone(workDir(values.work), release);
  const checkedAt = new Date().toISOString();
  const items = await catalog(origin);
  if (values.only && !items.some((item) => item.slug === values.only)) {
    throw new Error(`${values.only} isn't in the catalog at ${origin}`);
  }
  const tagOf = targetOf(release);
  for (const tag of new Set(items.map(tagOf))) {
    fetchTag(checkout, tag);
  }
  const downloaded = await Promise.all(
    items.map(async (item) => [item.slug, await download(item, checkout)])
  );
  const patches = new Map(downloaded.filter(([, texts]) => texts));
  const files = new Map(
    items
      .filter((item) => patches.has(item.slug))
      .map((item) => [item.slug, filesOf(item, patches.get(item.slug))])
  );
  const unreachable = new Set([
    ...items.filter((item) => !patches.has(item.slug)).map((item) => item.slug),
    ...unfetchable(
      checkout,
      items.filter((item) => patches.has(item.slug))
    ),
  ]);
  // Each listing on its own, once per T3 Code it's tested on: every pair starts from one of these.
  const alone = new Map();
  const install = (tag, tree, item) =>
    withListing(checkout, tag, tree, { item, texts: patches.get(item.slug) });
  const treeWith = (tag, item) => {
    const key = `${tag} ${item.slug}`;
    if (!alone.has(key)) {
      alone.set(key, install(tag, `refs/tags/${tag}`, item));
    }
    return alone.get(key);
  };
  const broken = new Set(
    items
      .filter(
        (item) => !unreachable.has(item.slug) && !treeWith(tagOf(item), item)
      )
      .map((item) => item.slug)
  );
  const unchecked = (slug) => broken.has(slug) || unreachable.has(slug);

  const conflicts = [];
  let tested = 0;
  for (const [a, b] of pairsToTest(items, values.only)) {
    const testable =
      !(unchecked(a.slug) || unchecked(b.slug)) &&
      shareAFile(files.get(a.slug), files.get(b.slug));
    if (!testable) {
      continue;
    }
    tested += 1;
    const tag = newerTag(tagOf(a), tagOf(b));
    const together = installOrders(a, b).every(([first, second]) => {
      const tree = treeWith(tag, first);
      return tree && install(tag, tree, second);
    });
    if (!together) {
      const [first, second] = [a.slug, b.slug].toSorted();
      conflicts.push({ a: first, b: second });
    }
  }

  const result = {
    t3Version: versionOf(release),
    checkedAt,
    only: values.only ?? null,
    tested,
    broken: [...broken],
    // Left out when empty, so a server from before it was reported still takes the report.
    ...(unreachable.size > 0 ? { unreachable: [...unreachable] } : {}),
    conflicts,
  };
  const text = `${JSON.stringify(result, null, 2)}\n`;
  if (values.out) {
    writeFileSync(path.resolve(values.out), text);
  }
  process.stdout.write(text);
};

await main();
