import { Router, type IRouter } from "express";
import { findAll, insertOne, generateId, now } from "../lib/store.js";
import { AiChatBody } from "@workspace/api-zod";

const router: IRouter = Router();

interface AiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  usedProvider?: string;
  usedKey?: string;
}

// ─── Knowledge Base ───────────────────────────────────────────────────────────

const SYSTEM_CAPABILITIES = `
يمكنني مساعدتك في هذه المهام تحديداً:
• **صياغة الإعلانات**: تحسين نص إعلانك ليتجاوز فلاتر البوتات
• **استراتيجيات التشويه**: شرح الـ 8 استراتيجيات المتاحة وأفضل وقت لاستخدام كل منها
• **إدارة الجلسات**: نصائح إعداد الحسابات، الحدود اليومية، وتجنب الحظر
• **إدارة المجموعات**: كيفية مزامنة المجموعات وتصفية الأنسب للنشر
• **بوتات الحماية**: تحليل آليات عمل البوتات ومعرفة كيف تكتشف الإعلانات
• **كشافة Sandbox**: استراتيجية اختبار الإعلانات قبل النشر الفعلي
• **إعدادات النشر**: تحديد التأخير المثالي والحسابات المناسبة
• **تحليل النتائج**: قراءة تقارير الحملات ونسب النجاح

لا أستطيع فعل هذه الأشياء مباشرةً:
• تنفيذ النشر أو إرسال الرسائل — افعل ذلك من صفحة "نشر الإعلانات"
• تعديل نصوص الإعلانات — افعل ذلك من صفحة "إدارة الإعلانات"
• إضافة حسابات أو مجموعات — افعل ذلك من صفحة "الحسابات والجلسات"
• الوصول لحسابك الشخصي على تيليجرام
`;

// ─── Pattern-based Smart Response Engine ─────────────────────────────────────

type ResponseRule = {
  patterns: RegExp[];
  response: string | (() => string);
};

