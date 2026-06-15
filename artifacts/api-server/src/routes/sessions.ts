import { Router, type IRouter } from "express";
import { findAll, findById, insertOne, updateOne, deleteOne, generateId, now } from "../lib/store.js";
import { requestOtp, verifyOtp, syncSessionGroups, disconnectSession, addMemberToGroup, getOrCreateClient, isSimulationMode } from "../lib/telegram-client.js";
import {
  RequestCodeBody,
  VerifySessionBody,
  DeleteSessionParams,
} from "@workspace/api-zod";

const router: IRouter = Router();

export interface Session {
  id: string;
  sessionName: string;
  phone: string;
  accountType: "SCOUT" | "EXECUTOR";
  status: "ACTIVE" | "PENDING_OTP" | "BANNED" | "INACTIVE";
  deviceModel: string | null;
  systemVersion: string | null;
  has2fa: boolean;
  dailyPostsSent: number;
  maxDailyLimit: number;
  syncedGroupsCount: number;
  sessionStr?: string;
  phoneCodeHash?: string;
  createdAt: string;
}

const DEVICE_MODELS = [
  "iPhone 14 Pro", "iPhone 13 Pro Max", "iPhone 15",
  "Samsung Galaxy S23 Ultra", "Samsung Galaxy S22",
  "Huawei P50 Pro", "OnePlus 11", "Xiaomi 13 Pro",
  "Google Pixel 7 Pro", "OPPO Find X6",
];
const IOS_VERSIONS = ["iOS 17.4.1", "iOS 16.6.1", "iOS 17.2", "iOS 17.3.1"];
const ANDROID_VERSIONS = ["Android 13", "Android 12L", "Android 14", "Android 13.1"];

function randomElement<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function generateDeviceProfile() {
  const model = randomElement(DEVICE_MODELS);
  const isIOS = model.startsWith("iPhone");
  return {
    deviceModel: model,
    systemVersion: isIOS ? randomElement(IOS_VERSIONS) : randomElement(ANDROID_VERSIONS),
  };
}

function safeSend(session: Session): Omit<Session, "sessionStr" | "phoneCodeHash"> {
  const { sessionStr: _, phoneCodeHash: __, ...safe } = session;
  return safe;
}

// ─── Routes ──────────────────────────────────────────────────────────────────

// ─── Connection ping ──────────────────────────────────────────────────────────

router.get("/sessions/:id/ping", async (req, res): Promise<void> => {
  const session = findById<Session>("sessions", req.params.id);
  if (!session) { res.status(404).json({ connected: false, reason: "الجلسة غير موجودة" }); return; }

  if (isSimulationMode()) {
    res.json({ connected: true, simulated: true, reason: "وضع المحاكاة مفعّل" });
    return;
  }

  if (session.status !== "ACTIVE" || !session.sessionStr) {
    res.json({ connected: false, reason: "الجلسة غير نشطة" });
    return;
  }

  try {
    const client = await getOrCreateClient(
      session.id, session.phone,
      session.sessionStr,
      session.deviceModel ?? "iPhone 14"
    );
    const authorized = await client.isUserAuthorized();
    res.json({ connected: authorized, reason: authorized ? "متصل بتيليجرام" : "غير مصرّح" });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.json({ connected: false, reason: msg.slice(0, 120) });
  }
});

router.get("/sessions", async (req, res): Promise<void> => {
  const sessions = findAll<Session>("sessions").map(safeSend);
  res.json(sessions);
});

router.get("/sessions/stats", async (req, res): Promise<void> => {
  const sessions = findAll<Session>("sessions");
  const totalGroups = sessions.reduce((sum, s) => sum + (s.syncedGroupsCount ?? 0), 0);
  res.json({
    total: sessions.length,
    active: sessions.filter((s) => s.status === "ACTIVE").length,
    scouts: sessions.filter((s) => s.accountType === "SCOUT").length,
    executors: sessions.filter((s) => s.accountType === "EXECUTOR").length,
    banned: sessions.filter((s) => s.status === "BANNED").length,
    totalSyncedGroups: totalGroups,
  });
});

router.post("/sessions/request-code", async (req, res): Promise<void> => {
  const parsed = RequestCodeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { phone, accountType, sessionName } = parsed.data;
  const device = generateDeviceProfile();
  const sessionId = generateId();

  const session: Session = {
    id: sessionId,
    sessionName: sessionName || `Session_${phone.slice(-4)}_${sessionId.slice(0, 6)}`,
    phone,
    accountType: accountType as "SCOUT" | "EXECUTOR",
    status: "PENDING_OTP",
    deviceModel: device.deviceModel,
    systemVersion: device.systemVersion,
    has2fa: false,
    dailyPostsSent: 0,
    maxDailyLimit: 40,
    syncedGroupsCount: 0,
    createdAt: now(),
  };

  insertOne("sessions", session);

  let phoneCodeHash: string;
  try {
    phoneCodeHash = await requestOtp(sessionId, phone, device.deviceModel);
  } catch (err) {
    req.log.error({ err, sessionId }, "OTP request failed");
    deleteOne("sessions", sessionId);
    res.status(500).json({ error: `فشل طلب الرمز: ${err instanceof Error ? err.message : String(err)}` });
    return;
  }

  updateOne<Session>("sessions", sessionId, { phoneCodeHash });

  req.log.info({ sessionId, phone }, "OTP requested");
  res.json({
    phoneCodeHash,
    sessionId,
    message: `تم إرسال رمز التحقق إلى ${phone}. أدخل الرمز الذي وصلك على تيليجرام.`,
  });
});

