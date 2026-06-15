import { Router, type IRouter } from "express";
import { findAll, findById, insertOne, updateOne, deleteOne, generateId, now } from "../lib/store.js";
import { generateObfuscatedVariants } from "../lib/obfuscate.js";
import { sendMessage } from "../lib/telegram-client.js";
import { generateWithAI, getPoolStatus, resetKey, getTotalKeys } from "../lib/ai-provider.js";
import {
  CreateAdBody,
  GetAdParams,
  UpdateAdParams,
  UpdateAdBody,
  DeleteAdParams,
  GenerateAdVariantsParams,
  GenerateAdVariantsBody,
} from "@workspace/api-zod";

const router: IRouter = Router();

export interface AdVariant {
  text: string;
  strategy?: string;
  status: "SAFE" | "BLOCKED" | "UNTESTED";
  isActive?: boolean;
}

export interface Ad {
  id: string;
  title: string;
  originalText: string;
  mediaType: "photo" | "video" | "document" | "none" | null;
  mediaCaption: string | null;
  variants: AdVariant[];
  activeVariantIndices: number[];
  createdAt: string;
}

// ─── CRUD Routes ──────────────────────────────────────────────────────────────

router.get("/ads", async (req, res): Promise<void> => {
  const ads = findAll<Ad>("ads");
  res.json(ads);
});

router.post("/ads", async (req, res): Promise<void> => {
  const parsed = CreateAdBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const ad: Ad = {
    id: generateId(),
    title: parsed.data.title,
    originalText: parsed.data.originalText,
    mediaType: (parsed.data.mediaType as Ad["mediaType"]) ?? "none",
    mediaCaption: parsed.data.mediaCaption ?? null,
    variants: [],
    activeVariantIndices: [],
    createdAt: now(),
  };

  insertOne("ads", ad);
  req.log.info({ adTitle: ad.title }, "Ad created");
  res.status(201).json(ad);
});

// ─── AI key pool status (must be before /ads/:id) ────────────────────────────

router.get("/ads/ai-status", async (req, res): Promise<void> => {
  const statuses = getPoolStatus();
  const total = getTotalKeys();
  const available = statuses.filter(s => s.status === "available").length;
  res.json({ total, available, keys: statuses });
});

router.post("/ads/ai-reset-key", async (req, res): Promise<void> => {
  const { envName } = req.body as { envName?: string };
  if (!envName) { res.status(400).json({ error: "envName مطلوب" }); return; }
  const ok = resetKey(envName);
  if (!ok) { res.status(404).json({ error: "المفتاح غير موجود" }); return; }
  res.json({ success: true, message: `تم إعادة تعيين المفتاح ${envName}` });
});

// ─── Test AI provider (must be before /ads/:id) ───────────────────────────────

router.get("/ads/test-ai", async (req, res): Promise<void> => {
  const total = getTotalKeys();
  if (total === 0) {
    res.json({ working: false, error: "لا يوجد مزود ذكاء اصطناعي مُعدَّل (OPENROUTER_API_KEY / GEMINI_API_KEY / GITHUB_GPT)" });
    return;
  }

  const testText = "انضم إلى مجتمعنا واحصل على خصومات حصرية ومجانية. سجّل الآن للاستفادة من العروض الحصرية.";
  const testKeywords = ["خصومات", "مجانية", "سجّل"];

  try {
    const result = await generateWithAI(testText, testKeywords, 1);
    const sample = result.parts[0]?.slice(0, 300) ?? null;
    res.json({
      provider: result.usedProvider,
      usedKey: result.usedKey,
      working: sample !== null && sample.length > 10,
      sample,
      poolStatus: getPoolStatus(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.json({ working: false, error: msg.slice(0, 500), poolStatus: getPoolStatus() });
  }
});

router.get("/ads/:id", async (req, res): Promise<void> => {
  const params = GetAdParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }

  const ad = findById<Ad>("ads", params.data.id);
  if (!ad) { res.status(404).json({ error: "الإعلان غير موجود" }); return; }

  res.json(ad);
});

router.patch("/ads/:id", async (req, res): Promise<void> => {
  const params = UpdateAdParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }

  const parsed = UpdateAdBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const updated = updateOne<Ad>("ads", params.data.id, parsed.data);
  if (!updated) { res.status(404).json({ error: "الإعلان غير موجود" }); return; }

  res.json(updated);
});

router.delete("/ads/:id", async (req, res): Promise<void> => {
  const params = DeleteAdParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }

  const deleted = deleteOne("ads", params.data.id);
  if (!deleted) { res.status(404).json({ error: "الإعلان غير موجود" }); return; }

  res.sendStatus(204);
});

