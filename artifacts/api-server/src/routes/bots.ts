import { Router, type IRouter } from "express";
import { findAll, findById, insertOne, deleteOne, generateId, now } from "../lib/store.js";
import { AddBotBody, DeleteBotParams } from "@workspace/api-zod";
import { addMemberToGroup } from "../lib/telegram-client.js";

const router: IRouter = Router();

interface GuardBot {
  id: string;
  botUsername: string;
  blocksLinks: boolean;
  blocksMedia: boolean;
  blockedKeywords: string[];
  activeInGroups: string[];
  threatLevel: "HIGH" | "MEDIUM" | "LOW";
  bypassStrategy: string | null;
  lastUpdated: string | null;
  createdAt: string;
}

const KNOWN_BOTS: Record<string, Partial<GuardBot>> = {
  "@GoldenkidKbot": {
    blocksLinks: true,
    blocksMedia: false,
    blockedKeywords: ["إعلان", "خصومات", "سجل الآن", "اشترك", "ربح"],
    threatLevel: "HIGH",
    bypassStrategy: "استخدم حروف ذات عرض صفري + إخفاء الروابط + مرادفات",
  },
  "@Jabal_RoBot": {
    blocksLinks: false,
    blocksMedia: false,
    blockedKeywords: ["buy", "sell", "promo", "offer", "discount"],
    threatLevel: "MEDIUM",
    bypassStrategy: "استخدم التناوب العشوائي للمرادفات + تأخير النشر",
  },
};

router.get("/bots", async (req, res): Promise<void> => {
  const bots = findAll<GuardBot>("bots");
  res.json(bots);
});

router.post("/bots", async (req, res): Promise<void> => {
  const parsed = AddBotBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const username = parsed.data.botUsername.startsWith("@")
    ? parsed.data.botUsername
    : `@${parsed.data.botUsername}`;

  const knownInfo = KNOWN_BOTS[username] ?? {};

  const bot: GuardBot = {
    id: generateId(),
    botUsername: username,
    blocksLinks: knownInfo.blocksLinks ?? false,
    blocksMedia: knownInfo.blocksMedia ?? false,
    blockedKeywords: knownInfo.blockedKeywords ?? [],
    activeInGroups: [],
    threatLevel: (parsed.data.threatLevel as "HIGH" | "MEDIUM" | "LOW") ?? knownInfo.threatLevel ?? "MEDIUM",
    bypassStrategy: knownInfo.bypassStrategy ?? null,
    lastUpdated: now(),
    createdAt: now(),
  };

  insertOne("bots", bot);
  req.log.info({ botUsername: bot.botUsername }, "Guard bot added");

  // Auto-add bot to sandbox group if one exists
  try {
    const settings = findById<{ id: string; sandboxGroupTelegramId: string | null; sandboxGroupTitle: string | null }>("settings", "global");
    if (settings?.sandboxGroupTelegramId) {
      // Find an active SCOUT session to use for adding the bot
    const sessions = findAll<{ id: string; phone: string; accountType: string; status: string; sessionStr?: string; deviceModel?: string | null }>("sessions");
      const scout = sessions.find(s => s.accountType === "SCOUT" && s.status === "ACTIVE" && s.sessionStr);
      if (scout) {
        await addMemberToGroup(
          scout.id, scout.phone, scout.sessionStr!, scout.deviceModel ?? "iPhone 14",
          settings.sandboxGroupTelegramId, bot.botUsername
        );
        req.log.info({ botUsername: bot.botUsername, sandboxGroupId: settings.sandboxGroupTelegramId }, "Bot auto-added to sandbox");
      }
    }
  } catch (e) {
    req.log.warn({ err: e instanceof Error ? e.message : e, botUsername: bot.botUsername }, "Auto-add bot to sandbox failed (non-fatal)");
  }

  res.status(201).json(bot);
});

router.delete("/bots/:id", async (req, res): Promise<void> => {
  const params = DeleteBotParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const deleted = deleteOne("bots", params.data.id);
  if (!deleted) {
    res.status(404).json({ error: "البوت غير موجود" });
    return;
  }

  res.sendStatus(204);
});

export default router;
