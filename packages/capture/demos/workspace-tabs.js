// On by default in the desktop app; the capture runs T3 Code in a browser.
localStorage.setItem("personal.workspaceTabs", "true");
localStorage.setItem("personal.workspaceTree", "true");

// The scene with a file's code on screen, framed from its tabs down.
globalThis.swapuiDemo.focus =
  "body:has([data-file-content-focus]) [data-right-panel-tabbar]";

const [, environmentId, threadId] = location.pathname
  .split("/")
  .map(decodeURIComponent);
const fileTab = (relativePath) => ({
  id: `file:${relativePath}`,
  kind: "file",
  relativePath,
  revealLine: null,
  revealRequestId: 0,
});

if (threadId && environmentId !== "draft") {
  localStorage.setItem(
    "t3code:right-panel-state:v2",
    JSON.stringify({
      state: {
        byThreadKey: {
          [`${environmentId}:${threadId}`]: {
            isOpen: true,
            activeSurfaceId: "file:src/math.ts",
            surfaces: [
              fileTab("src/math.ts"),
              fileTab("src/math.test.ts"),
              { id: "diff", kind: "diff" },
            ],
          },
        },
        threadPanelVisibilityByThreadKey: {},
      },
      version: 0,
    })
  );
}
