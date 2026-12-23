// The attach button sits right above the bar's left end: centred on it, the cover shows the
// machine, the branch and its changes whole. With the details panel open, the composer moves away.
globalThis.swapuiDemo.focus =
  'body:not(:has([data-workspace-area="details"])) [data-slot="composer-shell"] button[aria-label^="Attach files"]';
