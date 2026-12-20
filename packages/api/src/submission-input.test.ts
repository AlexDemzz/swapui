import { expect, test } from "vitest";

import {
  LINK_A_BRANCH,
  linkInput,
  refIsCommitPrefix,
} from "./submission-input";

const SHA = "789e13a19c3ecdfb5e3fb5c9a6daf0d4be649c35";

const linkErrors = (url: string) =>
  linkInput.safeParse({ url }).error?.issues.map((issue) => issue.message) ??
  [];

test("a .patch file linked at a commit asks for a branch", () => {
  expect(
    linkErrors(
      `https://github.com/nihar5hah/t3swap/blob/${SHA}/data/patches/recent-models.patch`
    )
  ).toEqual([LINK_A_BRANCH]);
});

test("a folder or fork linked at a commit asks for a branch", () => {
  expect(
    linkErrors(`https://github.com/someone/t3-frontends/tree/${SHA}/frontends`)
  ).toEqual([LINK_A_BRANCH]);
  expect(
    linkErrors(`https://github.com/someone/t3code/tree/${SHA.toUpperCase()}`)
  ).toEqual([LINK_A_BRANCH]);
});

test("a .patch file or folder on a branch is accepted", () => {
  expect(
    linkErrors(
      "https://github.com/HiteshRohira/t3-frontends/blob/main/frontends/quiet/quiet.patch"
    )
  ).toEqual([]);
  expect(
    linkErrors(
      "https://github.com/HiteshRohira/t3-frontends/tree/main/frontends/quiet"
    )
  ).toEqual([]);
});

test("a fork branch is accepted, even one in a folder or named like a short SHA", () => {
  expect(
    linkErrors("https://github.com/thelaggingway/t3code/tree/custom-frontend")
  ).toEqual([]);
  expect(
    linkErrors("https://github.com/someone/t3code/tree/feature/dark-sidebar")
  ).toEqual([]);
  expect(linkErrors("https://github.com/someone/t3code/tree/cafe1234")).toEqual(
    []
  );
});

test("a repository link follows its default branch and is accepted", () => {
  expect(
    linkErrors("https://github.com/juliobsz/minimal-usage-display")
  ).toEqual([]);
});

test("a resolved ref names a commit when the commit starts with it, from 4 hex digits", () => {
  expect(refIsCommitPrefix("789e", SHA)).toBe(true);
  expect(refIsCommitPrefix("789E13A19C", SHA)).toBe(true);
  expect(refIsCommitPrefix(SHA, SHA)).toBe(true);
  expect(refIsCommitPrefix("789", SHA)).toBe(false);
  expect(refIsCommitPrefix("cafe1234", SHA)).toBe(false);
  expect(refIsCommitPrefix("main", SHA)).toBe(false);
});
