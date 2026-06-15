import { Router, type IRouter } from "express";
import { findAll, findById, insertOne, updateOne, generateId, now } from "../lib/store.js";
import { RunPreflightBody, InitSandboxBody } from "@workspace/api-zod";
import { sendAndCheckDeletion, createSandboxGroup, addMemberToGroup, promoteToAdmin, isSimulationMode, sendMessage } from "../lib/telegram-client.js";

const router: IRouter = Router();

interface ScoutReport {
  id: string;
  scoutSession: string | null;
  botUsername: string;
  groupName: string | null;
  actionObserved: "DELETED_MESSAGE" | "BANNED_USER" | "WARNED_USER" | "UNKNOWN";
  triggerContent: string | null;
  timestamp: string;
}

interface Session {
  id: string;
  sessionName: string;
  phone: string;
  accountType: "SCOUT" | "EXECUTOR";
  status: string;
  sessionStr?: string | null;
  deviceModel?: string | null;
  syncedGroupsCount?: number;
}

interface SandboxSettings {
  id: string;
  sandboxGroupTelegramId: string | null;
  sandboxGroupTitle: string | null;
  sandboxCreatedAt: string | null;
}

// ─── Get sandbox status ───────────────────────────────────────────────────────

router.get("/scout/sandbox", async (req, res): Promise<void> => {
  const settings = findById<SandboxSettings>("settings", "global");
  const allSessions = findAll<Session>("sessions");
  const scoutCount = allSessions.filter(s => s.accountType === "SCOUT" && s.status === "ACTIVE").length;
  const bots = findAll<{ id: string }>("bots");

  res.json({
    initialized: !!settings?.sandboxGroupTelegramId,
    groupTelegramId: settings?.sandboxGroupTelegramId ?? null,
    groupTitle: settings?.sandboxGroupTitle ?? null,
    scoutCount,
    botCount: bots.length,
    createdAt: settings?.sandboxCreatedAt ?? null,
  });
});

// ─── Link existing group as sandbox ──────────────────────────────────────────

router.post("/scout/sandbox/link", async (req, res): Promise<void> => {
  const { groupId, groupTitle } = req.body as { groupId?: string; groupTitle?: string };
  if (!groupId) { res.status(400).json({ error: "groupId مطلوب" }); return; }

  const title = groupTitle ?? "Sandbox (ربط يدوي)";
  const existing = findById<SandboxSettings>("settings", "global");
  if (existing) {
    updateOne<SandboxSettings>("settings", "global", {
      sandboxGroupTelegramId: groupId,
      sandboxGroupTitle: title,
      sandboxCreatedAt: now(),
    });
  } else {
    insertOne("settings", { id: "global", sandboxGroupTelegramId: groupId, sandboxGroupTitle: title, sandboxCreatedAt: now() });
  }

  res.json({ initialized: true, groupTelegramId: groupId, groupTitle: title, createdAt: now() });
});

// ─── Add & promote bots to sandbox as admins ──────────────────────────────────

router.post("/scout/sandbox/add-bots", async (req, res): Promise<void> => {
  const { scoutSessionId } = req.body as { scoutSessionId?: string };
  if (!scoutSessionId) { res.status(400).json({ error: "scoutSessionId مطلوب" }); return; }

  const session = findById<Session>("sessions", scoutSessionId);
  const settings = findById<SandboxSettings>("settings", "global");
  if (!session) { res.status(404).json({ error: "الجلسة غير موجودة" }); return; }
  if (!settings?.sandboxGroupTelegramId) { res.status(400).json({ error: "لا توجد مجموعة Sandbox — أنشئها أو اربطها أولاً" }); return; }

  const groupId = settings.sandboxGroupTelegramId;
  const bots = findAll<{ id: string; botUsername: string }>("bots");
  const results: { bot: string; added: boolean; isAdmin: boolean; error?: string }[] = [];

  for (const bot of bots) {
    let added = false;
    let isAdmin = false;
    let error: string | undefined;

    // Step 1: add as member
    try {
      await addMemberToGroup(session.id, session.phone, session.sessionStr ?? "", session.deviceModel ?? "iPhone 14", groupId, bot.botUsername);
      added = true;
    } catch (err) {
      error = err instanceof Error ? err.message.slice(0, 100) : String(err);
    }

    // Step 2: promote to admin
    try {
      await promoteToAdmin(session.id, session.phone, session.sessionStr ?? "", session.deviceModel ?? "iPhone 14", groupId, bot.botUsername);
      isAdmin = true;
    } catch (err) {
      error = (error ? error + " | " : "") + (err instanceof Error ? err.message.slice(0, 100) : String(err));
    }

    results.push({ bot: bot.botUsername, added, isAdmin, error });
  }

  req.log.info({ results }, "Bots added/promoted in sandbox");
  res.json({ results });
});

