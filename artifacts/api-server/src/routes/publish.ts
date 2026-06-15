import { Router, type IRouter } from "express";
import { findAll, findById, updateOne, insertOne, generateId, now } from "../lib/store.js";
import { StartPublishingBody } from "@workspace/api-zod";
import { sendMessage, sleep, isSimulationMode } from "../lib/telegram-client.js";
import type { Session } from "./sessions.js";
import type { Group } from "./groups.js";

const router: IRouter = Router();

// ─── State ────────────────────────────────────────────────────────────────────

interface SessionProgress {
  sessionId: string;
  sessionName: string;
  totalGroups: number;
  publishedCount: number;
  failedCount: number;
  currentGroup: string | null;
  done: boolean;
}

interface PublishState {
  isRunning: boolean;
  totalGroups: number;
  publishedCount: number;
  failedCount: number;
  currentGroup: string | null;
  campaignId: string | null;
  sessionProgress: Record<string, SessionProgress>;
}

interface PublishLog {
  id: string;
  sessionName: string | null;
  groupName: string;
  adTitle: string | null;
  messageLink: string | null;
  status: "SUCCESS" | "FAILED" | "DELETED_BY_BOT" | "BLOCKED";
  errorMessage: string | null;
  timestamp: string;
}

let state: PublishState = {
  isRunning: false,
  totalGroups: 0,
  publishedCount: 0,
  failedCount: 0,
  currentGroup: null,
  campaignId: null,
  sessionProgress: {},
};

let abortFlag = false;

// ─── Core Publishing Logic ────────────────────────────────────────────────────

async function runCampaign(
  adText: string,
  adTitle: string,
  sessions: Session[],
  delayMinSec: number,
  delayMaxSec: number,
  allowedGroupIds?: Set<string> | null
): Promise<void> {
  const allGroups = findAll<Group>("groups");

  const groupClaimed = new Map<string, string>();
  const sessionGroupMap: Map<string, Group[]> = new Map();

  for (const session of sessions) {
    let sessionGroups = allGroups.filter(g =>
      (g.memberSessions ?? []).includes(session.id) && g.canSendMessages
    );

    // Filter to specific allowed groups if provided
    if (allowedGroupIds && allowedGroupIds.size > 0) {
      sessionGroups = sessionGroups.filter(g => allowedGroupIds.has(g.id));
    }

    const unclaimedGroups: Group[] = [];
    for (const group of sessionGroups) {
      const gKey = group.telegramId ?? group.groupId ?? group.id;
      if (!groupClaimed.has(gKey)) {
        groupClaimed.set(gKey, session.id);
        unclaimedGroups.push(group);
      }
    }

    sessionGroupMap.set(session.id, unclaimedGroups);
    state.sessionProgress[session.id] = {
      sessionId: session.id,
      sessionName: session.sessionName,
      totalGroups: unclaimedGroups.length,
      publishedCount: 0,
      failedCount: 0,
      currentGroup: null,
      done: false,
    };
  }

  const total = Array.from(sessionGroupMap.values()).reduce((s, g) => s + g.length, 0);
  state.totalGroups = total;

  await Promise.allSettled(
    sessions.map(async (session) => {
      const groups = sessionGroupMap.get(session.id) ?? [];
      const progress = state.sessionProgress[session.id];

      for (const group of groups) {
        if (abortFlag) break;

        progress.currentGroup = group.groupName;
        state.currentGroup = group.groupName;

        const delaySec = Math.random() * (delayMaxSec - delayMinSec) + delayMinSec;
        const delayMs = isSimulationMode() ? delaySec * 80 : delaySec * 1000;
        await sleep(delayMs);

        if (abortFlag) break;

        const groupRef = group.telegramId ?? group.groupId;
        const result = await sendMessage(
          session.id,
          session.phone,
          session.sessionStr ?? "",
          session.deviceModel ?? "iPhone 14",
          groupRef ?? group.id,
          adText
        );

        const messageLink = result.messageId && group.groupUsername
          ? `https://t.me/${group.groupUsername.replace("@", "")}/${result.messageId}`
          : null;

        const logStatus: PublishLog["status"] = result.success
          ? "SUCCESS"
          : result.error?.includes("WRITE_FORBIDDEN") || result.error?.includes("BANNED")
            ? "BLOCKED"
            : "FAILED";

        const log: PublishLog = {
          id: generateId(),
          sessionName: session.sessionName,
          groupName: group.groupName,
          adTitle,
          messageLink,
          status: logStatus,
          errorMessage: result.error ?? null,
          timestamp: now(),
        };

        insertOne("publish_logs", log);

        if (result.success) {
          progress.publishedCount++;
          state.publishedCount++;
          updateOne<{ id: string; lastPostedAt: string; postCountToday: number }>("groups", group.id, {
            lastPostedAt: now(),
            postCountToday: (findById<Group>("groups", group.id)?.postCountToday ?? 0) + 1,
          });
        } else {
          progress.failedCount++;
          state.failedCount++;
          if (result.error?.includes("BANNED") || result.error?.includes("USER_BANNED")) {
            updateOne<Session>("sessions", session.id, { status: "BANNED" });
            break;
          }
        }

        updateOne<Session>("sessions", session.id, {
          dailyPostsSent: (findById<Session>("sessions", session.id)?.dailyPostsSent ?? 0) + 1,
        });
      }

      progress.currentGroup = null;
      progress.done = true;
    })
  );

  state.isRunning = false;
  state.currentGroup = null;
}

// ─── Routes ──────────────────────────────────────────────────────────────────

