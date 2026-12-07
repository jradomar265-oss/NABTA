# NABTA localization (English and Arabic)

Decisions (2026-12-06): the whole app in both languages; the first visit follows the browser's
`Accept-Language`; the choice is kept in the `nabta_locale` cookie only (no database column).

Content language (revised the same day): lesson material is never translated. Everything the AI
writes from a lesson (objectives, questions, practice, interventions, teacher reports, the
follow-up agent's text) is in the lesson's own language, detected from the lesson text with
`contentLanguage()` in `src/lib/ai/language.ts`. The study buddy answers in the language of the
student's question. Only the interface (labels, notices, error messages) follows the switcher.

## Architecture

| Piece | File | Use |
|---|---|---|
| Locales, cookie, direction, Intl locale | `src/i18n/config.ts` | `Locale = "en" \| "ar"` |
| Catalogue type and `defineMessages` | `src/i18n/define.ts` | both languages side by side, checked by TypeScript |
| Formatting | `src/i18n/format.tsx` | `fill`, `plural`, `rich`, numbers, percent, currency, dates, lists |
| Server access | `src/i18n/server.ts` | `getLocale()`, `getI18n(catalogue)` in Server Components and Server Actions |
| Client access | `src/i18n/client.tsx` | `useI18n(catalogue)`, `useLocale()` in Client Components |
| Switching | `src/app/actions/locale.ts`, `src/components/language-switcher.tsx` | sets the cookie, re-renders in place |
| Catalogues | `src/i18n/messages/<area>.ts` | one module per area |

The root layout sets `<html lang dir>` from `getLocale()` and provides the locale to Client Components.

## Writing a catalogue

```ts
// src/i18n/messages/student-home.ts
import { defineMessages } from "../define";

export const studentHome = defineMessages({
  en: {
    title: "My world",
    greeting: "Welcome back, {name}",
    lessons: { one: "{n} lesson", other: "{n} lessons" },
    readGuide: "Read the <link>teacher guide</link> first.",
  },
  ar: {
    title: "عالمي",
    greeting: "أهلًا بعودتك يا {name}",
    lessons: { zero: "لا دروس", one: "درس واحد", two: "درسان", few: "{n} دروس", many: "{n} درسًا", other: "{n} درس" },
    readGuide: "اقرأ <link>دليل المعلم</link> أولًا.",
  },
});
```

- The Arabic object must have exactly the English keys. A missing key or a plural without all six
  Arabic forms is a TypeScript error.
- Placeholders are `{name}`. Never build a sentence by joining pieces: word order differs.
- A plural is any message whose wording depends on a number. English has `one`/`other`; Arabic
  has `zero`, `one`, `two`, `few` (3-10), `many` (11-99), `other` (100+, and fractions).
  Arabic counted nouns: 1 "درس واحد", 2 "درسان", 3-10 plural ("3 دروس"), 11-99 singular accusative
  ("11 درسًا"), 100+ singular genitive ("100 درس").
- Markup inside a sentence uses tags: `<link>…</link>`, rendered with `fmt.rich(m.readGuide, { link: (c) => <Link href="/help">{c}</Link> })`.

## Using it

Server Component or Server Action:
```ts
const { m, fmt, locale } = await getI18n(studentHome);
<h1>{m.title}</h1>
<p>{fmt.fill(m.greeting, { name })}</p>
<p>{fmt.plural(m.lessons, count)}</p>
<p>{fmt.date(row.created_at)}</p>
```

Client Component (`"use client"`):
```ts
const { m, fmt } = useI18n(studentHome);
```

Data and helpers in `src/lib` that return text should return keys or numbers, and let the
component pick the words. If a helper must return words, give it a `locale` parameter.

## Rules

- Every user-facing string goes through a catalogue: labels, headings, buttons, placeholders,
  `aria-label`, `title`, `alt`, empty states, loading text, errors and success notices
  (including those built in Server Actions and passed in the URL), and confirmation text.
- Do not translate: identifiers, database values, enum keys, API fields, brand names
  ("NABTA", "NABTA Axis", "Paddle", "Google"), student and teacher names, emails, join codes.
  Wrap emails, codes and URLs that appear inside Arabic text in `<span className="ltr-value">`
  (or `dir="ltr"` on an input) so they read left to right.
- Numbers, percentages, currency and dates use `fmt.*`. Arabic keeps Latin digits (decision:
  scores, codes and mixed English terms stay readable and copyable).
- Layout uses logical utilities: `ms-/me-`, `ps-/pe-`, `start-/end-`, `text-start/text-end`,
  `border-s/border-e`, `rounded-s/rounded-e`, `inset-inline`. Never `ml-/mr-/pl-/pr-/left-/right-/
  text-left/text-right/border-l/border-r/rounded-l/rounded-r` for layout that should mirror.
  Physical sides are fine only for things that must not mirror (a chart axis drawn in an SVG,
  the plant illustration, a progress bar that grows from the reading start uses `start`).
- Directional icons (`arrow-right`, `arrow-left`, `chevron`) mirror automatically through
  `data-dir`. Do not add per-icon flips.
- Never use `uppercase` or `tracking-*` to carry meaning; Arabic resets both.
- Arabic copy: natural Modern Standard Arabic for schools; address the student and teacher
  directly and warmly, without childishness; Arabic punctuation (، ؛ ؟ « »); no literal
  calques ("قام بـ", "تم + مصدر", "بشكل + صفة", "يلعب دورًا"). Keep the meaning and the
  honesty rules of the English text exactly (no added claims, no softened warnings).

## Terminology

| English | Arabic |
|---|---|
| lesson | درس |
| class / classroom | فصل |
| objective / learning objective | هدف تعلّم |
| challenge (assessment) | تحدٍّ |
| practice | تدريب |
| follow-up check | تحقق متابعة |
| intervention | تدخّل علاجي |
| individual plan / my plan | الخطة الفردية / خطتي |
| step | خطوة |
| mastered | أتقنه / متقَن |
| flag (for the teacher) | تنبيه |
| study buddy / companion | رفيق المذاكرة |
| XP | XP (نقاط الخبرة في السياقات الشرحية) |
| level | المستوى |
| leaderboard / ranks | لوحة الترتيب / الترتيب |
| competition | منافسة |
| shop | المتجر |
| chapter | وحدة |
| join code | رمز الانضمام |
| analytics | التحليلات |
| school portal | بوابة المدرسة |
| owner / admin | المالك / المدير |
| plan (subscription) | الباقة |
| subscription | الاشتراك |
| invoice | فاتورة |
| invitation | دعوة |
| enrollment | تسجيل |
| archive | أرشفة |
| approve / approved | اعتماد / معتمد |
| draft | مسودة |
| published | منشور |
| NABTA Axis | NABTA Axis |

## Checks

- `node scripts/verify/i18n-scan.mjs`: lists hardcoded English text and physical direction classes per file.
- TypeScript checks catalogue parity.
- `node scripts/ai/check_ai_language.cjs` (after the `scripts/ai` check build): prompt language rule, mocks, content-language detection.
- `node scripts/verify/i18n-shots.mjs` (demo server running): both languages, desktop and phone, `lang`/`dir`, overflow, default language, switching and persistence.

## Notes for code under `src/lib`

`scripts/ai/tsconfig.check.json` compiles only `src/lib`, so files there cannot import `src/i18n`
(and must not, or the check build emits stray `.js` files next to the catalogues). Library code
keeps small `{ en, ar }` tables (`pickLanguage` in `src/lib/ai/language.ts`) or returns English
that the UI localizes with `localizeEvidence` (`src/features/teacher-analytics/evidence-text.ts`).

True/false questions store the options `["True", "False"]`; `displayOption()` in
`src/i18n/answers.ts` shows them as «صح / خطأ» in the Arabic interface.