// ─── Initialize sandbox ───────────────────────────────────────────────────────

router.post("/scout/sandbox/init", async (req, res): Promise<void> => {
  const parsed = InitSandboxBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { scoutSessionId } = parsed.data;
  const session = findById<Session>("sessions", scoutSessionId);

  if (!session) {
    res.status(404).json({ error: "الجلسة غير موجودة" });
    return;
  }

  if (session.accountType !== "SCOUT") {
    res.status(400).json({ error: "يجب استخدام حساب كشاف (SCOUT) لإنشاء مجموعة الاختبار" });
    return;
  }

  if (session.status !== "ACTIVE") {
    res.status(400).json({ error: "الجلسة غير نشطة. تحقق من حالتها أولاً." });
    return;
  }

  try {
    const { telegramId, title } = await createSandboxGroup(
      session.id,
      session.phone,
      session.sessionStr ?? "",
      session.deviceModel ?? "iPhone 14"
    );

    const existing = findById<SandboxSettings>("settings", "global");
    if (existing) {
      updateOne<SandboxSettings>("settings", "global", {
        sandboxGroupTelegramId: telegramId,
        sandboxGroupTitle: title,
        sandboxCreatedAt: now(),
      });
    } else {
      insertOne("settings", {
        id: "global",
        sandboxGroupTelegramId: telegramId,
        sandboxGroupTitle: title,
        sandboxCreatedAt: now(),
      });
    }

    // Try to add all existing bots to the sandbox
    const bots = findAll<{ id: string; botUsername: string }>("bots");
    for (const bot of bots) {
      try {
        await addMemberToGroup(
          session.id, session.phone, session.sessionStr ?? "", session.deviceModel ?? "iPhone 14",
          telegramId, bot.botUsername
        );
      } catch (err) {
        req.log.warn({ err, botUsername: bot.botUsername }, "Failed to add bot to sandbox");
      }
    }

    req.log.info({ telegramId, scoutSessionId, botCount: bots.length }, "Sandbox group created");

    const allSessions = findAll<Session>("sessions");
    const scoutCount = allSessions.filter(s => s.accountType === "SCOUT" && s.status === "ACTIVE").length;

    res.json({
      initialized: true,
      groupTelegramId: telegramId,
      groupTitle: title,
      scoutCount,
      botCount: bots.length,
      createdAt: now(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    req.log.error({ err: msg }, "Failed to create sandbox group");
    res.status(500).json({ error: `فشل إنشاء مجموعة الاختبار: ${msg}` });
  }
});

// ─── Scout reports ────────────────────────────────────────────────────────────

router.get("/scout/reports", async (req, res): Promise<void> => {
  const reports = findAll<ScoutReport>("scout_reports")
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 50);
  res.json(reports);
});

// ─── Preflight check ──────────────────────────────────────────────────────────

router.post("/scout/preflight", async (req, res): Promise<void> => {
  const parsed = RunPreflightBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { adText, botUsernames, scoutSessionId } = parsed.data;
  const sandboxSettings = findById<SandboxSettings>("settings", "global");
  const sandboxGroupId = sandboxSettings?.sandboxGroupTelegramId;

  // ── Real Telegram preflight ──────────────────────────────────────────────
  if (sandboxGroupId && scoutSessionId) {
    const session = findById<Session>("sessions", scoutSessionId);

    if (session && session.status === "ACTIVE" && session.sessionStr) {
      try {
        const waitMs = isSimulationMode() ? 2000 : 20000;
        const { deleted, messageId, error: sendError } = await sendAndCheckDeletion(
          session.id,
          session.phone,
          session.sessionStr,
          session.deviceModel ?? "iPhone 14",
          sandboxGroupId,
          adText,
          waitMs
        );

        if (sendError) throw new Error(sendError);

        if (!deleted) {
          res.json({
            safe: true,
            message: `✅ الإعلان آمن! لم يُحذف بعد ${waitMs / 1000} ثانية في مجموعة الاختبار الحقيقية (رسالة #${messageId}).`,
            detectedTriggers: [],
            method: "real_telegram" as const,
          });
          return;
        }

        // Message was deleted — record it as a scout report
        const bots = findAll<{ id: string; botUsername: string }>("bots");
        const report: ScoutReport = {
          id: generateId(),
          scoutSession: scoutSessionId,
          botUsername: botUsernames[0] ?? bots[0]?.botUsername ?? "@unknown_bot",
          groupName: sandboxSettings?.sandboxGroupTitle ?? "مجموعة Sandbox 🔬",
          actionObserved: "DELETED_MESSAGE",
          triggerContent: adText.slice(0, 120),
          timestamp: now(),
        };
        insertOne("scout_reports", report);

        req.log.info({ messageId, sandboxGroupId }, "Preflight: message deleted by bot");
        res.json({
          safe: false,
          message: `⚠️ تم حذف الإعلان خلال ${waitMs / 1000} ثانية بواسطة بوت في مجموعة الاختبار. يجب تعديل النص.`,
          detectedTriggers: [],
          method: "real_telegram" as const,
        });
        return;
      } catch (err) {
        req.log.warn({ err: err instanceof Error ? err.message : err }, "Real preflight failed, falling back to keyword check");
      }
    }
  }

  // ── Fallback: keyword-based check ────────────────────────────────────────
  const dangerousKeywords = [
    "إعلان", "اشترك", "خصومات", "سجل", "ربح", "click", "buy", "promo",
    "t.me/", "wa.me/", "http://", "https://", "discount", "free", "مجاني",
    "فرصة", "عرض خاص", "احصل", "استفد", "روابط",
  ];

  const detected: string[] = [];
  for (const kw of dangerousKeywords) {
    if (adText.toLowerCase().includes(kw.toLowerCase())) {
      detected.push(kw);
    }
  }

  const safe = detected.length === 0;

  if (!safe && scoutSessionId) {
    const bots = findAll<{ id: string; botUsername: string }>("bots");
    const report: ScoutReport = {
      id: generateId(),
      scoutSession: scoutSessionId ?? null,
      botUsername: botUsernames[0] ?? bots[0]?.botUsername ?? "@keyword_filter",
      groupName: "فحص بالكلمات المفتاحية",
      actionObserved: "DELETED_MESSAGE",
      triggerContent: detected.join(", "),
      timestamp: now(),
    };
    insertOne("scout_reports", report);
  }

  const method = !sandboxGroupId
    ? "لا توجد مجموعة Sandbox بعد — "
    : !scoutSessionId
    ? "لم يُحدَّد حساب كشاف — "
    : "فشل الفحص الحقيقي، انتقل إلى فحص الكلمات: ";

  res.json({
    safe,
    message: safe
      ? `✅ النص آمن (فحص بالكلمات المفتاحية). ${!sandboxGroupId ? "أنشئ مجموعة Sandbox للفحص الحقيقي." : ""}`
      : `⚠️ ${method}تم رصد كلمات محظورة محتملة. عدّل النص قبل النشر.`,
    detectedTriggers: detected,
    method: "keyword_check" as const,
  });
});

export default router;
