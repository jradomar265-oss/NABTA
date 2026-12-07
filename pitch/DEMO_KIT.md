# NABTA — Demo & Video Recording Kit

> **قديم، لا يُعتمد عليه (6 ديسمبر 2026).** بُني على وكيل تحضير الدروس، وأرقامه لا تطابق المقابلات. النص الحالي: `pitch/DEMO_SCRIPT_AXIS.md`.

**Date:** 30 Nov 2026 · Portal opens 4 Dec 2026 · Deadline 4 Jan 2027
**الهدف:** تسجيل فيديو الديمو (٢ دقيقة) وفيديو العرض (٦ دقائق) — الشرطان الوحيدان المتبقيان بعد الـ deck.

---

## 0. الوضع الحالي (تحقّقت منه الآن)

| البند | الحالة | الأثر على التسجيل |
|---|---|---|
| AI provider | `AI_PROVIDER=openai` + `gpt-4o-mini` + key موجود + provenance secret موجود | **ممكن نسجّل بـ live AI** — أقوى بكثير من mock |
| قاعدة البيانات (hosted) | ما زالت ناقصة 6 migrations: `competitions`, `lesson_contexts`, `world_locations`, receipts | صفحات المسابقات/السياق هتفشل — لا تصوّرها |
| dev server | يعمل على `:3000` | جاهز |
| local Supabase | يعمل على `:54321` وعنده 0015/0016/0019 | بديل جاهز لو أردت |
| **Live call** | لم يُختبر بعد | شغّل `npm run check:live` **قبل** التسجيل |

---

## 1. قبل التسجيل — ساعة إلى ساعتين فقط

1. **ثبّت قاعدة الديمو** (اختر واحدًا):
   - **الأفضل:** طبّق `0015`–`0020` من `supabase/migrations/` على مشروع Supabase المضيف (SQL editor، بالترتيب). لا تستخدم `apply_all.sql` — قديم عند 0011.
   - **البديل الأسرع:** وجّه `.env.local` إلى الـ local stack (`http://127.0.0.1:54321` + anon key) وأعد تشغيل `:3000`.
2. **اختبر الـ live مرة واحدة:** `npm run check:live` — استدعاء واحد رخيص. إذا نجح: سجّل بالـ live. إذا فشل (رصيد/شبكة): ابقَ على mock **وقل ذلك في الفيديو** — هذا مسموح، لكن بشرط التصريح.
3. **جهّز بيانات نظيفة:** صف واحد + درس واحد + طالب واحد + أهداف معتمدة + تحدي منشور. اختبر المسار كامل مرة واحدة قبل التصوير.
4. **بيئة التسجيل:** كروم بروفايل نظيف، zoom 100%، إشعارات مغلقة، ديسكتوب فاضي، شاشة 1920×1080. الاسم على الشاشة نظيف (بدون بيانات حقيقية).

**قاعدة ذهبية:** الحكم يقدر يضغط أي زر. قبل التسجيل جرّب أنت "تعقدها": اضغط Regenerate، unpublish، بدّل صف — إذا شيء ينكسر أو يعرض أرقامًا غريبة، لا تصوّره.

---

## 2. سكربت فيديو الديمو — ٢:٠٠ (English, ~260 words)

| الوقت | على الشاشة | الكلام (English narration) |
|---|---|---|
| 0:00–0:22 | أنت (webcam) + شاشة teacher studio | "Hi, I'm [name], founder of NABTA. This is Ms. Layla's Grade 8 science class — one hundred and ten students. Preparing one lesson's challenge takes her about forty minutes. Watch what the agent does — and what it deliberately refuses to do." |
| 0:22–0:46 | اضغط Analyse → افتح **Agent run trace** | "Goal: prepare this lesson. The agent plans: read the lesson, read the class context, check which objectives the teacher has approved. Three read-only tool calls — all of them logged in this run trace." |
| 0:46–1:16 | الـdraft → ثم درس ضعيف/قصير يرفض | "It drafts objectives, each tied to a quote from the lesson. Now the same flow on a thin lesson: it refuses, and the trace says why. It will not invent objectives for content that isn't there." |
| 1:16–1:40 | Approve → Publish → prepare action → Confirm (مرتين) | "Nothing reaches a student yet. The teacher approves the objectives, generates the challenge, publishes it. Then the agent prepares an assignment — she confirms it. Press confirm twice: one assignment. The server enforces that, not the prompt." |
| 1:40–1:52 | student quest → submit → result + XP | "The student answers on her quest page. The database grades it, awards XP once, and records evidence per objective. The answer key is never readable by a student." |
| 1:52–2:00 | أنت + لينك على الشاشة | "Live model today, mock is one config away. The demo account stays open until the Championship ends. Thank you." |

**إذا بقيت على mock:** استبدل الجملة الأخيرة بـ: *"This build runs a deterministic mock provider — labelled on every screen — so the demonstration is reproducible. The live path is one configuration change."*

