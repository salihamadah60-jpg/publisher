---
name: AI Provider Chain
description: Multi-key rotation system for AI providers in ads.ts; supports multiple keys per provider via numbered env vars.
---

# AI Provider Rotation System

**Why:** OpenRouter hit 402 (out of credits), original code had a broken fallback (only tried one provider, not all). Rebuilt as a full rotation engine.

**How it works (`artifacts/api-server/src/lib/ai-provider.ts`):**
- Reads keys from numbered env vars: `OPENROUTER_API_KEY`, `OPENROUTER_API_KEY_2`, `OPENROUTER_API_KEY_3`... same for `GEMINI_API_KEY` and `GITHUB_GPT`
- Maintains in-memory state per key: available / daily_limit / permanent_fail / temporary_fail
- Priority order: openrouter → gemini → github (all keys tried before moving to next provider)
- Falls back to Unicode obfuscation if ALL AI keys fail (never crashes the generate endpoint)

**Error classification:**
- OpenRouter 402 → `permanent` (credits exhausted, needs manual top-up — NOT daily renewable)
- Gemini 429 / RESOURCE_EXHAUSTED / quota → `daily` (resets ~25h after failure)
- GitHub GPT 429 / rate limit → `daily` (resets ~25h after failure)
- 401 / invalid key → `permanent` (both Gemini and GitHub)
- Any other network error → `temporary` (retries after 3 min)

**API endpoints added:**
- `GET /api/ads/ai-status` — returns pool status with each key's state + retryAfterMs
- `POST /api/ads/ai-reset-key` `{envName}` — manually reset a key's failure state
- `GET /api/ads/test-ai` — now shows which key was used + full pool status

**How to add more keys:**
- Add env var `GEMINI_API_KEY_2=...` for a second Google account
- Add `GITHUB_GPT_2=...` for a second GitHub account
- Up to `_20` suffix supported per provider

**Env vars currently configured (Replit secrets):**
- `OPENROUTER_API_KEY` — OpenRouter (NOT daily renewable, needs credits purchase)
- `GEMINI_API_KEY` — Google Gemini (daily renewable via new Google account)
- `GITHUB_GPT` — GitHub GPT-4o-mini (daily renewable via new GitHub account)
- `TELEGRAM_API_ID`, `TELEGRAM_API_HASH` — GramJS
- `MONGODB_URI` or `MONGODB_URL` — both checked in code (either works)
