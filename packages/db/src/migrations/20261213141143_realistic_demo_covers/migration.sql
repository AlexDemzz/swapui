-- Captures from the realistic demo world: real Claude Code and Codex CLIs on a fake LLM backend, quotas from a demo CLIProxyAPI hub (capture-lab, T3 Code 0.1.16).
UPDATE `frontend` SET `cover_url` = '/generated/' || `slug` || '.png', `cover_state` = 'generated' WHERE `slug` IN ('recent-models', 'speed-and-cache', 'usage-rings', 'quiet');
