---
name: Telegram Publisher Architecture
description: Key architectural decisions for the Telegram Smart Publisher full-stack app
---

## Storage
- Uses JSON file store (no MongoDB/Postgres needed) — files live in `artifacts/api-server/data/`
- Collections: sessions.json, groups.json, bots.json, ads.json, publish_logs.json, scout_reports.json, ai_messages.json
- Store helpers in `artifacts/api-server/src/lib/store.ts`: findAll, findById, insertOne, updateOne, deleteOne, generateId, now

**Why:** User wanted free/zero-cost setup. JSON file store works immediately with no external service. Can migrate to MongoDB by swapping store.ts.

**How to apply:** Add new entity types by creating a new route file + using the store helpers. Never import @workspace/db (Drizzle/Postgres) in api-server routes.

## Publishing Engine
- `publish/start` runs async simulation in background — real Telegram MTProto not yet integrated
- Round-robin sessions across groups; random delay between 60-120 seconds (scaled for demo)
- publishState is in-memory (resets on restart) — logs persist in publish_logs.json

**Why:** Telegram's GramJS integration is complex; simulation lets the UI be fully functional first.

## Session Types
- SCOUT: read-only monitoring, expendable — used for pre-flight checks
- EXECUTOR: actual publishing — protected, max 40 posts/day enforced in logic

## AI Chat
- Built-in rule-based responses (no external LLM needed) with bypass strategy tips in Arabic
- History persisted in ai_messages.json (last 50 messages shown)

## Guard Bot Bypass Strategies
- Zero-width characters (\u200c) injected between letters of blocked keywords
- Synonym replacement (إعلان → إشعار, etc.)
- Arabic/Persian lookalike character swaps (ک vs ك)