// ─── Variant Management ───────────────────────────────────────────────────────

// Add manual variant
router.post("/ads/:id/variants", async (req, res): Promise<void> => {
  const ad = findById<Ad>("ads", req.params.id);
  if (!ad) { res.status(404).json({ error: "الإعلان غير موجود" }); return; }

  const { text, strategy } = req.body as { text?: string; strategy?: string };
  if (!text || text.trim().length === 0) {
    res.status(400).json({ error: "نص الصيغة مطلوب" });
    return;
  }

  const newVariant: AdVariant = {
    text: text.trim(),
    strategy: strategy ?? "يدوي",
    status: "UNTESTED",
  };

  const updatedVariants = [...(ad.variants ?? []), newVariant];
  const updated = updateOne<Ad>("ads", ad.id, { variants: updatedVariants });
  res.json(updated);
});

// Update a specific variant
router.patch("/ads/:id/variants/:index", async (req, res): Promise<void> => {
  const ad = findById<Ad>("ads", req.params.id);
  if (!ad) { res.status(404).json({ error: "الإعلان غير موجود" }); return; }

  const idx = parseInt(req.params.index);
  if (isNaN(idx) || idx < 0 || idx >= (ad.variants?.length ?? 0)) {
    res.status(400).json({ error: "رقم الصيغة غير صالح" });
    return;
  }

  const { text, strategy, status } = req.body as Partial<AdVariant>;
  const updatedVariants = [...(ad.variants ?? [])];
  updatedVariants[idx] = {
    ...updatedVariants[idx],
    ...(text !== undefined ? { text } : {}),
    ...(strategy !== undefined ? { strategy } : {}),
    ...(status !== undefined ? { status } : {}),
  };

  const updated = updateOne<Ad>("ads", ad.id, { variants: updatedVariants });
  res.json(updated);
});

// Delete a specific variant
router.delete("/ads/:id/variants/:index", async (req, res): Promise<void> => {
  const ad = findById<Ad>("ads", req.params.id);
  if (!ad) { res.status(404).json({ error: "الإعلان غير موجود" }); return; }

  const idx = parseInt(req.params.index);
  if (isNaN(idx) || idx < 0 || idx >= (ad.variants?.length ?? 0)) {
    res.status(400).json({ error: "رقم الصيغة غير صالح" });
    return;
  }

  const updatedVariants = (ad.variants ?? []).filter((_, i) => i !== idx);
  const updatedActive = (ad.activeVariantIndices ?? [])
    .filter(i => i !== idx)
    .map(i => (i > idx ? i - 1 : i));

  const updated = updateOne<Ad>("ads", ad.id, {
    variants: updatedVariants,
    activeVariantIndices: updatedActive,
  });
  res.json(updated);
});

// Set active variants
router.patch("/ads/:id/active-variants", async (req, res): Promise<void> => {
  const ad = findById<Ad>("ads", req.params.id);
  if (!ad) { res.status(404).json({ error: "الإعلان غير موجود" }); return; }

  const { activeVariantIndices } = req.body as { activeVariantIndices: number[] };
  if (!Array.isArray(activeVariantIndices)) {
    res.status(400).json({ error: "activeVariantIndices يجب أن تكون مصفوفة" });
    return;
  }

  const maxIdx = (ad.variants?.length ?? 0) - 1;
  const valid = activeVariantIndices.filter(i => typeof i === "number" && i >= 0 && i <= maxIdx);
  const updated = updateOne<Ad>("ads", ad.id, { activeVariantIndices: valid });
  res.json(updated);
});

// ─── Generate Variants (AI + Obfuscation) ────────────────────────────────────

