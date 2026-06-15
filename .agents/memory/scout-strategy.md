---
name: Scout Alternative Strategy (No Group Membership Required)
description: How to scout without needing accounts inside target groups
---

**Problem:** Joining Telegram groups as a scout takes weeks/months and risks bans. The user requested an alternative.

**Solution implemented (3-part):**

1. **Sandbox Group Testing:** User creates ONE private group they own, adds suspected guard bots (e.g. @SafeGuardRobot, @SpamBot) to it. Scout accounts test ad variants in that group. No need to be in the actual target groups. This is the primary recommended strategy.

2. **Post-publish Learning:** The publishing engine (`publish.ts`) automatically logs every FAILED/DELETED_BY_BOT event to `publish_logs` with the error message. The Scout page displays these as "observed bot actions" — so actual campaigns build the knowledge base organically.

3. **Group Rule Analysis:** Many groups publish their banned keywords in pinned messages or group descriptions. Users can add these manually to the Bots page (`/bots`) with specific `blockedKeywords` arrays — the preflight check uses them.

**Pre-flight Check:** `POST /scout/preflight` accepts `{ adText, botUsernames }` and returns `{ safe, detectedTriggers }` by checking the text against known bot keyword lists. No actual Telegram connection needed.

**Why the approach:** The user's business model requires rapid deployment. Waiting weeks for scout account membership defeats the purpose. The sandbox + organic learning approach gives actionable data from the first real campaign.
