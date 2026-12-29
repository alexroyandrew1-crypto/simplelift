# Workers AI for My Bench Pad AI plans

Workers AI is now the primary provider for the AI plan routes. xAI Grok stays as the fallback.

| Route | Feature | Workers AI model (default) |
| --- | --- | --- |
| POST /ai/plan | Build a plan from the guided questions | `CF_AI_MODEL` = `@cf/google/gemma-4-26b-a4b-it` |
| POST /ai/plan with `edit` | Edit a plan with AI ("swap squats for leg press") | `CF_AI_MODEL` |
| POST /ai/parse | Read a pasted plan | `CF_AI_MODEL` |
| POST /ai/parse-image | Read a plan from photos/screenshots | `CF_AI_VISION_MODEL` = `@cf/google/gemma-4-26b-a4b-it` |

## Why Gemma 4 26B A4B

- It is in the current catalog, takes text and images, and supports JSON output. It is not on Cloudflare's paid-only model list.
- It is a mixture-of-experts model with about 4B active parameters, so it costs little: 9,091 neurons per 1M input tokens and 27,273 per 1M output tokens.
- `@cf/meta/llama-3.1-8b-instruct-fp8-fast` is no longer in the catalog (the model page says it is deprecated or removed).
- Measured on the remote binding on Dec 25, 2026: with default thinking, Gemma 4 took 45-80 s per plan, longer than the app's 50 s client timeout. With `chat_template_kwargs.enable_thinking = false` it took about 5-39 s. GLM-4.7-flash took 68 s, Llama 4 Scout took 100 s, and GPT-OSS-20b used its whole 4,000-token budget on reasoning.

The request asks for `response_format: json_object` and puts the plan JSON schema in the system prompt. `CF_AI_JSON_MODE=json_schema` sends the schema as `response_format` instead, and `none` sends no response format. `CF_AI_THINKING=on` leaves thinking on.

The answer is parsed (plain, fenced, or with text around it). Common drift is mapped onto the schema: `day` used as the day name, `reps` used instead of repMin/repMax, and days returned as an object keyed by weekday. The result is checked for the plan shape and then run through the existing `normPlan` clamping.

## Fallback

1. Workers AI is tried first when the `AI` binding exists and `AI_PROVIDER` is not `xai`.
2. If the output is invalid, Workers AI is retried once.
3. Grok answers instead when Workers AI errors, times out, hits the daily neuron limit, is over our own daily neuron budget (`CF_AI_DAILY_NEURONS`, default 10000, `0` = off), or is still invalid after the retry.
4. If Grok is not available (no key, `AI_PROVIDER=workers`, or the xAI spend cap is reached), the user gets the same 502/503 as before and the app uses its built-in builder.
5. The xAI spend cap only blocks Grok. Workers AI keeps answering after the cap is reached.

The per-user daily limit (`AI_DAILY_LIMIT`) and the global daily limit are unchanged. One request counts once, including retries and fallback.

## Usage tracking

`migrations/0012_workers_ai.sql` adds `ai_cf_usage`: neurons, calls, estimated USD micros and Grok fallbacks per UTC day. Neurons come from the `usage.neurons` value Workers AI returns. If that value is missing, they are estimated from tokens and the model's rates. The estimated cost uses $0.011 per 1,000 neurons plus a 20% margin. It is what the usage would cost above the free daily allocation. `GET /ai/budget` and admin AI status include a `workers_ai` block.

The migration is optional. Without it, AI still works, but Workers AI usage is not recorded and our own daily neuron budget is not enforced. Cloudflare still enforces its own daily limit, and that error falls back to Grok.

## Measured usage (Dec 25, 2026, remote Workers AI)

Two full eval runs, one photo import and a few debug calls used 1,004 neurons over 26 Workers AI calls, about 39 neurons per call. At that rate the free 10,000 neurons per day covers about 250 calls. Allowing for retries and bigger plans, plan on roughly 150-250 AI requests per day. Above the free allocation, 39 neurons costs about $0.0004 per request at $0.011 per 1,000 neurons.

Each user is still limited to `AI_DAILY_LIMIT` (5) AI requests per day.

## Eval

```
cd worker
npx wrangler d1 execute simplelift --local --file schema.sql
for f in migrations/*.sql; do npx wrangler d1 execute simplelift --local --file $f; done
# remote Workers AI, local D1 (do NOT use `wrangler dev --remote`: that also points D1 at the remote database)
sed 's/^binding = "AI"$/binding = "AI"\nremote = true/' wrangler.toml > .wrangler-eval.toml
npx wrangler dev --config .wrangler-eval.toml --port 8797 --var AI_DAILY_LIMIT:100 --var AI_GLOBAL_DAILY_LIMIT:1000
# another terminal
node scripts/eval-ai.mjs --url http://127.0.0.1:8797
# offline plumbing check with mocked Workers AI
node scripts/eval-ai.mjs --mock
```

There are 10 cases: 3 guided-question builds, 4 pasted plans (dash list, chat paragraph, table, noisy OCR) and 3 edits ("swap squats for leg press", "make it 4 days", "no running").
