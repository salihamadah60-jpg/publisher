/**
 * AI Provider Rotation Engine
 *
 * Supports 5 providers with multiple keys each:
 *   OPENROUTER_API_KEY, OPENROUTER_API_KEY_2, ...
 *   GEMINI_API_KEY, GEMINI_API_KEY_2, ...
 *   GITHUB_GPT, GITHUB_GPT_2, ...
 *   GROQ_API_KEY, GROQ_API_KEY_2, ...
 *   HUGGINGFACE_TOKEN, HUGGINGFACE_TOKEN_2, ...
 *
 * Also loads keys added via the UI (stored in data/ai-keys.json).
 *
 * Failure classification:
 *   permanent — invalid key or out of credits (no renewal)
 *   daily     — quota/rate-limit, resets ~25h later
 *   temporary — transient network error, retries after 3 min
 */

import { logger } from "./logger.js";
import { findAll } from "./store.js";

// ─── Types ────────────────────────────────────────────────────────────────────

export type Provider = "openrouter" | "gemini" | "github" | "groq" | "huggingface";
type FailType = "permanent" | "daily" | "temporary";

interface KeyState {
  provider: Provider;
  envName: string;
  key: string;
  label?: string;
  source: "env" | "ui";
  failType?: FailType;
  failedAt?: number;
  failReason?: string;
}

export interface StoredKey {
  id: string;
  provider: Provider;
  label: string;
  key: string;
  addedAt: string;
}

const DAILY_RESET_MS  = 25 * 60 * 60 * 1000;
const TEMP_RETRY_MS   =  3 * 60 * 1000;

const keyPool: KeyState[] = [];
let envKeysLoaded = false;

/** Force reload of env keys (call after user updates a Replit Secret without restarting). */
export function reloadEnvKeys(): void {
  // Remove all current env-sourced entries from the pool
  const envEntries = keyPool.filter(k => k.source === "env");
  envEntries.forEach(k => {
    const idx = keyPool.indexOf(k);
    if (idx !== -1) keyPool.splice(idx, 1);
  });
  envKeysLoaded = false;
  loadEnvKeys();
  logger.info({ total: keyPool.filter(k => k.source === "env").length }, "Env keys force-reloaded");
}

// ─── Notification system ──────────────────────────────────────────────────────

export interface KeyNotification {
  id: string;
  type: "daily_restored";
  provider: Provider;
  envName: string;
  label?: string;
  restoredAt: number;
}

const _notifications: KeyNotification[] = [];

export function getAndClearNotifications(): KeyNotification[] {
  return _notifications.splice(0, _notifications.length);
}

// ─── Key pool initialisation ──────────────────────────────────────────────────

function readEnvKeys(baseVar: string, provider: Provider): KeyState[] {
  const states: KeyState[] = [];
  const base = process.env[baseVar];
  if (base?.trim()) states.push({ provider, envName: baseVar, key: base.trim(), source: "env" });
  for (let i = 2; i <= 20; i++) {
    const varName = `${baseVar}_${i}`;
    const val = process.env[varName];
    if (val?.trim()) states.push({ provider, envName: varName, key: val.trim(), source: "env" });
  }
  return states;
}

function loadEnvKeys(): void {
  if (envKeysLoaded) return;
  envKeysLoaded = true;

  const groups: [string, Provider][] = [
    ["OPENROUTER_API_KEY", "openrouter"],
    ["GEMINI_API_KEY",     "gemini"],
    ["GITHUB_GPT",          "github"],
    ["GROQ_API_KEY",        "groq"],
    ["HUGGINGFACE_TOKEN",   "huggingface"],
  ];

  let total = 0;
  for (const [base, provider] of groups) {
    const keys = readEnvKeys(base, provider);
    keyPool.push(...keys);
    total += keys.length;
  }
  logger.info({ total }, "AI env keys loaded");
}

