/**
 * Telegram MTProto Client Pool — GramJS Integration
 * Manages real Telegram connections for each session
 */
import { TelegramClient } from "telegram";
import { Api } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import bigInt from "big-integer";
import { logger } from "./logger.js";

const API_ID = parseInt(process.env.TELEGRAM_API_ID ?? "0", 10);
const API_HASH = process.env.TELEGRAM_API_HASH ?? "";
const SIMULATION_MODE = !API_ID || !API_HASH;

if (SIMULATION_MODE) {
  logger.warn(
    "TELEGRAM_API_ID / TELEGRAM_API_HASH not set — running in SIMULATION mode. " +
    "Get your credentials from https://my.telegram.org/apps"
  );
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface SyncedGroup {
  telegramId: string;
  name: string;
  username: string | null;
  canSendMessages: boolean;
  membersCount: number | null;
}

// ─── Client Pool ─────────────────────────────────────────────────────────────

interface PoolEntry {
  client: TelegramClient;
  phone: string;
  deviceModel: string;
  connectedAt: Date;
}

const clientPool = new Map<string, PoolEntry>();

function buildClient(sessionStr: string, deviceModel: string): TelegramClient {
  const session = new StringSession(sessionStr);
  return new TelegramClient(session, API_ID, API_HASH, {
    connectionRetries: 5,
    retryDelay: 1000,
    deviceModel,
    systemVersion: "1.0.0",
    appVersion: "10.8.2",
    langCode: "ar",
    systemLangCode: "ar",
    useWSS: true,
    // receiveUpdates: false,
  });
}

export async function getOrCreateClient(
  sessionId: string,
  phone: string,
  sessionStr: string,
  deviceModel: string
): Promise<TelegramClient> {
  if (clientPool.has(sessionId)) {
    const entry = clientPool.get(sessionId)!;
    try {
      if (await entry.client.isUserAuthorized()) return entry.client;
    } catch {
      // Client broken — recreate
    }
    clientPool.delete(sessionId);
  }

  const client = buildClient(sessionStr, deviceModel);
  await client.connect();
  clientPool.set(sessionId, { client, phone, deviceModel, connectedAt: new Date() });
  logger.info({ sessionId, phone }, "Telegram client connected");
  return client;
}

export async function disconnectSession(sessionId: string): Promise<void> {
  const entry = clientPool.get(sessionId);
  if (entry) {
    try { await entry.client.disconnect(); } catch {}
    clientPool.delete(sessionId);
    logger.info({ sessionId }, "Telegram client disconnected");
  }
}

// ─── OTP Flow ────────────────────────────────────────────────────────────────

interface PendingOtp {
  client: TelegramClient;
  phone: string;
  phoneCodeHash: string;
  deviceModel: string;
}

const pendingOtps = new Map<string, PendingOtp>();

export async function requestOtp(
  sessionId: string,
  phone: string,
  deviceModel: string
): Promise<string> {
  if (SIMULATION_MODE) {
    const fakeHash = Buffer.from(sessionId + phone).toString("hex").slice(0, 32);
    logger.info({ sessionId, phone }, "[SIM] OTP requested");
    return fakeHash;
  }

  const existing = pendingOtps.get(sessionId);
  if (existing) {
    try { await existing.client.disconnect(); } catch {}
    pendingOtps.delete(sessionId);
  }

  const client = buildClient("", deviceModel);
  await client.connect();

  try {
    const result = await client.sendCode({ apiId: API_ID, apiHash: API_HASH }, phone);
    pendingOtps.set(sessionId, { client, phone, phoneCodeHash: result.phoneCodeHash, deviceModel });
    logger.info({ sessionId, phone, hash: result.phoneCodeHash.slice(0, 8) }, "OTP sent via Telegram");
    return result.phoneCodeHash;
  } catch (err) {
    try { await client.disconnect(); } catch {}
    throw err;
  }
}

export async function verifyOtp(
  sessionId: string,
  code: string,
  storedPhoneCodeHash: string | undefined,
  password2fa?: string | null
): Promise<{ sessionStr: string; syncedGroups: SyncedGroup[] }> {
  if (SIMULATION_MODE) {
    logger.info({ sessionId }, "[SIM] OTP verified, syncing groups");
    const mockGroups: SyncedGroup[] = [
      { telegramId: `-100${Math.floor(Math.random() * 9e9)}`, name: "مجموعة تيليجرام العرب", username: "arab_tg_group", canSendMessages: true, membersCount: 12500 },
      { telegramId: `-100${Math.floor(Math.random() * 9e9)}`, name: "منتدى التقنية والبرمجة", username: "tech_arab_dev", canSendMessages: true, membersCount: 8200 },
      { telegramId: `-100${Math.floor(Math.random() * 9e9)}`, name: "سوق التجارة الإلكترونية", username: null, canSendMessages: true, membersCount: 5400 },
      { telegramId: `-100${Math.floor(Math.random() * 9e9)}`, name: "أخبار الأعمال", username: "biz_news_ar", canSendMessages: true, membersCount: 23100 },
      { telegramId: `-100${Math.floor(Math.random() * 9e9)}`, name: "مجتمع ريادة الأعمال", username: null, canSendMessages: false, membersCount: 1800 },
    ];
    return { sessionStr: `SIM_SESSION_${sessionId}_${Date.now()}`, syncedGroups: mockGroups };
  }

  let client: TelegramClient;
  let phone: string;
  let phoneCodeHash: string;
  let deviceModel: string;

  const pending = pendingOtps.get(sessionId);

  if (pending) {
    client = pending.client;
    phone = pending.phone;
    phoneCodeHash = pending.phoneCodeHash;
    deviceModel = pending.deviceModel;

    try {
      if (!client.connected) await client.connect();
    } catch {
      logger.warn({ sessionId }, "Pending client disconnected, reconnecting...");
      client = buildClient("", deviceModel);
      await client.connect();
      pendingOtps.set(sessionId, { client, phone, phoneCodeHash, deviceModel });
    }
  } else if (storedPhoneCodeHash) {
    logger.warn({ sessionId }, "pendingOtps lost (server restart?) — rebuilding from stored phoneCodeHash");
    phoneCodeHash = storedPhoneCodeHash;

    const { findById } = await import("./store.js");
    const session = findById<{ id: string; phone: string; deviceModel: string | null }>("sessions", sessionId);
    if (!session) throw new Error("SESSION_NOT_FOUND: الجلسة غير موجودة. أعد طلب الرمز.");

    phone = session.phone;
    deviceModel = session.deviceModel ?? "iPhone 14";
    client = buildClient("", deviceModel);
    await client.connect();
  } else {
    throw new Error("OTP_EXPIRED: انتهت صلاحية الجلسة. الرجاء الضغط على 'إعادة إرسال الرمز' وإدخال الرمز الجديد.");
  }

  try {
    if (password2fa) {
      try {
        await client.invoke(new Api.auth.SignIn({ phoneNumber: phone, phoneCodeHash, phoneCode: code }));
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        if (!msg.includes("SESSION_PASSWORD_NEEDED") && !msg.includes("2FA")) throw e;
      }
      await client.signInWithPassword(
        { apiId: API_ID, apiHash: API_HASH },
        { password: async () => password2fa, onError: async (e) => { throw e; } }
      );
    } else {
      const result = await client.invoke(new Api.auth.SignIn({ phoneNumber: phone, phoneCodeHash, phoneCode: code }));
      if (result instanceof Api.auth.AuthorizationSignUpRequired) {
        throw new Error("PHONE_NUMBER_UNOCCUPIED: هذا الرقم غير مسجل في تيليجرام.");
      }
    }

    const sessionStr = (client.session as StringSession).save() as string;
    const syncedGroups = await fetchGroups(client);

    clientPool.set(sessionId, { client, phone, deviceModel, connectedAt: new Date() });
    pendingOtps.delete(sessionId);

    logger.info({ sessionId, groupCount: syncedGroups.length }, "Session verified and groups synced");
    return { sessionStr, syncedGroups };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("SESSION_PASSWORD_NEEDED")) {
      pendingOtps.delete(sessionId);
      clientPool.set(sessionId, { client, phone, deviceModel, connectedAt: new Date() });
      throw err;
    }
    pendingOtps.delete(sessionId);
    try { await client.disconnect(); } catch {}
    throw err;
  }
}