const rules: ResponseRule[] = [
  {
    patterns: [/مرحب|أهل|هل|كيف حال|صباح|مساء|السلام|hi\b|hello/i],
    response: `أهلاً وسهلاً! 👋 أنا المساعد الذكي لنظام الناشر.

${SYSTEM_CAPABILITIES}

بماذا يمكنني مساعدتك اليوم؟`,
  },
  {
    patterns: [/ماذا تستطيع|ايش تقدر|ما تقدر|ما تعرف|ماذا يمكن|ايش اقدر|capabilities|what can|help me/i],
    response: SYSTEM_CAPABILITIES,
  },
  {
    patterns: [/بوت|bot|سبام|spam|فلتر|filter|كشف|detect|حماية|guard/i],
    response: `**كيف تعمل بوتات الحماية في تيليجرام؟**

البوتات المشرفة تستخدم ثلاث آليات رئيسية:

**1️⃣ فلاتر الكلمات المفتاحية**
تبحث عن كلمات مثل: "إعلان"، "مجاني"، "اشترِ"، "t.me/" وما شابهها. الحل: استخدم مرادفات وتشويه Unicode.

**2️⃣ فلاتر الروابط**
تحظر أي رابط خارجي أو دعوة لمجموعات. الحل: إخفاء الرابط في نص Markdown أو استخدام URL Shortener.

**3️⃣ أنظمة الحظر الشامل (CAS / بلاك ليست)**
تشارك قوائم الأرقام المحظورة بين مئات المجموعات. الحل: استخدم حسابات نظيفة + تنويع أسلوب الكتابة.

**نصيحة عملية:** أضف البوت المشرف في مجموعتك التجريبية من صفحة "بوتات الحماية" لاستخراج كلماته المحظورة تلقائياً.`,
  },
  {
    patterns: [/تجاوز|تخط|bypass|تحاي|obfuscat|تشويه|obfuscation|unicode|unicode/i],
    response: `**الـ 8 استراتيجيات لتجاوز فلاتر البوتات:**

**1. أحرف عرض صفري (ZWSP/ZWNJ)**
إدراج أحرف غير مرئية بين أحرف الكلمات الحساسة. الأقوى ضد الفلاتر النصية البسيطة.

**2. المرادفات العربية**
استبدال "إعلان" بـ "إشعار" أو "تنبيه"، "اشترِ" بـ "احصل على"... النظام يملك 50+ زوج.

**3. الحروف المتشابهة (Homoglyphs)**
ك → ک (فارسية)، ه → ھ (هندية)، ي → ی (فارسية) — تبدو متطابقة بصرياً لكن مختلفة في الكود.

**4. التشكيل (Diacritics)**
إضافة فتحة أو كسرة خفية داخل الكلمة — تكسر التطابق الدقيق دون التأثير على القراءة.

**5. التطويل العربي (Tatweel)**
إضافة مدة (ـ) بين الأحرف مثل: إعـلان.

**6. علامات الاتجاه (LRM/RLM)**
إدراج علامات Unicode للاتجاه غير مرئية بين الكلمات.

**7. الأرقام العربية-الهندية**
تحويل أرقام الرابط من 123 إلى ١٢٣.

**8. الاستراتيجية المدمجة**
دمج عدة تقنيات معاً — الأقوى ضد البوتات المتطورة.

👉 يمكنك توليد صيغ مشوهة من صفحة "إدارة الإعلانات" ← "توليد ذكي"`,
  },
  {
    patterns: [/إعلان|اعلان|نص|صياغ|كتاب|ad text|write|content|محتوى/i],
    response: `**كيف تكتب إعلاناً يتجاوز الفلاتر؟**

**✅ افعل:**
- ابدأ بجملة تفاعلية أو سؤال: "هل تبحث عن...؟"
- استخدم صياغة مجتمعية: "شاركنا" بدلاً من "اشتر الآن"
- ضع الرابط في نص Markdown: \`[تواصل معنا](رابطك)\`
- اجعل النص قصيراً ومباشراً (3-5 أسطر)
- استخدم الإيموجي باعتدال لتقطيع النص ✅

**❌ تجنب:**
- كلمات: إعلان، مجاني، عرض، فرصة، احصل، t.me مباشرة
- الروابط المكشوفة مثل https://...
- نفس النص بالضبط في كل مجموعة — استخدم صيغاً متعددة
- إرسال رسائل متتالية في نفس المجموعة

بعد كتابة النص، استخدم "توليد ذكي" في صفحة الإعلانات لإنشاء 7 صيغ مشوهة تلقائياً.`,
  },
  {
    patterns: [/جلسة|session|حساب|account|ban|حظر|limit|حد|daily|يومي/i],
    response: `**إدارة الجلسات والحسابات بأمان:**

**الحدود اليومية المنصوحة:**
- حساب جديد (أقل من شهر): 15-20 رسالة/يوم
- حساب عادي (1-6 أشهر): 30-40 رسالة/يوم  
- حساب قديم (أكثر من سنة): حتى 50 رسالة/يوم

**التوقيت:**
- التأخير الأدنى بين الرسائل: 60 ثانية
- التأخير المثالي: 90-120 ثانية (عشوائي)
- لا ترسل في الفترة 2AM-7AM بتوقيت المجموعة

**علامات تحذير قبل الحظر:**
- "MESSAGE_WAIT_REQUIRED" → أبطئ الإرسال فوراً
- "CHAT_WRITE_FORBIDDEN" → المجموعة حظرت حسابك
- "PEER_FLOOD" → الحساب يقترب من الحظر العام

**أنواع الحسابات:**
- **كشاف (SCOUT)**: للفحص والمراقبة — لا ينشر إعلانات
- **منفذ (EXECUTOR)**: ينشر في كل مجموعاته المزامنة بالتوازي`,
  },
  {
    patterns: [/مجموعة|groups?|sync|مزامن|تزامن|channel|قناة/i],
    response: `**إدارة المجموعات وعملية المزامنة:**

**كيف تعمل المزامنة؟**
بعد التحقق من رمز OTP، يقوم النظام تلقائياً بجلب كل المجموعات التي الحساب عضو فيها عبر GramJS.

**لمزامنة المجموعات يدوياً:**
صفحة "الحسابات والجلسات" ← اضغط زر "مزامنة" على الحساب المطلوب

**كيف يعمل النشر؟**
- كل حساب منفذ ينشر في **كل** مجموعاته المزامنة بشكل مستقل وبالتوازي
- إذا تشارك حسابان في نفس المجموعة → ينشر فيها الحساب الأول فقط (تجنب التكرار)
- التقدم يظهر لكل حساب بشكل منفصل في صفحة النشر

**فلترة المجموعات:**
- "canSendMessages: false" → المجموعة ممنوع النشر فيها
- المجموعات المعطلة تُستبعد تلقائياً من الحملة`,
  },
  {
    patterns: [/كشاف|scout|sandbox|تجريب|اختبار|preflight|فحص مسبق/i],
    response: `**استراتيجية الكشافة (بدون الانضمام للمجموعات المستهدفة):**

**الطريقة المنصوحة — Sandbox خاص:**
1. أنشئ مجموعة خاصة يمكنك التحكم بها
2. أضف البوتات المشرفة للمجموعات المستهدفة إلى مجموعتك (مثل @SafeGuardRobot)
3. اختبر إعلاناتك في مجموعتك — البوت سيكشف ما يكشفه في المجموعة الحقيقية
4. سجّل الكلمات التي تسبب الحظر وأضفها في صفحة "بوتات الحماية"

**الفحص المسبق (Preflight):**
من صفحة "تقارير الاستطلاع" يمكنك:
- إدخال نص الإعلان
- اختيار البوتات التي ستواجهها
- فحص النص للكلمات المحظورة قبل النشر الفعلي

**التعلم من الحملات:**
النظام يحفظ تلقائياً أسباب فشل كل رسالة، مما يبني قاعدة معرفة تلقائية.`,
  },
  {
    patterns: [/نشر|publish|حملة|campaign|إرسال|send|وقت|time|schedule|جدول/i],
    response: `**إعدادات النشر المثالية:**

**من صفحة "نشر الإعلانات":**
- اختر الإعلان المراد نشره
- حدد "الكل" أو حسابات بعينها
- اضبط التأخير الأدنى: **60 ثانية** (لا تقل عن ذلك)
- اضبط التأخير الأقصى: **120 ثانية** (تنويع طبيعي)

**أوقات النشر المثالية (بالتوقيت الخليجي):**
- الصباح: 8:00 - 11:00 AM (أعلى نشاط)
- المساء: 7:00 - 10:00 PM (ذروة المشاركة)
- تجنب: 12AM - 6AM (قليل نشاط + خطر الكشف)

**استراتيجية الصيغ المتعددة:**
قبل النشر، تأكد من توليد 7+ صيغ مشوهة للإعلان. النظام سيستخدم صيغة مختلفة في كل دورة نشر.

**مراقبة النتائج:**
شريط التقدم يُظهر لكل حساب: عدد النجاحات، الفشل، والمجموعة الحالية.`,
  },
  {
    patterns: [/تحليل|analyze|نتيج|result|تقرير|report|إحصاء|stats|أداء|performance/i],
    response: `**قراءة نتائج الحملة وتحسينها:**

**مؤشرات النجاح:**
- ✅ "نُشر بنجاح" — الرسالة وصلت ولم تُحذف
- ⚠️ "مرفوض" — المجموعة رفضت الرسالة (فلتر)
- ❌ "فشل" — خطأ في الشبكة أو الجلسة

**نسب القبول المتوقعة:**
- بدون تشويه: 30-50% قبول في المجموعات المحمية
- مع التشويه البسيط (استراتيجية 1-2): 60-70%
- مع التشويه المدمج (استراتيجية 8): 80-90%

**خطوات التحسين:**
1. اطلع على تقارير الاستطلاع لتحديد المجموعات عالية الفشل
2. أضف الكلمات المحظورة المكتشفة لصفحة "بوتات الحماية"
3. أعد توليد الصيغ المشوهة بعد تحديث الكلمات
4. حاول بالاستراتيجية المدمجة (رقم 8) للمجموعات الصعبة`,
  },
  {
    patterns: [/api|api_id|api_hash|telegram api|credentials|مفاتيح|بيانات|متغيرات|secrets/i],
    response: `**إعداد مفاتيح Telegram API:**

**للحصول على API_ID وAPI_HASH:**
1. افتح https://my.telegram.org/apps على متصفحك
2. سجّل الدخول برقم هاتفك
3. اضغط "Create new application"
4. احفظ: **api_id** (رقم) و **api_hash** (نص طويل)

**إضافة المفاتيح للنظام:**
في Replit: القفل 🔒 ← Secrets ← أضف:
- \`TELEGRAM_API_ID\` = الرقم
- \`TELEGRAM_API_HASH\` = النص الطويل

**بدون المفاتيح:**
النظام يعمل في **وضع المحاكاة** — كل الجلسات والمجموعات والنشر مُحاكى بشكل واقعي للاختبار.

**بعد إضافة المفاتيح:**
أعد تشغيل السيرفر وأضف جلسة جديدة — ستصلك رسالة OTP حقيقية على تيليجرام.`,
  },
  {
    patterns: [/mongodb|قاعدة بيانات|database|بيانات دائم|persistent|mongo/i],
    response: `**إعداد قاعدة البيانات MongoDB:**

النظام يعمل افتراضياً بـ **JSON files** (بسيط ولا يحتاج إعداداً).
للتخزين الدائم في الإنتاج، يمكنك إضافة MongoDB:

**خطوات الإعداد:**
1. أنشئ قاعدة بيانات في [MongoDB Atlas](https://cloud.mongodb.com) (مجاني)
2. احصل على رابط الاتصال (Connection String)
3. في Replit Secrets، أضف:
   \`MONGODB_URL\` = رابط الاتصال الخاص بك

**عند إضافة MONGODB_URL:**
- ينتقل النظام تلقائياً لاستخدام MongoDB
- يُزامن البيانات الموجودة في JSON تلقائياً
- كل عملية كتابة تُحفظ في MongoDB أيضاً (كـ backup)`,
  },
];