router.get("/publish/status", async (req, res): Promise<void> => {
  res.json({
    isRunning: state.isRunning,
    totalGroups: state.totalGroups,
    publishedCount: state.publishedCount,
    failedCount: state.failedCount,
    currentGroup: state.currentGroup,
    sessionProgress: state.sessionProgress,
  });
});

router.get("/publish/logs", async (req, res): Promise<void> => {
  const logs = findAll<PublishLog>("publish_logs")
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 100);
  res.json(logs);
});

router.post("/publish/start", async (req, res): Promise<void> => {
  const parsed = StartPublishingBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  if (state.isRunning) {
    res.json({ success: false, message: "هناك حملة نشر تعمل بالفعل. أوقفها أولاً." });
    return;
  }

  const {
    adId,
    sessionIds,
    groupIds,
    excludedGroupIds,
    delayMin = 60,
    delayMax = 120,
    variantIndex,
    allowScouts = false,
  } = parsed.data;

  const ad = findById<{ id: string; title: string; originalText: string; variants: { text: string; status: string }[] }>("ads", adId);
  if (!ad) {
    res.status(404).json({ error: "الإعلان غير موجود" });
    return;
  }

  // Pick text: use variantIndex if provided, else pick first SAFE variant, else original
  let adText: string;
  if (variantIndex !== undefined && variantIndex >= 0 && ad.variants?.[variantIndex]) {
    adText = ad.variants[variantIndex].text;
  } else {
    const bestVariant = ad.variants?.find(v => v.status === "SAFE");
    adText = bestVariant?.text ?? ad.originalText;
  }

  // Get sessions: EXECUTOR always included; SCOUT included if allowScouts=true
  const allSessions = findAll<Session>("sessions");
  let targetSessions = allSessions.filter(s =>
    s.status === "ACTIVE" &&
    (s.accountType === "EXECUTOR" || (allowScouts && s.accountType === "SCOUT"))
  );

  if (sessionIds && sessionIds.length > 0) {
    targetSessions = targetSessions.filter(s => sessionIds.includes(s.id));
  }

  if (targetSessions.length === 0) {
    res.status(400).json({ error: allowScouts ? "لا توجد حسابات نشطة. أضف حسابات نشر أو كشافة." : "لا توجد حسابات نشر نشطة. أضف حسابات أو تحقق من حالتها." });
    return;
  }

  const eligibleSessions = targetSessions.filter(s => (s.dailyPostsSent ?? 0) < (s.maxDailyLimit ?? 40));
  if (eligibleSessions.length === 0) {
    res.status(400).json({ error: "جميع الحسابات وصلت للحد اليومي. حاول مجدداً غداً." });
    return;
  }

  // Build allowed groups set
  const allGroups = findAll<Group>("groups");
  let allowedGroupIds: Set<string> | null = null;

  if (groupIds && groupIds.length > 0) {
    // Specific groups requested
    const excludedSet = new Set(excludedGroupIds ?? []);
    allowedGroupIds = new Set(groupIds.filter(id => !excludedSet.has(id)));
  } else if (excludedGroupIds && excludedGroupIds.length > 0) {
    // All groups minus excluded
    const excludedSet = new Set(excludedGroupIds);
    allowedGroupIds = new Set(
      allGroups
        .filter(g => !excludedSet.has(g.id) && g.canSendMessages)
        .map(g => g.id)
    );
  }

  // Count total unique groups
  const seenGroupIds = new Set<string>();
  let totalUniqueGroups = 0;
  for (const session of eligibleSessions) {
    let sessionGroups = allGroups.filter(g => (g.memberSessions ?? []).includes(session.id) && g.canSendMessages);
    if (allowedGroupIds) sessionGroups = sessionGroups.filter(g => allowedGroupIds!.has(g.id));
    for (const g of sessionGroups) {
      const gKey = g.telegramId ?? g.groupId ?? g.id;
      if (!seenGroupIds.has(gKey)) { seenGroupIds.add(gKey); totalUniqueGroups++; }
    }
  }

  if (totalUniqueGroups === 0) {
    res.status(400).json({ error: "لا توجد مجموعات للنشر. تحقق من المجموعات المختارة أو قم بالمزامنة أولاً." });
    return;
  }

  abortFlag = false;
  state = {
    isRunning: true,
    totalGroups: totalUniqueGroups,
    publishedCount: 0,
    failedCount: 0,
    currentGroup: null,
    campaignId: generateId(),
    sessionProgress: {},
  };

  req.log.info({ adId, sessionCount: eligibleSessions.length, totalGroups: totalUniqueGroups, allowScouts, variantIndex }, "Campaign started");

  runCampaign(adText, ad.title, eligibleSessions, delayMin, delayMax, allowedGroupIds).catch(err => {
    req.log.error({ err }, "Campaign error");
    state.isRunning = false;
  });

  const scoutCount = eligibleSessions.filter(s => s.accountType === "SCOUT").length;
  const executorCount = eligibleSessions.filter(s => s.accountType === "EXECUTOR").length;

  res.json({
    success: true,
    message: `بدأت الحملة: ${executorCount} منفذ${scoutCount ? ` + ${scoutCount} كشاف` : ""}، ${totalUniqueGroups} مجموعة فريدة`,
  });
});

router.post("/publish/stop", async (req, res): Promise<void> => {
  if (!state.isRunning) {
    res.json({ success: false, message: "لا توجد حملة نشر نشطة" });
    return;
  }

  abortFlag = true;
  state.isRunning = false;
  req.log.info("Campaign stopped by user");
  res.json({ success: true, message: "تم إيقاف الحملة." });
});

export default router;
