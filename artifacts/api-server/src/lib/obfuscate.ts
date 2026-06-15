/**
 * Advanced Arabic/Unicode Obfuscation Engine
 * Key principle: Bots scan for SPECIFIC keywords, not all text.
 * So we apply heavy obfuscation to sensitive keywords and light/no changes to the rest.
 */

const ZW = {
  ZWSP: "\u200B",
  ZWNJ: "\u200C",
  ZWJ:  "\u200D",
  WJ:   "\u2060",
  SHY:  "\u00AD",
  LRM:  "\u200E",
  RLM:  "\u200F",
  BOM:  "\uFEFF",
} as const;

const ARABIC_HOMOGLYPHS: Record<string, string[]> = {
  "ا": ["ﺍ", "ﺎ", "\u0627\u200C"],
  "ب": ["ﺏ", "ﺑ", "\u0628\u200B"],
  "ت": ["ﺕ", "ﺗ", "\u062A\u200C"],
  "ث": ["ﺙ", "ﺛ", "\u062B\u200B"],
  "ج": ["ﺝ", "ﺟ", "\u062C\u200D"],
  "ح": ["ﺡ", "ﺣ", "\u062D\u200B"],
  "خ": ["ﺥ", "ﺧ", "\u062E\u200C"],
  "د": ["ﺩ", "\u062F\u200B"],
  "ذ": ["ﺫ", "\u0630\u200C"],
  "ر": ["ﺭ", "\u0631\u200B"],
  "ز": ["ﺯ", "\u0632\u200C"],
  "س": ["ﺱ", "ﺳ", "\u0633\u200B"],
  "ش": ["ﺵ", "ﺷ", "\u0634\u200C"],
  "ص": ["ﺹ", "ﺻ", "\u0635\u200B"],
  "ض": ["ﺽ", "ﺿ", "\u0636\u200C"],
  "ط": ["ﻁ", "ﻃ", "\u0637\u200B"],
  "ظ": ["ﻅ", "ﻇ", "\u0638\u200C"],
  "ع": ["ﻉ", "ﻋ", "\u0639\u200B"],
  "غ": ["ﻍ", "ﻏ", "\u063A\u200C"],
  "ف": ["ﻑ", "ﻓ", "\u0641\u200B"],
  "ق": ["ﻕ", "ﻗ", "\u0642\u200C"],
  "ك": ["\u06A9", "\u06AA", "ﻙ", "ﻛ"],
  "ل": ["ﻝ", "ﻟ", "\u0644\u200B"],
  "م": ["ﻡ", "ﻣ", "\u0645\u200C"],
  "ن": ["ﻥ", "ﻧ", "\u0646\u200B"],
  "ه": ["\u06BE", "\u06C1", "ﻩ", "ﻫ"],
  "و": ["ﻭ", "\u0648\u200B"],
  "ي": ["\u06CC", "\u06D2", "ﻱ", "ﻳ"],
  "ة": ["ﺓ", "\u0629\u200B"],
  "ى": ["\u06CC", "ﻯ", "\u0649\u200C"],
  "ؤ": ["ﺅ", "\u0624\u200B"],
  "ئ": ["ﺉ", "\u0626\u200C"],
  "أ": ["ﺃ", "\u0623\u200B"],
  "إ": ["ﺇ", "\u0625\u200C"],
  "آ": ["ﺁ", "\u0622\u200B"],
};

const DIACRITICS = [
  "\u064E", "\u064F", "\u0650", "\u0651", "\u0652",
  "\u064B", "\u064C", "\u064D",
];