// ─── Resend Code ──────────────────────────────────────────────────────────────

router.post("/sessions/:id/resend-code", async (req, res): Promise<void> => {
  const { id } = req.params;
  const session = findById<Session>("sessions", id);

  if (!session) {
    res.status(404).json({ error: "الجلسة غير موجودة" });
    return;
  }

  try {
    const phoneCodeHash = await requestOtp(id, session.phone, session.deviceModel ?? "iPhone 14");
    updateOne<Session>("sessions", id, { phoneCodeHash, status: "PENDING_OTP" });
    req.log.info({ sessionId: id, phone: session.phone }, "OTP re-requested");
    res.json({
      phoneCodeHash,
      sessionId: id,
      message: `تم إعادة إرسال رمز التحقق إلى ${session.phone}.`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    req.log.error({ err: msg, sessionId: id }, "Resend OTP failed");
    res.status(500).json({ error: `فشل إعادة الإرسال: ${msg}` });
  }
});

router.post("/sessions/verify", async (req, res): Promise<void> => {
  const parsed = VerifySessionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { sessionId, code, password2fa } = parsed.data;
  const session = findById<Session>("sessions", sessionId);

  if (!session) {
    res.status(404).json({ error: "الجلسة غير موجودة" });
    return;
  }

  if (session.status !== "PENDING_OTP") {
    res.status(400).json({ error: "الجلسة ليست في انتظار التحقق" });
    return;
  }

  try {
    // Pass the stored phoneCodeHash so verify can recover if the server was restarted
    const { sessionStr, syncedGroups } = await verifyOtp(sessionId, code, session.phoneCodeHash ?? undefined, password2fa);

    // Upsert synced groups into the groups collection
    const { findAll: _fa, insertOne: _io, updateOne: _uo } = await import("../lib/store.js");
    const existingGroups = findAll<{ id: string; telegramId?: string; memberSessions: string[] }>("groups");
    const existingMap = new Map(existingGroups.map(g => [g.telegramId, g]));

    for (const sg of syncedGroups) {
      const existing = existingMap.get(sg.telegramId);
      if (existing) {
        const memberSessions = Array.from(new Set([...(existing.memberSessions ?? []), sessionId]));
        updateOne<{ id: string; memberSessions: string[]; canSendMessages: boolean; lastScanned: string }>("groups", existing.id, {
          memberSessions,
          canSendMessages: sg.canSendMessages,
          lastScanned: now(),
        });
      } else {
        insertOne("groups", {
          id: generateId(),
          telegramId: sg.telegramId,
          groupId: sg.telegramId,
          groupName: sg.name,
          groupUsername: sg.username,
          canSendMessages: sg.canSendMessages,
          adminBots: [],
          memberSessions: [sessionId],
          membersCount: sg.membersCount,
          lastScanned: now(),
          lastPosted: null,
          postCountToday: 0,
          createdAt: now(),
        });
      }
    }

    const updated = updateOne<Session>("sessions", sessionId, {
      status: "ACTIVE",
      has2fa: !!password2fa,
      sessionStr,
      syncedGroupsCount: syncedGroups.length,
    });

    if (!updated) {
      res.status(500).json({ error: "فشل تحديث الجلسة" });
      return;
    }

    req.log.info({ sessionId, groupCount: syncedGroups.length }, "Session verified + groups synced");

    // Auto-add SCOUT to sandbox group if one exists
    if (session.accountType === "SCOUT") {
      try {
        const { findById: _fb } = await import("../lib/store.js");
        const settings = _fb<{ id: string; sandboxGroupTelegramId: string | null }>("settings", "global");
        if (settings?.sandboxGroupTelegramId && updated?.sessionStr) {
          await addMemberToGroup(
            sessionId, session.phone, updated.sessionStr, session.deviceModel ?? "iPhone 14",
            settings.sandboxGroupTelegramId, session.phone
          );
          req.log.info({ sessionId, sandboxGroupId: settings.sandboxGroupTelegramId }, "Scout added to sandbox");
        }
      } catch (e) {
        req.log.warn({ err: e instanceof Error ? e.message : e }, "Auto-add scout to sandbox failed (non-fatal)");
      }
    }

    res.status(201).json({
      ...safeSend(updated),
      syncedGroups: syncedGroups.length,
      message: `تم التحقق وجلب ${syncedGroups.length} مجموعة بنجاح!`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    req.log.error({ err: msg, sessionId }, "Verification failed");

    if (msg.includes("SESSION_PASSWORD_NEEDED")) {
      res.status(401).json({ error: "2FA_REQUIRED: هذا الحساب محمي بكلمة مرور ثنائية. أدخل كلمة المرور." });
    } else if (msg.includes("PHONE_CODE_INVALID") || msg.includes("code is invalid")) {
      res.status(400).json({ error: "PHONE_CODE_INVALID: الرمز المدخل غير صحيح. تأكد من الرمز وأعد المحاولة." });
    } else if (msg.includes("PHONE_CODE_EXPIRED") || msg.includes("expired")) {
      res.status(400).json({ error: "PHONE_CODE_EXPIRED: انتهت صلاحية الرمز (5 دقائق). اضغط 'طلب رمز جديد'." });
    } else if (msg.includes("OTP_EXPIRED") || msg.includes("SESSION_NOT_FOUND") || msg.includes("pendingOtps")) {
      res.status(400).json({ error: "SESSION_LOST: انتهت جلسة التحقق. اضغط 'رجوع' وطلب رمز جديد." });
    } else if (msg.includes("PHONE_NUMBER_FLOOD") || msg.includes("FLOOD")) {
      res.status(429).json({ error: "FLOOD_WAIT: طلبات كثيرة. انتظر بضع دقائق وحاول مجدداً." });
    } else {
      res.status(400).json({ error: `VERIFY_ERROR: ${msg}` });
    }
  }
});

router.post("/sessions/:id/sync-groups", async (req, res): Promise<void> => {
  const { id } = req.params;
  const session = findById<Session>("sessions", id);

  if (!session) {
    res.status(404).json({ error: "الجلسة غير موجودة" });
    return;
  }

  if (session.status !== "ACTIVE") {
    res.status(400).json({ error: "الجلسة غير نشطة. يجب أن تكون الجلسة في حالة ACTIVE للمزامنة." });
    return;
  }

  try {
    const syncedGroups = await syncSessionGroups(
      id,
      session.phone,
      session.sessionStr ?? "",
      session.deviceModel ?? "iPhone 14"
    );

    const existingGroups = findAll<{ id: string; telegramId?: string; memberSessions: string[] }>("groups");
    const existingMap = new Map(existingGroups.map(g => [g.telegramId, g]));

    let added = 0;
    let updated = 0;

    for (const sg of syncedGroups) {
      const existing = existingMap.get(sg.telegramId);
      if (existing) {
        const memberSessions = Array.from(new Set([...(existing.memberSessions ?? []), id]));
        updateOne<{ id: string; memberSessions: string[]; canSendMessages: boolean; lastScanned: string }>("groups", existing.id, { memberSessions, canSendMessages: sg.canSendMessages, lastScanned: now() });
        updated++;
      } else {
        insertOne("groups", {
          id: generateId(),
          telegramId: sg.telegramId,
          groupId: sg.telegramId,
          groupName: sg.name,
          groupUsername: sg.username,
          canSendMessages: sg.canSendMessages,
          adminBots: [],
          memberSessions: [id],
          membersCount: sg.membersCount,
          lastScanned: now(),
          lastPosted: null,
          postCountToday: 0,
          createdAt: now(),
        });
        added++;
      }
    }

    updateOne<Session>("sessions", id, { syncedGroupsCount: syncedGroups.length });

    req.log.info({ sessionId: id, added, updated }, "Groups synced");
    res.json({
      success: true,
      total: syncedGroups.length,
      added,
      updated,
      message: `تمت المزامنة: ${syncedGroups.length} مجموعة (${added} جديدة، ${updated} محدّثة)`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    req.log.error({ err, sessionId: id }, "Sync failed");
    res.status(500).json({ error: `فشلت المزامنة: ${msg}` });
  }
});

router.delete("/sessions/:id", async (req, res): Promise<void> => {
  const params = DeleteSessionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  await disconnectSession(params.data.id).catch(() => {});
  const deleted = deleteOne("sessions", params.data.id);

  if (!deleted) {
    res.status(404).json({ error: "الجلسة غير موجودة" });
    return;
  }

  // Remove session from all groups' memberSessions
  const groups = findAll<{ id: string; memberSessions: string[] }>("groups");
  for (const group of groups) {
    if (group.memberSessions?.includes(params.data.id)) {
      updateOne<{ id: string; memberSessions: string[] }>("groups", group.id, {
        memberSessions: group.memberSessions.filter(s => s !== params.data.id),
      });
    }
  }

  req.log.info({ id: params.data.id }, "Session deleted");
  res.sendStatus(204);
});

export default router;