function generateAiResponse(message: string): string {
  const msg = message.trim();

  for (const rule of rules) {
    if (rule.patterns.some((p) => p.test(msg))) {
      return typeof rule.response === "function" ? rule.response() : rule.response;
    }
  }

  const words = msg.split(/\s+/).slice(0, 6).join(" ");
  return `شكراً على سؤالك حول: "${words}...".

للمساعدة بشكل أفضل، يمكنك سؤالي عن أي من هذه المحاور:

📌 **استراتيجيات تجاوز البوتات** — كيف تعمل الـ 8 تقنيات المتاحة
📌 **صياغة الإعلانات** — كيف تكتب نصاً يتجاوز الفلاتر
📌 **إدارة الجلسات** — حدود النشر اليومية، التوقيت، تجنب الحظر
📌 **المجموعات والمزامنة** — كيف يعمل النشر الموازي
📌 **الكشافة Sandbox** — اختبار الإعلانات قبل النشر الفعلي
📌 **إعداد API تيليجرام** — كيف تحصل على مفاتيح الاتصال
📌 **قاعدة البيانات** — إعداد MongoDB للتخزين الدائم

أو اسألني بشكل أوضح وسأحاول المساعدة! 😊`;
}

// ─── Routes ───────────────────────────────────────────────────────────────────