export const SYNONYMS: Record<string, string[]> = {
  "إعلان":       ["إشعار", "تنبيه", "خبر", "بلاغ", "مشاركة"],
  "عرض":         ["فرصة", "مبادرة", "خيار", "بديل", "تسهيل"],
  "خصم":         ["تخفيض خاص", "مميز", "وفورات", "توفير", "فائدة"],
  "خصومات":      ["تخفيضات", "مزايا", "فرص التوفير", "مكاسب", "عوائد"],
  "اشترك":       ["انضم إلينا", "كن معنا", "شاركنا", "تواصل معنا"],
  "سجّل":        ["أضف بياناتك", "تواصل", "أخبرنا", "راسلنا"],
  "سجل":         ["تواصل", "راسلنا", "تفضل بالتسجيل", "قدّم طلبك"],
  "اشترى":       ["احصل على", "اطلب", "جرّب", "اكتشف"],
  "اشتري":       ["احصل على", "اطلب الآن", "لا تفوّت"],
  "شراء":        ["الحصول", "الاقتناء", "الطلب"],
  "بيع":         ["تقديم", "توفير", "مشاركة"],
  "ربح":         ["فائدة", "عائد", "مكسب", "استثمار"],
  "مجاني":       ["بلا تكلفة", "هدية", "مكافأة", "امتيازك", "حق لك"],
  "مجانا":       ["بدون مقابل", "هدية منا", "تقدير منا"],
  "مجانًا":      ["بلا رسوم", "هبة", "دون تكلفة"],
  "استثمر":      ["استثمر وقتك", "ضع ثقتك في", "طوّر"],
  "ربح سريع":    ["نتائج مبكرة", "تطور سريع", "نجاح مضمون"],
  "احذر":        ["انتبه", "لاحظ", "تذكر"],
  "عاجل":        ["مهم", "لفترة محدودة", "حصري الآن"],
  "حصري":        ["مميز", "خاص", "استثنائي"],
  "الآن":        ["فوراً", "في هذه اللحظة", "اليوم"],
  "بسرعة":       ["قريباً", "خلال وقت قصير", "في أسرع وقت"],
  "ضمان":        ["التزام", "وعد", "تأكيد"],
  "اتصل":        ["تواصل", "راسل", "تفضّل بالتواصل"],
  "أرخص":        ["أوفر", "أقل كلفة", "أكثر اقتصاداً"],
  "جودة":        ["معايير عالية", "احترافية", "دقة"],
  "خدمة":        ["دعم", "مساعدة", "رعاية"],
  "متجر":        ["مركز", "نقطة", "منصة"],
  "منتج":        ["حل", "خيار", "أداة", "وسيلة"],
  "click":       ["tap", "select", "open", "discover"],
  "buy":         ["get your", "grab", "acquire", "own your"],
  "sell":        ["offer", "provide", "share"],
  "promo":       ["special offer", "exclusive", "featured"],
  "discount":    ["savings", "deal", "value", "benefit"],
  "free":        ["complimentary", "no charge", "on us"],
  "profit":      ["earn", "gain", "benefit"],
  "subscribe":   ["join us", "stay connected", "follow"],
  "register":    ["sign up", "get started", "connect"],
};

function randomFrom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

// ─── Keyword-focused obfuscation (heavy on keywords, light elsewhere) ─────────

/**
 * Apply heavy obfuscation ONLY to matched keyword, return result
 */
function obfuscateKeyword(keyword: string, strategy: "zwsp" | "homoglyph" | "diacritic" | "split" | "tatweel"): string {
  switch (strategy) {
    case "zwsp":
      // Insert zero-width chars between every letter of the keyword
      return keyword.split("").join(ZW.ZWNJ);
    case "homoglyph":
      // Replace each letter with its Unicode homoglyph
      return keyword.split("").map(c => {
        if (ARABIC_HOMOGLYPHS[c]) return randomFrom(ARABIC_HOMOGLYPHS[c]);
        return c;
      }).join("");
    case "diacritic":
      // Add diacritics after each Arabic letter
      return keyword.split("").map(c => {
        if (/[\u0621-\u063A\u0641-\u064A]/.test(c)) return c + randomFrom(DIACRITICS);
        return c;
      }).join("");
    case "split":
      // Insert word joiner between pairs of letters
      return keyword.split("").map((c, i) => i % 2 === 1 ? ZW.WJ + c : c).join("");
    case "tatweel":
      // Insert tatweel (stretching character) after Arabic letters
      return keyword.split("").map(c => {
        if (/[\u0621-\u063A\u0641-\u064A]/.test(c) && Math.random() < 0.5) {
          return c + "\u0640" + ZW.ZWNJ;
        }
        return c;
      }).join("");
    default:
      return keyword;
  }
}

/**
 * Core function: apply targeted obfuscation to only the blocked keywords in a text.
 * The rest of the text remains clean and natural-looking.
 */
