// The demo world every capture runs in: the same threads, on real providers and models,
// with the replies the fake LLM backend streams back. Shared by every listing.

export const DEMO_THREADS = [
  {
    project: "harbor",
    provider: "codex",
    model: "gpt-6.2-sol",
    title: "Audit rate limiter retry headers",
    prompt:
      "Check whether 429 responses always include Retry-After and summarize any gaps.",
    reply: `I checked every path that returns a 429.

- \`src/router.ts\` sets \`Retry-After\` from \`retryAfterSeconds\` (30s).
- The websocket upgrade path rejects with 429 but sends **no** \`Retry-After\`.
- Batch endpoints inherit the router header, so they are fine.

**Gap:** add the header to the upgrade rejection so clients back off the same way.`,
  },
  {
    project: "atelier",
    provider: "claudeAgent",
    model: "claude-sonnet-5-5",
    title: "Verify contrast tokens in dark mode",
    prompt:
      "Run the contrast check script against the dark palette and report any failures.",
    reply: `All dark tokens pass AA except two.

| Token | Ratio | Needs |
| --- | --- | --- |
| \`muted-foreground\` on \`card\` | 4.1:1 | 4.5:1 |
| \`border\` on \`background\` | 1.3:1 | 3:1 (UI) |

Raising \`muted-foreground\` to \`oklch(0.72 0 0)\` fixes the first; the border is decorative, so it can stay.`,
  },
  {
    project: "atelier",
    provider: "codex",
    model: "gpt-6.2-sol",
    title: "Tighten sidebar row density",
    prompt:
      "Review the sidebar row spacing and list what we should adjust for two-line rows.",
    reply: `Two-line rows feel loose because padding and line height stack.

1. Drop the row padding from \`py-2\` to \`py-1.5\`.
2. Set the meta line to \`leading-4\`.
3. Keep the 8px gap between the title and the meta line.

That saves 6px per row without touching the hit area.`,
  },
  {
    project: "lumen",
    provider: "claudeAgent",
    model: "claude-opus-5-5",
    title: "Add clamp helper and unit tests",
    prompt:
      "Add a clamp helper next to sum in src/math.ts and run the unit tests.",
    hero: true,
    reply: `## Done

I added \`clamp\` next to \`sum\` and the tests pass.

- Reads the manifest first
- Asks before it writes
- Streams a terminal result

\`\`\`ts
clamp(12, 0, 10); // 10
clamp(-3, 0, 10); // 0
\`\`\`

| Step | Tool | Result |
| --- | --- | --- |
| Read | \`read\` | 1 file |
| Edit | \`edit\` | +4 lines |
| Test | \`execute\` | 12 passed |`,
  },
];

const FALLBACK = "Done. Let me know if you want me to keep going.";

// Side calls (titles, summaries) get a short answer; a demo prompt gets its scripted reply.
export const replyFor = (prompt) =>
  DEMO_THREADS.find((thread) => prompt.includes(thread.prompt))?.reply ??
  FALLBACK;