**لازم يظهر على الشاشة (نص صغير):** `Live AI · gpt-4o-mini` أو `Deterministic mock · labelled` + `Synthetic class data` + `Demo account: [link]`.

**ممنوع:** ادعاء "fully autonomous" · إخفاء الـmock · تجاوز الـ2:00 · عرض شاشات فيها أخطاء أو بيانات غير مُعلّمة.

---

## 3. إعداد التسجيل (Choose one)

**Option A — OBS (الأفضل، مجاني):**
- Scene: Display Capture (1920×1080) + Video Capture Device (webcam) مصغّر 320×180 أسفل يمين بإطار.
- Output: 1920×1080, 30 fps, MP4; Mic: عزل ضجيج، اختبر 10 ثوانٍ واسمعها.
- Do NOT record the whole desktop: اقتطع على نافذة المتصفح.

**Option B — Canva / Zoom local recording:** Capture screen + camera معًا، ثم تصدير 1080p. أسرع لكن تحكم أقل.

**Tips:** سجّل كل مقطع (beat) مرتين على الأقل؛ لا تصلح أثناء التسجيل — أعد المقطع. اقرأ السكربت من Teleprompter على شاشة أخرى. لا موسيقى (غير مطلوبة وقد تشوّش الصوت).

---

## 4. المونتاج والرفع (٢–٣ ساعات)

1. اقتطع أي ثانية ميتة (تحميل، كتابة). **لا تسرّع الخطوات الوقتية** — وإن فعلت، اكتب "sped up".
2. أضف Captions (استخدم `pitch/demo-captions.srt` المرفق، عدّل الأسماء).
3. أضف شريط التصريح (mock/live + synthetic data) طوال الفيديو.
4. تصدير: MP4 · 1080p · 16:9 · صوت واضح · أقل من 2:00 بالضبط.
5. ارفع على YouTube **Unlisted** (أو Vimeo/Canva) → افتح الرابط في **نافذة خاصة** للتأكد أن الحكّام يشاهدونه.
6. الصق الرابط في **Slide 4** من الـ deck + في البوابة.

---

## 5. فيديو العرض — ٦:٠٠ (الوجه ظاهر دائمًا)

| الوقت | الشاشة | المحتوى |
|---|---|---|
| 0:00–0:20 | أنت + غلاف الـdeck | Hook: "AI lesson prep a school can approve." |
| 0:20–1:00 | Slides 2–3 | المشكلة + من يدفع (المدرس يستخدم، المدرسة تدفع) |
| 1:00–2:00 | Slides 3–4 | الحل + كيف يعمل الـagent ( قبل الديمو) |
| **2:00–4:00** | **Demo video (٢ دقيقة) يعمل** | نفس فيديو الديمو — لا تعليق فوقه |
| 4:00–5:00 | Slides 5–6 | الأمان + أرقام الاختبارات (٦ حالات) + فشل واحد أصلحته |
| 5:00–5:40 | Slides 7–9 | التحقق، التكلفة، السعر، الـGTM |
| 5:40–6:00 | Slides 10–12 + ختام | Milestones + CTA + "اللينك شغّال لنهاية البطولة" |

**قواعد:** وجهك ظاهر **طوال** الست دقائق (صورة داخل صورة مقبولة) · إنجليزي · 1080p · unlisted · لا تقرأ السلايدات حرفيًا.

---

## 6. ماذا تفعل اليوم / هذا الأسبوع

**اليوم (٢–٣ ساعات):** طبّق الـmigrations على hosted أو بدّل للـlocal → شغّل `npm run check:live` → اختبر المسار يدويًا → قرّر live أو mock.
**غدًا (٣–٤ ساعات):** سجّل الديمو (٣ محاولات) → مونتاج → ارفع unlisted → جرّب الرابط في نافذة خاصة.
**هذا الأسبوع:** فيديو ٦ دقائق (نفس الإعداد، بدون إعادة تصوير الديمو — أدرجه) → حدّث Slide 4 و6.

---

## 7. Checklist قبل الضغط على "Record"

- [ ] قاعدة الديمو حديثة، والصف/الدرس/الطالب موجودين
- [ ] `check:live` نتيجته معروفة ومكتوبة (live أو mock بصراحة)
- [ ] قرار: أي شاشات تُصوّر (ولا تصوّر competitions/lesson-context قبل الـmigrations)
- [ ] إشعارات مغلقة · بروفايل نظيف · zoom 100% · شاشة 1080p
- [ ] Webcam في الزاوية + المايك مختبر + مسوّدة السكربت أمامك
- [ ] شريط التصريح (live/mock + synthetic) جاهز في المونتاج
- [ ] الرابط unlisted ومُختبر من نافذة خاصة
- [ ] الديمو **≤ 2:00** بالضبط، والعرض **≤ 6:00**