// ─── Group Sync ───────────────────────────────────────────────────────────────

export async function syncSessionGroups(
  sessionId: string,
  phone: string,
  sessionStr: string,
  deviceModel: string
): Promise<SyncedGroup[]> {
  if (SIMULATION_MODE) {
    logger.info({ sessionId }, "[SIM] Syncing groups");
    const count = Math.floor(Math.random() * 15) + 5;
    return Array.from({ length: count }, (_, i) => ({
      telegramId: `-100${Math.floor(Math.random() * 9e9)}`,
      name: `مجموعة ${i + 1} - ${phone.slice(-4)}`,
      username: Math.random() > 0.5 ? `group_${i}_${phone.slice(-4)}` : null,
      canSendMessages: Math.random() > 0.2,
      membersCount: Math.floor(Math.random() * 50000) + 500,
    }));
  }
  const client = await getOrCreateClient(sessionId, phone, sessionStr, deviceModel);
  return fetchGroups(client);
}

async function fetchGroups(client: TelegramClient): Promise<SyncedGroup[]> {
  const dialogs = await client.getDialogs({ limit: 500 });
  const groups: SyncedGroup[] = [];

  for (const dialog of dialogs) {
    if (!dialog.isGroup && !dialog.isChannel) continue;
    if (dialog.isChannel && !dialog.entity) continue;

    try {
      const entity = dialog.entity as unknown as { id?: bigint; defaultBannedRights?: { sendMessages?: boolean } };
      const canSend = !entity.defaultBannedRights?.sendMessages;
      groups.push({
        telegramId: String(dialog.id),
        name: dialog.title || "مجموعة بدون اسم",
        username: dialog.entity && "username" in dialog.entity ? (dialog.entity as { username?: string }).username ?? null : null,
        canSendMessages: canSend,
        membersCount: "participantsCount" in (dialog.entity ?? {}) ? (dialog.entity as { participantsCount?: number }).participantsCount ?? null : null,
      });
    } catch {
      // Skip inaccessible dialogs
    }
  }
  return groups;
}

