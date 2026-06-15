---
name: Publishing Engine Architecture
description: Per-account parallel model with group deduplication across sessions
---

**Core Model:** Each EXECUTOR session publishes to ALL groups in its own synced list independently and in parallel. Sessions are NOT round-robin across groups.

**Group Deduplication:** Before publishing, a `groupClaimed` map is built: `groupTelegramId → first sessionId`. If a group appears in multiple sessions' lists, only the first session claims and publishes to it. Others skip it silently. This prevents double-posting.

**Why:** The user wants maximum coverage (every session working simultaneously on its own groups) but no duplicate messages in shared groups.

**Session-Group Relationship:**
- Groups have `memberSessions: string[]` — list of session IDs that are members
- Sessions have `syncedGroupsCount: number` — count updated after sync
- `POST /sessions/:id/sync-groups` triggers GramJS `getDialogs()` and upserts groups

**Simulation Mode:** When TELEGRAM_API_ID/TELEGRAM_API_HASH are missing, all GramJS calls are mocked. OTP verification creates fake groups (5-20 random groups per session). Message sends have 88% success rate simulation.

**Daily Limits:** Sessions track `dailyPostsSent` vs `maxDailyLimit` (default 40). Sessions at limit are excluded from campaigns.