function loadUIKeys(): void {
  try {
    const stored = findAll<StoredKey>("ai_keys");
    for (const sk of stored) {
      const envName = `UI_${sk.provider.toUpperCase()}_${sk.id.slice(0, 6)}`;
      const existing = keyPool.find(k => k.envName === envName);
      if (!existing) {
        keyPool.push({ provider: sk.provider, envName, key: sk.key, label: sk.label, source: "ui" });
      }
    }
  } catch {
    // store not ready yet — ignore
  }
}

function ensurePool(): void {
  loadEnvKeys();
  loadUIKeys();
}

/** Call after adding/removing UI keys to pick them up immediately. */
export function reloadPool(): void {
  const uiEntries = keyPool.filter(k => k.source === "ui");
  uiEntries.forEach(k => {
    const idx = keyPool.indexOf(k);
    if (idx !== -1) keyPool.splice(idx, 1);
  });
  loadUIKeys();
}

// ─── Availability check ───────────────────────────────────────────────────────

function isAvailable(ks: KeyState): boolean {
  if (!ks.failType) return true;
  if (ks.failType === "permanent") return false;
  const age = Date.now() - (ks.failedAt ?? 0);
  const threshold = ks.failType === "daily" ? DAILY_RESET_MS : TEMP_RETRY_MS;
  if (age >= threshold) {
    ks.failType = undefined; ks.failedAt = undefined; ks.failReason = undefined;
    logger.info({ envName: ks.envName }, "Key auto-reset after timeout");
    return true;
  }
  return false;
}

function markFailed(ks: KeyState, err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err);
  ks.failedAt = Date.now();
  ks.failReason = msg.slice(0, 300);
  const lower = msg.toLowerCase();

  if (ks.provider === "openrouter") {
    if (msg.includes("402") || lower.includes("credits") || lower.includes("requires more credits")) {
      ks.failType = "permanent";
    } else if (msg.includes("429") || lower.includes("rate limit")) {
      ks.failType = "daily";
    } else if (msg.includes("401") || lower.includes("invalid")) {
      ks.failType = "permanent";
    } else if (msg.includes("404") || lower.includes("no endpoints found") || lower.includes("not found")) {
      ks.failType = "permanent";
    } else {
      ks.failType = "temporary";
    }
  } else if (ks.provider === "gemini") {
    if (lower.includes("resource_exhausted") || lower.includes("quota") || msg.includes("429")) {
      ks.failType = "daily";
    } else if (msg.includes("401") || lower.includes("api_key_invalid") || lower.includes("invalid api key") || lower.includes("api key not valid")) {
      ks.failType = "permanent";
    } else if (msg.includes("400") && (lower.includes("invalid") || lower.includes("not found"))) {
      ks.failType = "permanent";
    } else {
      ks.failType = "temporary";
    }
  } else if (ks.provider === "github") {
    if (msg.includes("429") || lower.includes("rate limit") || lower.includes("too many requests")) {
      ks.failType = "daily";
    } else if (msg.includes("401") || lower.includes("unauthorized") || lower.includes("bad credentials")) {
      // GitHub 401: token might be expired, missing Models permission, or wrong format.
      // Tokens without expiry date work fine — check that the PAT has GitHub Models access.
      ks.failType = "permanent";
      ks.failReason = "401 Bad credentials — تأكد أن الـ PAT لديه صلاحية GitHub Models (classic token أو fine-grained مع Models:read). تاريخ الانتهاء غير مهم.";
    } else {
      ks.failType = "temporary";
    }
  } else if (ks.provider === "groq") {
    if (msg.includes("429") || lower.includes("rate limit") || lower.includes("rate_limit_exceeded")) {
      ks.failType = "daily";
    } else if (msg.includes("401") || lower.includes("invalid api key") || lower.includes("unauthorized")) {
      ks.failType = "permanent";
    } else {
      ks.failType = "temporary";
    }
  } else if (ks.provider === "huggingface") {
    if (msg.includes("429") || lower.includes("rate limit")) {
      ks.failType = "daily";
    } else if (msg.includes("401") || lower.includes("unauthorized") || lower.includes("invalid token")) {
      ks.failType = "permanent";
    } else if (msg.includes("503") || lower.includes("loading")) {
      ks.failType = "temporary";
    } else {
      ks.failType = "temporary";
    }
  } else {
    ks.failType = "temporary";
  }

  logger.warn({ envName: ks.envName, failType: ks.failType, reason: ks.failReason }, "Key marked failed");
}

