import { Router, type IRouter } from "express";
import { findAll, insertOne, deleteOne, generateId, now } from "../lib/store.js";
import { getPoolStatus, getTotalKeys, resetKey, reloadPool, reloadEnvKeys, testSingleKey, getAndClearNotifications, type Provider, type StoredKey } from "../lib/ai-provider.js";

const router: IRouter = Router();

const VALID_PROVIDERS: Provider[] = ["openrouter", "gemini", "github", "groq", "huggingface"];

// ─── Status ───────────────────────────────────────────────────────────────────

router.get("/ai-keys/status", async (req, res): Promise<void> => {
  const statuses = getPoolStatus();
  const total = getTotalKeys();
  const available = statuses.filter(s => s.status === "available").length;
  res.json({ total, available, keys: statuses });
});

// ─── Notifications (auto-renewal events) ─────────────────────────────────────

router.get("/ai-keys/notifications", async (req, res): Promise<void> => {
  const notifications = getAndClearNotifications();
  res.json(notifications);
});

// ─── List UI-managed keys ─────────────────────────────────────────────────────

router.get("/ai-keys", async (req, res): Promise<void> => {
  const keys = findAll<StoredKey>("ai_keys").map(k => ({
    ...k,
    key: `${k.key.slice(0, 6)}${"*".repeat(Math.max(0, k.key.length - 10))}${k.key.slice(-4)}`,
  }));
  res.json(keys);
});

// ─── Add a key ────────────────────────────────────────────────────────────────

router.post("/ai-keys", async (req, res): Promise<void> => {
  const { provider, label, key } = req.body as { provider?: string; label?: string; key?: string };

  if (!provider || !VALID_PROVIDERS.includes(provider as Provider)) {
    res.status(400).json({ error: `provider غير صالح. القيم المقبولة: ${VALID_PROVIDERS.join(", ")}` });
    return;
  }
  if (!key?.trim()) {
    res.status(400).json({ error: "key مطلوب" });
    return;
  }

  const stored: StoredKey = {
    id: generateId(),
    provider: provider as Provider,
    label: label?.trim() || `${provider} key`,
    key: key.trim(),
    addedAt: now(),
  };

  insertOne("ai_keys", stored);
  reloadPool();

  req.log.info({ provider, label: stored.label }, "AI key added via UI");
  res.status(201).json({ ...stored, key: `${stored.key.slice(0, 6)}${"*".repeat(Math.max(0, stored.key.length - 10))}${stored.key.slice(-4)}` });
});

// ─── Delete a key ─────────────────────────────────────────────────────────────

router.delete("/ai-keys/:id", async (req, res): Promise<void> => {
  const deleted = deleteOne("ai_keys", req.params.id);
  if (!deleted) { res.status(404).json({ error: "المفتاح غير موجود" }); return; }
  reloadPool();
  req.log.info({ id: req.params.id }, "AI key deleted via UI");
  res.sendStatus(204);
});

// ─── Reset key failure state ──────────────────────────────────────────────────

router.post("/ai-keys/reset", async (req, res): Promise<void> => {
  const { envName } = req.body as { envName?: string };
  if (!envName) { res.status(400).json({ error: "envName مطلوب" }); return; }
  const ok = resetKey(envName);
  if (!ok) { res.status(404).json({ error: "المفتاح غير موجود في المجمع" }); return; }
  res.json({ success: true, message: `تم إعادة تعيين المفتاح ${envName}` });
});

// ─── Force reload env keys from process.env ───────────────────────────────────

router.post("/ai-keys/reload-env", async (req, res): Promise<void> => {
  reloadEnvKeys();
  const statuses = getPoolStatus();
  const total = getTotalKeys();
  const available = statuses.filter(s => s.status === "available").length;
  res.json({ success: true, message: "تم إعادة تحميل المفاتيح البيئية", total, available, keys: statuses });
});

// ─── Test a single key by envName ─────────────────────────────────────────────

router.post("/ai-keys/test-single", async (req, res): Promise<void> => {
  const { envName } = req.body as { envName?: string };
  if (!envName) { res.status(400).json({ error: "envName مطلوب" }); return; }
  const result = await testSingleKey(envName);
  res.json(result);
});

// ─── Test all keys in rotation ────────────────────────────────────────────────

router.post("/ai-keys/test", async (req, res): Promise<void> => {
  const { runWithAI } = await import("../lib/ai-provider.js");

  try {
    const result = await runWithAI([
      { role: "system", content: "أجب بجملة قصيرة جداً." },
      { role: "user", content: "قل: الاتصال يعمل" },
    ]);
    res.json({
      success: true,
      usedProvider: result.usedProvider,
      usedKey: result.usedKey,
      sample: result.text.slice(0, 200),
      poolStatus: getPoolStatus(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.json({ success: false, error: msg.slice(0, 500), poolStatus: getPoolStatus() });
  }
});

export default router;
