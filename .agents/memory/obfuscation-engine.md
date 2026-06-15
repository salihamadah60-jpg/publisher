---
name: Arabic Obfuscation Engine
description: 8 strategies for Arabic text obfuscation to bypass Telegram bot keyword filters
---

Located at `artifacts/api-server/src/lib/obfuscate.ts`. Call `generateObfuscatedVariants(text, blockedKeywords, count)` to get N variants.

**Strategies (in order):**
1. Zero-width chars (ZWSP/ZWNJ/ZWJ/WJ/SHY) injected between Arabic letters in blocked keywords
2. Arabic synonym dictionary replacement (50+ pairs) + keyword splitting
3. Unicode homoglyph substitution — ك→ک (Keheh), ه→ھ (Heh Doachashmee), ي→ی (Farsi Yeh), Arabic presentation forms (ﺍ, ﺏ, etc.) at 50% rate
4. Diacritics/harakat insertion between letters (Fatha, Kasra, Damma, Shadda, Sukun) at 25% rate
5. Arabic tatweel (ـ U+0640) + ZWNJ insertion at 15% rate
6. Unicode direction marks (LRM/RLM) between words + homoglyphs
7. Arabic-Indic numeral substitution (0-9 → ٠-٩) + variation selectors (U+FE00-FE03)
8. Combined attack: synonyms + keyword splitting + homoglyphs + diacritics + ZWSP

**Why:** Bot filters typically match exact byte sequences. Inserting invisible Unicode chars or using visually identical but bytewise different characters breaks regex/exact-match filters while keeping text readable to humans.

**Blocked keyword detection:** `detectBlockedKeywords(text, known)` returns list of dangerous strings found. Includes hardcoded defaults (إعلان, مجاني, t.me/, etc.) plus user-provided bot keywords.