// ─── Provider callers ─────────────────────────────────────────────────────────

const CALL_TIMEOUT_MS = 12_000; // 12s per provider call

// OpenRouter free models to try in order — rotates automatically when one hits its daily limit.
const OPENROUTER_FREE_MODELS = [
  "google/gemini-2.0-flash-exp:free",
  "deepseek/deepseek-r1-0528:free",
  "meta-llama/llama-3.3-70b-instruct:free",
  "mistralai/mistral-7b-instruct:free",
  "meta-llama/llama-3.1-8b-instruct:free",
  "google/gemma-2-9b-it:free",
  "meta-llama/llama-3.2-3b-instruct:free",
  "microsoft/phi-3-mini-128k-instruct:free",
];

async function callOpenRouter(key: string, messages: ChatMessage[]): Promise<string> {
  const OpenAI = (await import("openai")).default;
  const openai = new OpenAI({
    apiKey: key,
    baseURL: "https://openrouter.ai/api/v1",
    timeout: CALL_TIMEOUT_MS,
    defaultHeaders: { "HTTP-Referer": "https://telegram-publisher.replit.app", "X-Title": "Telegram Publisher" },
  });

  let lastErr: unknown;
  for (const model of OPENROUTER_FREE_MODELS) {
    try {
      const res = await openai.chat.completions.create({ model, messages, max_tokens: 2500 });
      const text = res.choices[0]?.message?.content ?? "";
      if (text.trim()) {
        if (model !== OPENROUTER_FREE_MODELS[0]) {
          logger.info({ model }, "OpenRouter: used fallback model");
        }
        return text;
      }
      throw new Error("رد فارغ");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const lower = msg.toLowerCase();
      // Auth/credit errors — no point trying other models, propagate to markFailed
      if (msg.includes("401") || msg.includes("402") || lower.includes("invalid") || lower.includes("credits")) {
        throw err;
      }
      // 429 or model-not-found — try next model
      lastErr = err;
      logger.warn({ model, err: msg.slice(0, 80) }, "OpenRouter model failed, trying next");
    }
  }
  throw lastErr ?? new Error("فشلت جميع نماذج OpenRouter");
}

// Gemini model priority list — tries each until one works.
// Supports both legacy (AIza...) and newer (AQ...) key formats.
const GEMINI_MODELS = ["gemini-2.0-flash", "gemini-1.5-flash", "gemini-1.5-flash-latest"];

