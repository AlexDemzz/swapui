// The scenes every listing is captured in, the same for stock T3 Code and for the listing.
// No step knows which listing it is looking at.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { PNG } from "pngjs";

import {
  changeBox,
  CELL,
  HEIGHT,
  MIN_CROP_WIDTH,
  RATIO,
  SCALE,
  WIDTH,
} from "./crop.mjs";
import { DEMO_THREADS } from "./demo-world.mjs";

const HERO = DEMO_THREADS.find((thread) => thread.hero);
// One finished thread for each other provider of the demo: providers report usage differently.
const PROVIDER_THREADS = [
  ...new Map(
    DEMO_THREADS.filter((thread) => thread.provider !== HERO.provider).map(
      (thread) => [thread.provider, thread]
    )
  ).values(),
];
// Open popups and dialogs: a change inside one is cropped to the whole element.
const OVERLAYS =
  '[role="dialog"], [role="menu"], [role="listbox"], [data-side][data-align]';
// The parts of T3 Code a change can sit in: the cover's area is the nearest one around the
// change. Most are T3 Code's own workspace areas. A change in none of them takes its scene's area.
const REGIONS = [
  ["command-palette", '[data-command-palette="true"]'],
  [
    "model-picker",
    "[data-model-picker-content], [data-model-picker-provider], [data-model-picker-effort]",
  ],
  ["thread-details", '[data-workspace-area="details"]'],
  ["right-panel", '[data-workspace-area="panel"]'],
  ["settings", '[data-app-modal]:has([data-workspace-area="settings-nav"])'],
  ["composer", '[data-slot="composer-shell"]'],
  ["sidebar", '[data-slot="sidebar"]'],
];
// The page always believes it runs on a Mac (see start), so its shortcuts take Cmd.
const MOD = "Meta";
const PAIRING_WAIT_MS = "6000";
const OPEN_WAIT_MS = "4500";
const SETTLE_WAIT_MS = "2000";

const lastLine = (result) => result.stdout.trim().split("\n").at(-1);

