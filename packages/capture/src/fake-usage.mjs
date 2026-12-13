// Deterministic Claude Code and Codex logs in the demo's isolated HOME, so T3's usage scan has the
// same months of activity in every capture. Nothing here comes from a real account.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const DAYS = 120;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

const usage = (u) => ({
  input_tokens: u.input,
  cached_input_tokens: u.cached,
  cache_write_input_tokens: 0,
  output_tokens: u.output,
  reasoning_output_tokens: 0,
  total_tokens: u.input + u.output,
});

export const writeFakeUsage = (home, endDay) => {
  const end = new Date(`${endDay}T18:00:00Z`).getTime();
  let seed = 7;
  const random = () => {
    seed = (seed * 16_807) % 2_147_483_647;
    return seed / 2_147_483_647;
  };

  const claudeLines = [];
  const codexDays = new Map();

  for (let day = DAYS; day >= 0; day -= 1) {
    const date = new Date(end - day * DAY_MS);
    const weekday = date.getUTCDay();
    const busy = weekday === 0 || weekday === 6 ? 0.25 : 1;
    const requests = Math.round((6 + random() * 30) * busy);
    for (let index = 0; index < requests; index += 1) {
      const at = new Date(
        date.getTime() - random() * 9 * HOUR_MS
      ).toISOString();
      const input = Math.round(800 + random() * 6000);
      const read = Math.round(20_000 + random() * 180_000);
      const output = Math.round(300 + random() * 4000);
      claudeLines.push(
        JSON.stringify({
          type: "assistant",
          timestamp: at,
          requestId: `req_${day}_${index}`,
          message: {
            id: `msg_${day}_${index}`,
            model: random() > 0.3 ? "claude-opus-5-5" : "claude-sonnet-5-5",
            usage: {
              input_tokens: input,
              cache_read_input_tokens: read,
              cache_creation_input_tokens: Math.round(input / 2),
              output_tokens: output,
            },
          },
        })
      );
      if (random() > 0.55) {
        const key = date.toISOString().slice(0, 10);
        // Codex counts cached tokens inside input_tokens.
        codexDays.set(key, [
          ...(codexDays.get(key) ?? []),
          { at, input: input * 3 + read, cached: read, output: output * 2 },
        ]);
      }
    }
  }

  const claudeDir = path.join(home, ".claude", "projects", "-demo-lumen");
  mkdirSync(claudeDir, { recursive: true });
  writeFileSync(
    path.join(claudeDir, "demo-session.jsonl"),
    `${claudeLines.join("\n")}\n`
  );

  for (const [key, list] of codexDays) {
    const [year, month, dayOfMonth] = key.split("-");
    const dir = path.join(home, ".codex", "sessions", year, month, dayOfMonth);
    mkdirSync(dir, { recursive: true });
    let total = { input: 0, cached: 0, output: 0 };
    const lines = [
      JSON.stringify({
        type: "session_meta",
        timestamp: list[0].at,
        payload: { id: `demo-${key}`, model_provider: "openai" },
      }),
      JSON.stringify({
        type: "turn_context",
        timestamp: list[0].at,
        payload: { model: "gpt-6.2-sol", turn_id: `turn-${key}` },
      }),
    ];
    for (const item of list) {
      total = {
        input: total.input + item.input,
        cached: total.cached + item.cached,
        output: total.output + item.output,
      };
      lines.push(
        JSON.stringify({
          type: "event_msg",
          timestamp: item.at,
          payload: {
            type: "token_count",
            info: {
              last_token_usage: usage(item),
              total_token_usage: usage(total),
            },
          },
        })
      );
    }
    writeFileSync(
      path.join(dir, `rollout-${key}-demo.jsonl`),
      `${lines.join("\n")}\n`
    );
  }
};