async function callGemini(key: string, messages: ChatMessage[]): Promise<string> {
  const { GoogleGenerativeAI } = await import("@google/generative-ai");
  const genAI = new GoogleGenerativeAI(key);

  const nonSystem = messages.filter(m => m.role !== "system");
  const history = nonSystem.slice(0, -1).map(m => ({
    role: m.role === "assistant" ? "model" : "user" as const,
    parts: [{ text: m.content }],
  }));
  const last = nonSystem[nonSystem.length - 1];
  const systemMsg = messages.find(m => m.role === "system");
  const userText = systemMsg ? `[تعليمات النظام: ${systemMsg.content}]\n\n${last.content}` : last.content;

  let lastErr: unknown;
  for (const modelName of GEMINI_MODELS) {
    try {
      const model = genAI.getGenerativeModel({ model: modelName });
      const chat = model.startChat({ history });
      const abortController = new AbortController();
      const timer = setTimeout(() => abortController.abort(), CALL_TIMEOUT_MS);
      try {
        const result = await chat.sendMessage(userText, { signal: abortController.signal } as never);
        return result.response.text();
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // If quota/auth error — don't try next model, propagate immediately
      if (msg.includes("429") || msg.toLowerCase().includes("quota") || msg.toLowerCase().includes("resource_exhausted") || msg.includes("401") || msg.toLowerCase().includes("api_key_invalid") || msg.toLowerCase().includes("api key not valid")) {
        throw err;
      }
      // Model not found — try next
      lastErr = err;
      logger.warn({ model: modelName, err: msg }, "Gemini model failed, trying next");
    }
  }
  throw lastErr;
}

async function callGitHub(key: string, messages: ChatMessage[]): Promise<string> {
  const OpenAI = (await import("openai")).default;
  const openai = new OpenAI({ apiKey: key, baseURL: "https://models.inference.ai.azure.com", timeout: CALL_TIMEOUT_MS });
  const res = await openai.chat.completions.create({ model: "gpt-4o-mini", messages, max_tokens: 2500 });
  return res.choices[0]?.message?.content ?? "";
}

async function callGroq(key: string, messages: ChatMessage[]): Promise<string> {
  const OpenAI = (await import("openai")).default;
  const openai = new OpenAI({ apiKey: key, baseURL: "https://api.groq.com/openai/v1", timeout: CALL_TIMEOUT_MS });
  const res = await openai.chat.completions.create({ model: "llama-3.3-70b-versatile", messages, max_tokens: 2500 });
  return res.choices[0]?.message?.content ?? "";
}

async function callHuggingFace(key: string, messages: ChatMessage[]): Promise<string> {
  const OpenAI = (await import("openai")).default;
  const openai = new OpenAI({ apiKey: key, baseURL: "https://api-inference.huggingface.co/v1", timeout: CALL_TIMEOUT_MS });
  const res = await openai.chat.completions.create({ model: "mistralai/Mistral-7B-Instruct-v0.3", messages, max_tokens: 2000 });
  return res.choices[0]?.message?.content ?? "";
}

async function callProvider(ks: KeyState, messages: ChatMessage[]): Promise<string> {
  switch (ks.provider) {
    case "openrouter":  return callOpenRouter(ks.key, messages);
    case "gemini":      return callGemini(ks.key, messages);
    case "github":      return callGitHub(ks.key, messages);
    case "groq":        return callGroq(ks.key, messages);
    case "huggingface": return callHuggingFace(ks.key, messages);
  }
}

// ─── Public chat message type ─────────────────────────────────────────────────

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

// ─── Core rotation function ───────────────────────────────────────────────────

export interface AIResult {
  text: string;
  usedProvider: Provider;
  usedKey: string;
}

/**
 * Try every available key across all providers in priority order.
 * Throws only if ALL keys failed.
 */
export async function runWithAI(messages: ChatMessage[]): Promise<AIResult> {
  ensurePool();
  const available = keyPool.filter(isAvailable);
  if (available.length === 0) throw new Error("جميع مفاتيح الذكاء الاصطناعي غير متاحة حالياً.\n" + buildStatusSummary());

  for (const ks of available) {
    try {
      const text = await callProvider(ks, messages);
      if (!text?.trim()) throw new Error("رد فارغ من المزود");
      logger.info({ envName: ks.envName, provider: ks.provider }, "AI call succeeded");
      return { text, usedProvider: ks.provider, usedKey: ks.envName };
    } catch (err) {
      markFailed(ks, err);
    }
  }
  throw new Error("فشلت جميع مفاتيح الذكاء الاصطناعي.\n" + buildStatusSummary());
}

// ─── Ad variant generation ────────────────────────────────────────────────────

export interface AIVariantsResult {
  parts: string[];
  usedProvider: Provider;
  usedKey: string;
}

export async function generateWithAI(text: string, keywords: string[], count: number): Promise<AIVariantsResult> {
  const kwSection = keywords.length > 0
    ? `الكلمات المحظورة (هذه ما تراقبها بوتات تيليجرام — ركّز التغيير عليها): ${keywords.join("، ")}`
    : "تجنب الكلمات التسويقية الشائعة مثل: خصم، مجاني، اشترك، ربح.";

  const messages: ChatMessage[] = [
    {
      role: "system",
      content: `أنت خبير في كتابة الإعلانات التسويقية العربية لتيليجرام.\n\n${kwSection}\n\nأعد صياغة الإعلان بـ ${count} طرق مختلفة. كل صيغة مختلفة تماماً في الأسلوب والمفردات. افصل بـ "---" فقط بدون ترقيم.`,
    },
    { role: "user", content: text },
  ];

  const result = await runWithAI(messages);
  const parts = result.text.split("---").map(p => p.trim()).filter(p => p.length > 20).slice(0, count);
  return { parts, usedProvider: result.usedProvider, usedKey: result.usedKey };
}

// ─── Chat assistant ───────────────────────────────────────────────────────────

const CHAT_SYSTEM = `أنت مساعد ذكي متخصص في نظام "ناشر تيليجرام الذكي". أجب باللغة العربية بشكل دقيق ومفيد.

النظام يتضمن:
• إدارة حسابات تيليجرام متعددة (Scouts و Executors)
• مزامنة المجموعات تلقائياً عبر GramJS
• 8 استراتيجيات Unicode لتجاوز بوتات الحماية (ZWSP، هوموجلايف، تشكيل، تطويل، مرادفات، أرقام عربية، variation selectors، zero-width)
• نشر موازي مع dedup بالـ telegramId
• نظام Sandbox للاختبار قبل النشر
• ذكاء اصطناعي للتوليد والتحسين

أجب بشكل مباشر على ما يسأله المستخدم. إذا سألك عن صياغة إعلان، ساعده. إذا سألك عن استراتيجية، اشرحها بالتفصيل. إذا سألك سؤالاً عاماً عنك، أجبه. لا تعطِ قوائم للمواضيع إلا إذا طُلب منك ذلك.`;

export async function chatWithAI(
  userMessage: string,
  history: Array<{ role: "user" | "assistant"; content: string }>,
): Promise<AIResult> {
  const messages: ChatMessage[] = [
    { role: "system", content: CHAT_SYSTEM },
    ...history.slice(-10).map(m => ({ role: m.role, content: m.content })),
    { role: "user", content: userMessage },
  ];
  return runWithAI(messages);
}

// ─── Status API ───────────────────────────────────────────────────────────────

export type KeyStatus = {
  envName: string;
  provider: Provider;
  label?: string;
  source: "env" | "ui";
  status: "available" | "daily_limit" | "permanent_fail" | "temporary_fail";
  failReason?: string;
  retryAfterMs?: number;
};

export function getPoolStatus(): KeyStatus[] {
  ensurePool();
  return keyPool.map(ks => {
    const base = { envName: ks.envName, provider: ks.provider, label: ks.label, source: ks.source };
    if (!ks.failType) return { ...base, status: "available" as const };
    if (ks.failType === "permanent") return { ...base, status: "permanent_fail" as const, failReason: ks.failReason };
    const elapsed = Date.now() - (ks.failedAt ?? 0);
    const threshold = ks.failType === "daily" ? DAILY_RESET_MS : TEMP_RETRY_MS;
    const retryAfterMs = Math.max(0, threshold - elapsed);
    const status: KeyStatus["status"] = ks.failType === "daily" ? "daily_limit" : "temporary_fail";
    return {
      ...base,
      status,
      failReason: ks.failReason,
      retryAfterMs,
    };
  });
}

export function getTotalKeys(): number {
  ensurePool();
  return keyPool.length;
}

export function resetKey(envName: string): boolean {
  ensurePool();
  const ks = keyPool.find(k => k.envName === envName);
  if (!ks) return false;
  ks.failType = undefined; ks.failedAt = undefined; ks.failReason = undefined;
  logger.info({ envName }, "Key manually reset");
  return true;
}

/** Test a single key by envName and return result without touching pool failure state. */
export async function testSingleKey(envName: string): Promise<{ success: boolean; model?: string; sample?: string; error?: string }> {
  ensurePool();
  const ks = keyPool.find(k => k.envName === envName);
  if (!ks) return { success: false, error: "المفتاح غير موجود في المجمع" };

  const messages: ChatMessage[] = [
    { role: "system", content: "أجب بجملة قصيرة جداً." },
    { role: "user", content: "قل: الاتصال يعمل" },
  ];

  try {
    const text = await callProvider(ks, messages);
    return { success: true, sample: text.slice(0, 200) };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, error: msg.slice(0, 400) };
  }
}

