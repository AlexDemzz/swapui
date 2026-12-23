// CPU, memory and disk are the capturing machine's own, so this turns them off, as the bar's + menu does.
localStorage.setItem("t3code:thread-bar:hidden", JSON.stringify(["load"]));

// The bar's right-hand end, in a scene where the composer sits above it rather than the details panel.
globalThis.swapuiDemo.focus =
  'body:not(:has([data-workspace-area="details"])) footer[aria-label="Thread status"] .flex-1 ~ :last-child';
