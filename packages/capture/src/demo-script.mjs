// A listing's demo script gives its feature the data it needs to show: the author's demo.js, or
// else Swapui's own demos/<slug>.js in this package. It runs in the listing's page before the
// frontend loads. Stock T3 Code never runs it, so what it brings counts as the listing's change.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { PACKAGE_DIR } from "./config.mjs";
import { download } from "./t3code.mjs";

const SCRIPT = "swapui-demo.js";
const HEAD = "<head>";

const readScript = (file) => ({
  from: file,
  code: readFileSync(file, "utf-8"),
});

// file is a script given by hand, to try one out. The author's goes before Swapui's.
export const demoScriptFor = async ({ file, demo, slug }) => {
  if (file) {
    return readScript(file);
  }
  if (demo) {
    return { from: demo, code: await download(demo) };
  }
  const own = path.join(PACKAGE_DIR, "demos", `${slug}.js`);
  return slug && existsSync(own) ? readScript(own) : null;
};

// The keys T3 Code's sidebar gives projects without a git remote, as derivePhysicalProjectKey in
// its packages/client-runtime/src/state/projectGrouping.ts builds them.
const projectsOf = async ({ base, workspaces }) => {
  const response = await fetch(`${base}/.well-known/t3/environment`);
  if (!response.ok) {
    throw new Error(`the demo environment answered ${response.status}`);
  }
  const { environmentId } = await response.json();
  return Object.fromEntries(
    Object.entries(workspaces).map(([name, dir]) => [
      name,
      { key: `${environmentId}:${dir}` },
    ])
  );
};

export const addDemoScript = async ({ code, dist, demo }) => {
  const index = path.join(dist, "index.html");
  const html = readFileSync(index, "utf-8");
  if (!html.includes(HEAD)) {
    throw new Error("the listing's index.html has no <head> for its demo");
  }
  const swapuiDemo = JSON.stringify({ projects: await projectsOf(demo) });
  writeFileSync(path.join(dist, SCRIPT), code);
  // Two scripts, so the frontend finds swapuiDemo even when the demo script throws.
  writeFileSync(
    index,
    html.replace(
      HEAD,
      () =>
        `${HEAD}<script>globalThis.swapuiDemo = ${swapuiDemo};</script><script src="/${SCRIPT}"></script>`
    )
  );
};