// ─── Sandbox Group ────────────────────────────────────────────────────────────

export async function createSandboxGroup(
  sessionId: string,
  phone: string,
  sessionStr: string,
  deviceModel: string
): Promise<{ telegramId: string; title: string }> {
  const title = "🔬 Sandbox — اختبار البوتات";

  if (SIMULATION_MODE) {
    logger.info({ sessionId }, "[SIM] Sandbox group created");
    return { telegramId: `-100${Math.floor(Math.random() * 9e9)}`, title: `${title} (محاكاة)` };
  }

  const client = await getOrCreateClient(sessionId, phone, sessionStr, deviceModel);

  // messages.CreateChat needs users[] - pass our own user to satisfy the requirement
  let me: unknown;
  try { me = await client.getMe(); } catch { /* ignore */ }

  let result: unknown;
  try {
    result = await client.invoke(new Api.messages.CreateChat({
      users: me ? [me as Api.TypeInputUser] : [],
      title,
    }));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ err: msg }, "CreateChat threw an error");
    throw new Error(`فشل إنشاء مجموعة الاختبار: ${msg}`);
  }

  // Extract chat ID — GramJS may return different Update subtypes
  const r = result as Record<string, unknown>;
  let chatId: string | null = null;

  // Format 1: result.chats[] (most common in Updates/UpdatesCombined)
  const chats = (r?.chats ?? (r as Record<string, unknown>)?.Chats ?? []) as Array<Record<string, unknown>>;
  if (Array.isArray(chats) && chats.length > 0 && chats[0]?.id) {
    chatId = String(chats[0].id);
  }

  // Format 2: scan updates[] for chatId / peerId.chatId
  if (!chatId) {
    const updates = (r?.updates ?? []) as Array<Record<string, unknown>>;
    for (const upd of updates) {
      if (upd?.chatId) { chatId = String(upd.chatId); break; }
      const peer = (upd as Record<string, Record<string, unknown>>)?.message?.peerId;
      if (peer?.chatId) { chatId = String(peer.chatId); break; }
    }
  }

  if (!chatId) {
    logger.error({ result: JSON.stringify(result).slice(0, 500) }, "Could not extract chat ID");
    throw new Error("فشل استخراج معرف المجموعة — استخدم خيار 'ربط مجموعة موجودة' إذا ظهرت المجموعة في تيليجرام");
  }

  logger.info({ sessionId, chatId }, "Sandbox group created");
  return { telegramId: chatId, title };
}

/**
 * Promote a bot / user to admin in a group or supergroup.
 */
export async function promoteToAdmin(
  sessionId: string,
  phone: string,
  sessionStr: string,
  deviceModel: string,
  groupId: string,
  usernameOrId: string
): Promise<void> {
  if (SIMULATION_MODE) {
    logger.info({ sessionId, usernameOrId }, "[SIM] Promoted to admin");
    return;
  }

  const client = await getOrCreateClient(sessionId, phone, sessionStr, deviceModel);
  const userEntity = await client.getEntity(usernameOrId);
  const numericId = groupId.replace(/^-100/, "").replace(/^-/, "");
  const chatIdBig = bigInt(numericId);

  // Try basic group first
  try {
    await client.invoke(new Api.messages.EditChatAdmin({
      chatId: chatIdBig,
      userId: userEntity as Api.TypeInputUser,
      isAdmin: true,
    }));
    logger.info({ sessionId, usernameOrId }, "Promoted to admin (basic group)");
    return;
  } catch (err) {
    logger.warn({ err }, "messages.EditChatAdmin failed, trying channels.EditAdmin");
  }

  // Try supergroup / channel
  try {
    const channelEntity = await client.getEntity(groupId);
    await client.invoke(new Api.channels.EditAdmin({
      channel: channelEntity as Api.TypeInputChannel,
      userId: userEntity as Api.TypeInputUser,
      adminRights: new Api.ChatAdminRights({
        changeInfo: false,
        postMessages: true,
        editMessages: true,
        deleteMessages: true,
        banUsers: true,
        inviteUsers: true,
        pinMessages: false,
        addAdmins: false,
        anonymous: false,
        manageCall: false,
        other: false,
        manageTopics: false,
      }),
      rank: "بوت حماية",
    }));
    logger.info({ sessionId, usernameOrId }, "Promoted to admin (supergroup)");
  } catch (err2) {
    logger.warn({ err: err2, usernameOrId }, "Failed to promote to admin");
    throw err2;
  }
}

