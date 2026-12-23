import { expect, test } from "vitest";

import {
  folderChoices,
  foldersToCopy,
  leftOutOf,
  likelyPatch,
  patchChoices,
} from "./install-files";

const patchAdding = (file: string, ...lines: string[]) =>
  `diff --git a/${file} b/${file}
--- a/${file}
+++ b/${file}
@@ -1 +1,${lines.length + 1} @@
 stock
${lines.map((line) => `+${line}`).join("\n")}
`;

// The shape of github.com/SoulSniper-V2/captains.
const CAPTAINS = [
  "README.md",
  "install.sh",
  "media/window.webp",
  "src/captains/CaptainSidebar.tsx",
  "src/captains/captains.logic.ts",
  "src/patches/0.1.17.patch",
  "src/patches/0.1.18-nightly.20261223.6652.patch",
  "theme/moonlight.json",
  "theme/moonlight.png",
];

test("a patch per version and a folder its script copies are found from the patch alone", () => {
  const patch = likelyPatch(patchChoices(CAPTAINS));
  expect(patch).toMatchObject({ path: "src/patches", kind: "versions" });

  const copy = foldersToCopy(
    [
      patchAdding(
        "apps/web/src/components/Sidebar.tsx",
        'import { CaptainSidebar } from "./captains/CaptainSidebar";',
        'import { useSidebar } from "./ui/sidebar";'
      ),
    ],
    CAPTAINS
  );
  expect(copy).toEqual([
    { from: "src/captains", to: "apps/web/src/components/captains" },
  ]);
  expect(leftOutOf(CAPTAINS, { patches: "src/patches", copy })).toEqual([
    "install.sh",
    "theme",
  ]);
  expect(folderChoices(CAPTAINS)).toEqual([{ path: "src/captains", files: 2 }]);
});

test("an overlay that mirrors T3 Code is copied from where it mirrors it", () => {
  const files = [
    "t3code.patch",
    "overlay/apps/web/src/openbot/chat/Chat.tsx",
    "overlay/scripts/build.mjs",
  ];
  expect(
    foldersToCopy(
      [
        patchAdding(
          "apps/web/src/routes/_chat.tsx",
          'const Chat = lazy(() => import("../openbot/chat/Chat"));'
        ),
      ],
      files
    )
  ).toEqual([
    { from: "overlay/apps/web/src/openbot", to: "apps/web/src/openbot" },
  ]);
});

test("a folder imported by its index is copied whole", () => {
  const files = ["src/bots/index.ts", "src/bots/Bots.tsx"];
  for (const specifier of ["./bots", "./bots/index"]) {
    expect(
      foldersToCopy(
        [
          patchAdding(
            "apps/web/src/components/Sidebar.tsx",
            `import { Bots } from "${specifier}";`
          ),
        ],
        files
      )
    ).toEqual([{ from: "src/bots", to: "apps/web/src/components/bots" }]);
  }
});

test("an import that leaves apps/web copies nothing", () => {
  expect(
    foldersToCopy(
      [
        patchAdding(
          "apps/web/vite.config.ts",
          'import { helper } from "../tools/helper";'
        ),
      ],
      ["tools/helper.ts"]
    )
  ).toEqual([]);
});

test("a file the patch adds itself needs no folder", () => {
  const patch = `${patchAdding("apps/web/src/main.tsx", 'import "./bots/setup";')}${patchAdding("apps/web/src/bots/setup.ts", "export {};")}`;
  expect(foldersToCopy([patch], ["old/bots/setup.ts"])).toEqual([]);
});

test("a series is taken whole, and patches in several places are left to choose", () => {
  const series = patchChoices([
    "mods/01-sidebar.patch",
    "mods/02-composer.patch",
  ]);
  expect(likelyPatch(series)).toMatchObject({ path: "mods", kind: "all" });
  expect(series.map((choice) => choice.path)).toEqual([
    "mods",
    "mods/01-sidebar.patch",
    "mods/02-composer.patch",
  ]);
  expect(
    likelyPatch(patchChoices(["dark/theme.patch", "light/theme.patch"]))
  ).toBeNull();
});