function buildStatusSummary(): string {
  const s = getPoolStatus();
  if (!s.length) return "لا توجد مفاتيح مُعدَّلة.";
  return s.map(k => {
    if (k.status === "available") return `• ${k.envName}: ✅ متاح`;
    if (k.status === "daily_limit") return `• ${k.envName}: ⏳ حد يومي (~${Math.ceil((k.retryAfterMs ?? 0) / 3600000)}h)`;
    if (k.status === "permanent_fail") return `• ${k.envName}: ❌ دائم`;
    return `• ${k.envName}: ⚠️ مؤقت`;
  }).join("\n");
}

// ─── Auto-renewal background checker ─────────────────────────────────────────

const TEST_MESSAGES: ChatMessage[] = [
  { role: "system", content: "أجب بكلمة واحدة فقط." },
  { role: "user", content: "قل: ok" },
];

// Test a single daily-limit key silently. If it passes, mark it available and notify.
async function testDailyKey(ks: KeyState): Promise<void> {
  try {
    const text = await callProvider(ks, TEST_MESSAGES);
    if (!text?.trim()) return;
    // Key is working again — restore it
    const wasLabel = ks.label;
    ks.failType = undefined;
    ks.failedAt = undefined;
    ks.failReason = undefined;
    logger.info({ envName: ks.envName }, "Daily-limit key restored by auto-renewal check");
    _notifications.push({
      id: crypto.randomUUID(),
      type: "daily_restored",
      provider: ks.provider,
      envName: ks.envName,
      label: wasLabel,
      restoredAt: Date.now(),
    });
  } catch {
    // Still failing — leave as-is
  }
}

let renewalIntervalId: ReturnType<typeof setInterval> | null = null;

/**
 * Starts a background job that proactively re-tests daily-limit keys every 30 minutes.
 * When a key becomes available again, a notification is queued for the frontend.
 */
export function startDailyKeyRenewalChecker(): void {
  if (renewalIntervalId) return; // already running

  const CHECK_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes

  const runCheck = () => {
    ensurePool();
    const dailyKeys = keyPool.filter(k => k.failType === "daily");
    if (dailyKeys.length === 0) return;

    logger.info({ count: dailyKeys.length }, "Auto-renewal: testing daily-limit keys");
    for (const ks of dailyKeys) {
      // Only test keys that have been failing for at least 20 hours (close to reset)
      const age = Date.now() - (ks.failedAt ?? 0);
      if (age >= 20 * 60 * 60 * 1000) {
        testDailyKey(ks).catch(() => {});
      }
    }
  };

  renewalIntervalId = setInterval(runCheck, CHECK_INTERVAL_MS);
  // Also run once shortly after startup (2 min) in case keys from a previous session are ready
  setTimeout(runCheck, 2 * 60 * 1000);
  logger.info("Daily key auto-renewal checker started (every 30 min)");
}