router.post("/ads/:id/generate", async (req, res): Promise<void> => {
  const params = GenerateAdVariantsParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }

  const bodyParsed = GenerateAdVariantsBody.safeParse(req.body);
  if (!bodyParsed.success) { res.status(400).json({ error: bodyParsed.error.message }); return; }

  const ad = findById<Ad>("ads", params.data.id);
  if (!ad) { res.status(404).json({ error: "الإعلان غير موجود" }); return; }

  const requestedCount = bodyParsed.data.count ?? 7;
  const bots = findAll<{ id: string; blockedKeywords: string[] }>("bots");
  const allBlockedKeywords = bots.flatMap(b => b.blockedKeywords ?? []);

  let variants: AdVariant[] = [];
  let aiUsed = false;
  let aiProvider = "";
  let aiKey = "";
  let aiWarning: string | undefined;

  // ── Try AI rotation (tries every available key across all providers) ──
  try {
    const aiResult = await generateWithAI(ad.originalText, allBlockedKeywords, requestedCount);
    variants = aiResult.parts.map((t, i) => ({
      text: t,
      strategy: `AI ${aiResult.usedProvider} (${aiResult.usedKey}) - صياغة ${i + 1}`,
      status: "UNTESTED" as const,
    }));
    aiUsed = true;
    aiProvider = aiResult.usedProvider;
    aiKey = aiResult.usedKey;
    req.log.info({ adId: params.data.id, count: variants.length, provider: aiProvider, key: aiKey }, "AI variants generated");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    aiWarning = msg.slice(0, 400);
    req.log.warn({ err: msg }, "All AI keys failed — falling back to obfuscation");
  }

  // ── Obfuscation fallback / top-up ──
  if (!aiUsed || variants.length < requestedCount) {
    const remaining = requestedCount - variants.length;
    const results = generateObfuscatedVariants(ad.originalText, allBlockedKeywords, remaining);
    const obfuscatedVariants: AdVariant[] = results.map(r => ({
      text: r.text,
      strategy: r.strategy,
      status: "UNTESTED" as const,
    }));
    variants = [...variants, ...obfuscatedVariants];
  }

  if (variants.length === 0) {
    res.status(500).json({ error: "فشل توليد الصيغ" });
    return;
  }

  const updated = updateOne<Ad>("ads", params.data.id, { variants });
  if (!updated) { res.status(500).json({ error: "فشل تحديث الإعلان" }); return; }

  let message: string;
  if (aiUsed) {
    message = `تم توليد ${variants.length} صيغة بالذكاء الاصطناعي (${aiProvider} — ${aiKey}) مع التركيز على الكلمات الحساسة`;
  } else {
    message = `تم توليد ${variants.length} صيغة بتقنيات Unicode العربية المتقدمة${aiWarning ? " (الذكاء الاصطناعي غير متاح مؤقتاً)" : ""}`;
  }

  req.log.info({ adId: params.data.id, count: variants.length, aiUsed, aiProvider }, "Variants generated");
  res.json({ ...updated, aiUsed, aiProvider, aiKey, aiWarning, message });
});

// ─── Test send (single variant → single group) ────────────────────────────────

router.post("/ads/test-send", async (req, res): Promise<void> => {
  const { adId, variantIndex, sessionId, groupUsername } = req.body as {
    adId?: string; variantIndex?: number; sessionId?: string; groupUsername?: string;
  };

  if (!adId || variantIndex === undefined || !sessionId || !groupUsername) {
    res.status(400).json({ error: "adId, variantIndex, sessionId, groupUsername مطلوبة" });
    return;
  }

  const ad = findById<Ad>("ads", adId);
  if (!ad) { res.status(404).json({ error: "الإعلان غير موجود" }); return; }

  const variant = ad.variants?.[variantIndex];
  if (!variant) { res.status(404).json({ error: "الصيغة غير موجودة" }); return; }

  interface SessionMin { id: string; phone: string; sessionStr?: string; deviceModel?: string | null; status: string; }
  const sessions = findAll<SessionMin>("sessions");
  const session = sessions.find(s => s.id === sessionId);
  if (!session) { res.status(404).json({ error: "الجلسة غير موجودة" }); return; }

  const result = await sendMessage(
    session.id,
    session.phone,
    session.sessionStr ?? "",
    session.deviceModel ?? "iPhone 14",
    groupUsername,
    variant.text
  );

  res.json({ ...result, variantText: variant.text.slice(0, 100) });
});

// ─── Obfuscation preview (for manual variant builder) ─────────────────────────

router.post("/ads/obfuscate-preview", async (req, res): Promise<void> => {
  const { text, strategies, blockedKeywords } = req.body as {
    text: string;
    strategies: string[];
    blockedKeywords?: string[];
  };
  if (!text || !strategies) { res.status(400).json({ error: "text and strategies required" }); return; }
  const { applyNamedStrategies, detectBlockedKeywords } = await import("../lib/obfuscate.js");
  const detected = detectBlockedKeywords(text, blockedKeywords ?? []);
  const result = applyNamedStrategies(text, detected, strategies);
  res.json({ result, detectedKeywords: detected });
});

router.post("/ads/detect-keywords", async (req, res): Promise<void> => {
  const { text, extraKeywords } = req.body as { text: string; extraKeywords?: string[] };
  if (!text) { res.status(400).json({ error: "text required" }); return; }
  const { detectBlockedKeywords } = await import("../lib/obfuscate.js");
  const keywords = detectBlockedKeywords(text, extraKeywords ?? []);
  res.json({ keywords });
});

export default router;