router.get("/ai/history", async (req, res): Promise<void> => {
  const messages = findAll<AiMessage>("ai_messages")
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
    .slice(-100);
  res.json(messages);
});

router.post("/ai/chat", async (req, res): Promise<void> => {
  const parsed = AiChatBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const userMessage: AiMessage = {
    id: generateId(),
    role: "user",
    content: parsed.data.message,
    timestamp: now(),
  };
  insertOne("ai_messages", userMessage);

  const history = findAll<AiMessage>("ai_messages")
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
    .slice(-20)
    .filter(m => m.id !== userMessage.id)
    .map(m => ({ role: m.role, content: m.content }));

  let replyText: string;
  let aiProvider: string | undefined;
  let aiKey: string | undefined;

  try {
    const { chatWithAI } = await import("../lib/ai-provider.js");
    const result = await chatWithAI(parsed.data.message, history);
    replyText = result.text;
    aiProvider = result.usedProvider;
    aiKey = result.usedKey;
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 200) : String(err);
    replyText = generateAiResponse(parsed.data.message);
    aiProvider = "pattern";
    req.log.warn({ err: msg }, "AI chat fallback to pattern-based");
  }

  const assistantMessage: AiMessage = {
    id: generateId(),
    role: "assistant",
    content: replyText,
    timestamp: now(),
    usedProvider: aiProvider,
    usedKey: aiKey,
  };
  insertOne("ai_messages", assistantMessage);

  req.log.info({ messageLength: parsed.data.message.length, aiProvider }, "AI chat processed");
  res.json({ reply: replyText, timestamp: assistantMessage.timestamp, aiProvider, aiKey });
});

router.delete("/ai/history", async (req, res): Promise<void> => {
  const { writeFileSync, existsSync } = await import("fs");
  const { resolve } = await import("path");
  const fp = resolve("artifacts/api-server/data/ai_messages.json");
  if (existsSync(fp)) writeFileSync(fp, "[]", "utf-8");
  res.sendStatus(204);
});

export default router;