export const sceneDriver = (ab) => {
  const currentUrl = () => lastLine(ab("get", "url"));
  const evaluate = (script) =>
    JSON.parse(lastLine(ab("--json", "eval", script))).data.result;

  // Every capture sees the same clock (relative times like "1h" stay put), no blinking caret and
  // no motion. The page is told it runs on a Mac, where T3 Code is used, so covers show Mac
  // shortcuts whatever machine captures them.
  const start = ({ base, token, stableScript, frozenAt }) => {
    writeFileSync(
      stableScript,
      `(() => {
  const frozen = ${frozenAt};
  const NativeDate = Date;
  class FrozenDate extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [frozen])); }
    static now() { return frozen; }
  }
  globalThis.Date = FrozenDate;
  Object.defineProperty(Navigator.prototype, "platform", { get: () => "MacIntel" });
  const style = document.createElement("style");
  style.textContent = "*,*::before,*::after{caret-color:transparent!important}";
  // The parser replaces the document element this script starts with.
  document.addEventListener("DOMContentLoaded", () => document.head.append(style));
})();
`
    );
    ab(
      "--init-script",
      stableScript,
      "set",
      "viewport",
      String(WIDTH),
      String(HEIGHT),
      String(SCALE)
    );
    ab("set", "media", "dark", "reduced-motion");
    ab("open", `${base}/pair#token=${token}`);
    ab("wait", PAIRING_WAIT_MS);
    // T3 hides some thread details blocks by default. The demo user turns on the ones a listing
    // may extend. Machine load stays off: its live numbers differ per capture.
    ab(
      "eval",
      `const key = "t3code:client-settings:v1";
       const settings = JSON.parse(localStorage.getItem(key) ?? "{}");
       settings.threadDetailsItems = { ...settings.threadDetailsItems, usage: true, context: true };
       localStorage.setItem(key, JSON.stringify(settings));
       "ok"`
    );
  };

  const shortcut = (key) => () => ab("press", `${MOD}+${key}`);

  const openPicker = () =>
    ab(
      "eval",
      `document.querySelector('[data-chat-provider-model-picker="true"]')?.click(); "ok"`
    );

  // Created once, on stock, and every capture opens the same URLs: clicking "New thread" again
  // would add drafts to the sidebar and differ from one capture to the next.
  const createScenes = (base) => {
    ab("open", `${base}/`);
    ab("wait", "4000");
    ab("find", "text", HERO.title, "click");
    ab("wait", "2500");
    const thread = currentUrl();
    const providerThreads = Object.fromEntries(
      PROVIDER_THREADS.map((providerThread) => {
        ab("find", "text", providerThread.title, "click");
        ab("wait", "2500");
        return [
          `thread-${providerThread.provider}`,
          { url: currentUrl(), area: "thread" },
        ];
      })
    );
    ab("find", "role", "button", "click", "--name", "New thread");
    ab("wait", "1500");
    ab("find", "text", "No project", "click");
    ab("wait", "2500");
    ab("press", "Escape");
    const home = currentUrl();
    if (!home.includes("/draft/") || thread === home) {
      throw new Error(`couldn't set up the demo scenes (${thread}, ${home})`);
    }
    return {
      thread: { url: thread, area: "thread" },
      ...providerThreads,
      home: { url: home, area: "home" },
      // Usage and Settings open as modals, which the Escape every scene starts with would close.
      usage: {
        url: home,
        area: "usage",
        act: () => ab("find", "role", "button", "click", "--name", "Usage"),
      },
      settings: {
        url: home,
        area: "settings",
        act: () => ab("find", "role", "button", "click", "--name", "Settings"),
      },
      "command-palette": {
        url: home,
        area: "command-palette",
        act: shortcut("k"),
      },
      "model-picker": { url: home, area: "model-picker", act: openPicker },
      "model-picker-favorites": {
        url: home,
        area: "model-picker",
        act: () => {
          openPicker();
          ab("wait", "800");
          ab(
            "eval",
            `document.querySelector('[data-model-picker-provider="favorites"] button')?.click(); "ok"`
          );
        },
      },
      // Scenes that open a panel beside the thread take the thread's area: the panel's own area
      // comes from the region, so a timeline change seen with the panel open stays "thread".
      // The hero's project has an uncommitted change, so the diff isn't empty.
      diff: { url: thread, area: "thread", act: shortcut("d") },
      "thread-details": {
        url: thread,
        area: "thread",
        act: () =>
          ab(
            "find",
            "role",
            "button",
            "click",
            "--name",
            "Toggle thread details panel"
          ),
      },
    };
  };

  const snapshotStorage = () => evaluate("JSON.stringify({ ...localStorage })");

  // Panels a scene toggles are remembered in storage: every scene starts from the same snapshot.
  const restoreStorage = (snapshot) =>
    ab(
      "eval",
      `localStorage.clear(); sessionStorage.clear(); for (const [k, v] of Object.entries(${snapshot})) localStorage.setItem(k, v); "ok"`
    );

  const overlayRects = () =>
    JSON.parse(
      evaluate(`JSON.stringify([...document.querySelectorAll(${JSON.stringify(OVERLAYS)})]
        .map((element) => element.getBoundingClientRect())
        .filter((rect) => rect.width > 40 && rect.height > 40)
        .map((rect) => ({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom })))`)
    );

  // The element the listing's demo script asks the cover to frame, when the scene shows it.
  const focusRect = () =>
    JSON.parse(
      evaluate(`(() => {
        const selector = globalThis.swapuiDemo?.focus;
        if (typeof selector !== "string") return "null";
        try {
          const rect = document.querySelector(selector)?.getBoundingClientRect();
          return JSON.stringify(rect?.width && rect.height
            ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }
            : null);
        } catch {
          return "null";
        }
      })()`)
    );

  // The largest element around a change that still fits the smallest crop, such as the panel
  // section or the toolbar it sits in, so a small change keeps its context. A change too large
  // for that gets the smallest element holding it instead, such as a docked composer whose
  // near-black edges the diff misses, so the crop doesn't cut through it.
  const containerRect = (box) => {
    const fits = {
      width: MIN_CROP_WIDTH / SCALE,
      height: MIN_CROP_WIDTH / RATIO / SCALE,
    };
    const slack = CELL / SCALE;
    const css = {
      left: box.left / SCALE,
      top: box.top / SCALE,
      right: box.right / SCALE,
      bottom: box.bottom / SCALE,
    };
    return JSON.parse(
      evaluate(`(() => {
        const box = ${JSON.stringify(css)};
        const fits = ${JSON.stringify(fits)};
        const slack = ${slack};
        const holds = (rect, give) =>
          rect.left <= box.left + give && rect.top <= box.top + give &&
          rect.right >= box.right - give && rect.bottom >= box.bottom - give;
        const plain = (rect) => ({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom });
        const large = box.right - box.left > fits.width || box.bottom - box.top > fits.height;
        let element = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
        let best = null;
        for (; element && element !== document.body; element = element.parentElement) {
          const rect = element.getBoundingClientRect();
          if (rect.width <= fits.width && rect.height <= fits.height) {
            if (holds(rect, 0)) best = plain(rect);
            continue;
          }
          if (!large) break;
          if (holds(rect, slack)) return JSON.stringify(plain(rect));
        }
        return JSON.stringify(best);
      })()`)
    );
  };

  const regionAt = (box) => {
    const center = {
      x: (box.left + box.right) / 2 / SCALE,
      y: (box.top + box.bottom) / 2 / SCALE,
    };
    return JSON.parse(
      evaluate(`(() => {
        const regions = ${JSON.stringify(REGIONS)};
        let element = document.elementFromPoint(${center.x}, ${center.y});
        for (; element && element !== document.body; element = element.parentElement) {
          const found = regions.find(([, selector]) => element.matches(selector));
          if (found) return JSON.stringify(found[0]);
        }
        return "null";
      })()`)
    );
  };

  // The nearest card around a change (rounded, with a border or a shadow): a floating panel or
  // popover is shown whole, even when it's larger than the smallest crop.
  const surfaceRect = (box) => {
    const slack = CELL / SCALE;
    const css = {
      left: box.left / SCALE + slack,
      top: box.top / SCALE + slack,
      right: box.right / SCALE - slack,
      bottom: box.bottom / SCALE - slack,
    };
    return JSON.parse(
      evaluate(`(() => {
        const box = ${JSON.stringify(css)};
        let element = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
        for (; element && element !== document.body; element = element.parentElement) {
          const rect = element.getBoundingClientRect();
          if (rect.width > innerWidth * 0.6 || rect.height > innerHeight * 0.9) break;
          if (rect.left > box.left || rect.top > box.top || rect.right < box.right || rect.bottom < box.bottom) continue;
          const style = getComputedStyle(element);
          const rounded = parseFloat(style.borderTopLeftRadius) >= 4;
          const edged = parseFloat(style.borderTopWidth) > 0 || style.boxShadow !== "none";
          if (rounded && edged) {
            return JSON.stringify({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom });
          }
        }
        return "null";
      })()`)
    );
  };

  // Screenshots every scene into dir. With stockDir, the page's layout around what changed is
  // recorded too, while the scene is still open.
  const capture = (scenes, snapshot, dir, stockDir) => {
    mkdirSync(dir, { recursive: true });
    for (const [name, scene] of Object.entries(scenes)) {
      ab("set", "viewport", String(WIDTH), String(HEIGHT), String(SCALE));
      restoreStorage(snapshot);
      ab("open", scene.url);
      ab("wait", OPEN_WAIT_MS);
      ab("press", "Escape");
      scene.act?.();
      ab("wait", SETTLE_WAIT_MS);
      ab("mouse", "move", String(WIDTH - 1), String(HEIGHT - 1));
      ab("wait", "600");
      const shot = path.join(dir, `${name}.png`);
      ab("screenshot", shot);
      if (!existsSync(shot)) {
        throw new Error(`the browser didn't capture the ${name} scene`);
      }
      const stockShot = stockDir && path.join(stockDir, `${name}.png`);
      const change = stockShot
        ? changeBox(
            PNG.sync.read(readFileSync(stockShot)),
            PNG.sync.read(readFileSync(shot))
          )
        : null;
      const layout = {
        overlays: overlayRects(),
        container: change?.box ? containerRect(change.box) : null,
        surface: change?.box ? surfaceRect(change.box) : null,
        region: change?.box ? regionAt(change.box) : null,
        focus: focusRect(),
      };
      writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(layout));
    }
  };

  return { start, createScenes, snapshotStorage, capture };
};