export async function addMemberToGroup(
  sessionId: string,
  phone: string,
  sessionStr: string,
  deviceModel: string,
  groupId: string,
  usernameOrId: string
): Promise<void> {
  if (SIMULATION_MODE) {
    logger.info({ sessionId, usernameOrId, groupId }, "[SIM] Added member to group");
    return;
  }

  const client = await getOrCreateClient(sessionId, phone, sessionStr, deviceModel);
  try {
    const userEntity = await client.getEntity(usernameOrId);
    await client.invoke(new Api.messages.AddChatUser({
      chatId: bigInt(groupId.replace("-100", "").replace("-", "")),
      userId: userEntity,
      fwdLimit: 0,
    }));
    logger.info({ sessionId, usernameOrId, groupId }, "Member added to group");
  } catch (err) {
    // Try as supergroup/channel
    try {
      const channelEntity = await client.getEntity(groupId);
      const userEntity = await client.getEntity(usernameOrId);
      await client.invoke(new Api.channels.InviteToChannel({ channel: channelEntity, users: [userEntity] }));
      logger.info({ sessionId, usernameOrId, groupId }, "Member invited to channel");
    } catch (err2) {
      logger.warn({ err: err2, usernameOrId, groupId }, "Failed to add member to group");
      throw err2;
    }
  }
}

// ─── Preflight (Real Message Check) ──────────────────────────────────────────

export async function sendAndCheckDeletion(
  sessionId: string,
  phone: string,
  sessionStr: string,
  deviceModel: string,
  groupId: string,
  text: string,
  waitMs: number = 20000
): Promise<{ deleted: boolean; messageId: number; error?: string }> {
  if (SIMULATION_MODE) {
    await sleep(Math.min(waitMs, 800));
    const deleted = Math.random() > 0.5;
    logger.info({ sessionId, deleted }, "[SIM] Preflight check done");
    return { deleted, messageId: Math.floor(Math.random() * 9999) + 1000 };
  }

  const client = await getOrCreateClient(sessionId, phone, sessionStr, deviceModel);

  let messageId = 0;
  try {
    const sent = await client.sendMessage(groupId, { message: text });
    messageId = Array.isArray(sent) ? sent[0]?.id : sent?.id;
    if (!messageId) return { deleted: false, messageId: 0, error: "فشل الإرسال" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { deleted: false, messageId: 0, error: msg };
  }

  logger.info({ sessionId, groupId, messageId, waitMs }, "Preflight message sent, waiting...");
  await sleep(waitMs);

  try {
    const messages = await client.getMessages(groupId, { ids: [messageId] });
    const msg = messages[0];
    const deleted = !msg || msg.id === 0 || (msg as unknown as { className: string }).className === "MessageEmpty";
    logger.info({ sessionId, messageId, deleted }, "Preflight check complete");
    return { deleted, messageId };
  } catch {
    return { deleted: true, messageId };
  }
}

// ─── Message Sending ──────────────────────────────────────────────────────────

export interface SendResult {
  success: boolean;
  messageId?: number;
  error?: string;
}

export async function sendMessage(
  sessionId: string,
  phone: string,
  sessionStr: string,
  deviceModel: string,
  groupTelegramId: string,
  text: string
): Promise<SendResult> {
  if (SIMULATION_MODE) {
    await sleep(Math.random() * 500 + 100);
    const success = Math.random() > 0.12;
    return success ? { success: true, messageId: Math.floor(Math.random() * 99000) + 1000 } : { success: false, error: "CHAT_WRITE_FORBIDDEN" };
  }

  try {
    const client = await getOrCreateClient(sessionId, phone, sessionStr, deviceModel);
    const result = await client.sendMessage(groupTelegramId, { message: text });
    const msgId = Array.isArray(result) ? result[0]?.id : result?.id;
    return { success: true, messageId: msgId };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn({ sessionId, groupTelegramId, err: msg }, "Send message failed");
    return { success: false, error: msg };
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function isSimulationMode(): boolean {
  return SIMULATION_MODE;
}
