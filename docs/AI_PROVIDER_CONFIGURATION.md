# AI Provider Configuration

**Canonical contract for all NABTA AI modules.**
Server-side only. Never expose these values through `NEXT_PUBLIC_` variables.

## Provider selection

`AI_PROVIDER` is explicit:

| Value | Behavior |
|---|---|
| `mock` | Deterministic mock. No credentials and no network calls. |
| `openai` | Live OpenAI-compatible provider. Requires the settings below. |
| `openai-compatible` | Legacy alias for `openai`. |
| `gemini` | Live Gemini provider. Requires a key and model. |
| unset | Mock, for backward-compatible local development. |

A requested live provider never silently falls back to mock. Missing configuration raises
an actionable error.

## Canonical settings

| Variable | Required for live | Purpose |
|---|---|---|
| `AI_API_KEY` | OpenAI/Gemini | Server-side API key |
| `AI_MODEL` | yes | Exact provider model ID |
| `AI_BASE_URL` | no | OpenAI-compatible base URL; defaults to `https://api.openai.com/v1` |

## Legacy aliases

`OPENAI_API_KEY`, `OPENAI_MODEL`, and `OPENAI_BASE_URL` remain accepted when the canonical
variable is absent. This preserves existing local configuration.

- If both forms are set to the same value, the canonical form is used.
- If both forms are set to different values, configuration fails closed.
- No secret value is included in an error message.

## Lesson-context tuning

These optional settings remain specific to the OpenAI lesson-context adapter:

- `OPENAI_MAX_OUTPUT_TOKENS`
- `OPENAI_MAX_RESPONSE_BYTES`
- `OPENAI_TIMEOUT_MS`
- `OPENAI_MAX_ATTEMPTS`
- `OPENAI_PRICE_INPUT_PER_M`
- `OPENAI_PRICE_OUTPUT_PER_M`

The OpenAI lesson-context adapter strictly validates `AI_BASE_URL` (or its legacy alias)
against the official `https://api.openai.com/v1` endpoint.

## Fail-closed rules

- `AI_PROVIDER=openai` without a key or model raises an error.
- `AI_PROVIDER=gemini` without a key or model raises an error.
- Unknown provider names raise an error.
- Conflicting canonical/legacy values raise an error.
- Mock mode never calls `fetch` and never requires credentials.

## Local verification

Run the deterministic provider/configuration checks:

```bash
npm run check:ai
```

This does not make paid API calls. Do not run `check:live` or the live smoke script without
explicit budget authorization. The live provider script is deliberately blocked unless the
operator supplies `--confirm-live`:

```bash
npm run check:live -- --confirm-live
```

`live_lesson_context_smoke.cjs` is additionally blocked unless
`CONFIRM_LIVE_SPEND=1` is set. Neither guard authorizes spending; owner approval is still
required.