function applyKeywordFocusedObfuscation(
  text: string,
  keywords: string[],
  strategy: "zwsp" | "homoglyph" | "diacritic" | "split" | "tatweel"
): string {
  if (keywords.length === 0) return text;
  let result = text;
  for (const kw of keywords) {
    try {
      result = result.replace(
        new RegExp(kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"),
        (match) => obfuscateKeyword(match, strategy)
      );
    } catch {
      // skip invalid regex
    }
  }
  return result;
}

function applySynonyms(text: string): string {
  let result = text;
  for (const [original, replacements] of Object.entries(SYNONYMS)) {
    try {
      if (result.toLowerCase().includes(original.toLowerCase())) {
        const replacement = randomFrom(replacements);
        result = result.replace(
          new RegExp(original.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"),
          replacement
        );
      }
    } catch {
      // skip
    }
  }
  return result;
}

function insertLightRandomInvisible(text: string, intensity: number = 0.1): string {
  const invisibles = [ZW.ZWSP, ZW.ZWNJ];
  return text.split(" ").map(word => {
    // Only occasionally add a single invisible char at word boundaries
    if (Math.random() < intensity) return word + randomFrom(invisibles);
    return word;
  }).join(" ");
}

function replaceNumerals(text: string): string {
  const arabicIndic = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
  return text.replace(/[0-9]/g, d => arabicIndic[parseInt(d)]);
}

// ─── Public API ──────────────────────────────────────────────────────────────

export interface ObfuscationResult {
  text: string;
  strategy: string;
  status: "UNTESTED";
}

/**
 * Generate N obfuscated variants.
 * IMPORTANT: Each strategy focuses obfuscation on the SENSITIVE KEYWORDS that bots scan for,
 * keeping the rest of the text clean and natural-looking.
 */
export function generateObfuscatedVariants(
  originalText: string,
  blockedKeywords: string[],
  count: number = 5
): ObfuscationResult[] {
  // Combine explicitly blocked keywords with known dangerous marketing words
  const DEFAULT_DANGEROUS = [
    "إعلان", "اشترك", "خصومات", "خصم", "سجل", "ربح", "مجاني", "مجانا",
    "احذر", "عاجل", "حصري", "افضل سعر", "أفضل سعر",
    "click here", "buy now", "free", "earn money", "subscribe",
  ];
  const allKeywords = [...new Set([...blockedKeywords, ...DEFAULT_DANGEROUS])];

  const strategies: Array<{ name: string; fn: (t: string) => string }> = [
    {
      name: "تشويه مرئي: فصل أحرف الكلمات الحساسة بمحارف صفرية",
      fn: (t) => applyKeywordFocusedObfuscation(t, allKeywords, "zwsp"),
    },
    {
      name: "مرادفات ذكية للكلمات الحساسة + نص نظيف",
      fn: (t) => applySynonyms(t),
    },
    {
      name: "استبدال حروف الكلمات الحساسة بنظائرها Unicode",
      fn: (t) => applyKeywordFocusedObfuscation(applySynonyms(t), allKeywords, "homoglyph"),
    },
    {
      name: "حركات التشكيل على الكلمات الحساسة فقط",
      fn: (t) => applyKeywordFocusedObfuscation(t, allKeywords, "diacritic"),
    },
    {
      name: "تطويل العربية في الكلمات الحساسة + مرادفات",
      fn: (t) => applyKeywordFocusedObfuscation(applySynonyms(t), allKeywords, "tatweel"),
    },
    {
      name: "فصل بين أحرف الكلمات الحساسة + مرادفات",
      fn: (t) => applyKeywordFocusedObfuscation(applySynonyms(t), allKeywords, "split"),
    },
    {
      name: "أرقام عربية-هندية + مرادفات للكلمات الحساسة",
      fn: (t) => replaceNumerals(applySynonyms(t)),
    },
    {
      name: "هجوم شامل على الكلمات الحساسة: مرادفات + Unicode + ZWSP",
      fn: (t) => {
        let r = applySynonyms(t);
        r = applyKeywordFocusedObfuscation(r, allKeywords, "homoglyph");
        r = applyKeywordFocusedObfuscation(r, allKeywords, "diacritic");
        r = insertLightRandomInvisible(r, 0.05);
        return r;
      },
    },
  ];

  const results: ObfuscationResult[] = [];
  for (let i = 0; i < Math.min(count, strategies.length); i++) {
    try {
      results.push({
        text: strategies[i].fn(originalText),
        strategy: strategies[i].name,
        status: "UNTESTED",
      });
    } catch {
      results.push({
        text: applySynonyms(originalText),
        strategy: strategies[i].name + " (fallback)",
        status: "UNTESTED",
      });
    }
  }
  return results;
}

/**
 * Apply a list of named strategy keys to text in sequence.
 * Used by the manual variant "preview" feature.
 */
export function applyNamedStrategies(
  text: string,
  blockedKeywords: string[],
  strategyNames: string[]
): string {
  const DEFAULT_DANGEROUS = [
    "إعلان", "اشترك", "خصومات", "خصم", "سجل", "ربح", "مجاني", "مجانا",
    "احذر", "عاجل", "حصري", "افضل سعر", "أفضل سعر",
    "click here", "buy now", "free", "earn money", "subscribe",
  ];
  const allKeywords = [...new Set([...blockedKeywords, ...DEFAULT_DANGEROUS])];
  let result = text;
  for (const name of strategyNames) {
    switch (name) {
      case "synonyms": result = applySynonyms(result); break;
      case "numerals": result = replaceNumerals(result); break;
      case "zwsp":
      case "homoglyph":
      case "diacritic":
      case "split":
      case "tatweel":
        result = applyKeywordFocusedObfuscation(result, allKeywords, name as "zwsp" | "homoglyph" | "diacritic" | "split" | "tatweel");
        break;
      case "full":
        result = applySynonyms(result);
        result = applyKeywordFocusedObfuscation(result, allKeywords, "homoglyph");
        result = applyKeywordFocusedObfuscation(result, allKeywords, "diacritic");
        result = insertLightRandomInvisible(result, 0.05);
        break;
    }
  }
  return result;
}

export function detectBlockedKeywords(
  text: string,
  knownKeywords: string[] = []
): string[] {
  const DEFAULT_DANGEROUS = [
    "إعلان", "اشترك", "خصومات", "سجل", "ربح", "مجاني", "مجانا",
    "احذر", "عاجل", "حصري", "افضل سعر", "أفضل سعر", "تواصل واتس",
    "click here", "buy now", "free", "earn money", "subscribe",
    "t.me/", "wa.me/", "whatsapp.com", "http://", "https://",
  ];

  const allKeywords = [...new Set([...DEFAULT_DANGEROUS, ...knownKeywords])];
  return allKeywords.filter(kw =>
    text.toLowerCase().includes(kw.toLowerCase())
  );
}
