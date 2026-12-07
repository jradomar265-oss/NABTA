# NABTA Axis: نص فيديو العرض (دقيقتان)

**التاريخ:** 6 ديسمبر 2026. آخر موعد للتسليم: 4 يناير 2027.
**يحلّ محل:** `pitch/DEMO_KIT.md`. ذاك النص بُني على وكيل تحضير الدروس القديم، وفيه أرقام لا تطابق المقابلات، فلا يُعتمد عليه.
**المصدر:** البند 13 في `docs/audit/COMPETITION_AUDIT_AR.md`، وقسم «جدوى العرض في 120 ثانية» فيه.

القصة كلها رحلة واحدة: **تبدأ من المعلم، ويتابع المساعد الطلاب، ثم تعود النتيجة إلى المعلم.** وهي القصة نفسها في الصفحة الرئيسية.

---

## 0. شرط لا يُسجَّل الفيديو بدونه

المقطع الأوسط (المسودة، ثم الاعتماد، ثم المقارنة) يعرض تشغيلًا حقيقيًا لـAxis. وهذا التشغيل **لم يحدث بعد**:

- البند 1 (تشغيل الحلقة كاملة حيًّا على مشروع الاختبار) ينتظر موافقتك وحدّ إنفاقه.
- البند 2 (رابط المحكّمين) ينتظر الدومين وSupabase Pro وVercel Pro، كما قلت.

حتى يتم التشغيل الحقيقي: لا تُصوَّر شاشات `RulesModel` على أنها الذكاء الاصطناعي، ولا تُعرض نتيجة «قبل/بعد» بأرقام.

---

## 1. التحضير قبل التسجيل

1. **البيانات:** فصل واحد بطلاب مخترعين، ودرس إنجليزي في الكسور. يظهر على الشاشة وسم «Sample data» طوال الفيديو.
2. **اللغة:** الواجهة بالإنجليزية. مقارنة «قبل/بعد» لا تعمل بالعربية حاليًا، فلا يُعرض Axis بالعربية في هذا الفيديو.
3. **المزوّد:** `AI_PROVIDER=openai` على مشروع الاختبار، مع حدّ الإنفاق المعتمد لـAxis في قاعدة البيانات.
4. **التشغيل الأول:** شغّل الحلقة مرة كاملة قبل التصوير. إن رفض الوكيل المسودة لأن الدليل رقيق، فهذا سلوك صحيح يُعرض، لا يُخفى.
5. **الشاشة:** 1920×1080، تكبير 100%، الإشعارات مغلقة، ولا اسم حقيقي لطالب أو مدرسة.
6. **المونتاج:** إن اختُصر زمن التشغيل، يُكتب على الشاشة «Sped up».

---

## 2. النص: 2:00 (السرد بالإنجليزية)

| الوقت | على الشاشة | السرد (English narration) |
|---|---|---|
| 0:00–0:20 | صفحة الفصل، ثم خريطة الإتقان، والوسم «Sample data» ظاهر | "A teacher just taught fractions. The class results are in. Four teachers we interviewed said building one practice set takes them twenty to ninety minutes. So weak spots often wait. All four said they would try an AI tool that closes these gaps." |
| 0:20–0:45 | المعلم يضغط «Run NABTA Axis»، ثم خطوات التشغيل تظهر تباعًا | "The teacher starts NABTA Axis. It reads the class results, finds the objective most students missed, and checks the evidence. If too few students answered, it stops and says so. It does not guess." |
| 0:45–1:15 | المسودة: أسئلة التدريب، واختبار المتابعة، والسبب بالأرقام، ثم زرّا «Approve and assign» و«Set aside» | "It drafts practice for that one objective, with a short check to follow. The numbers behind the choice come from the results, not from the model. Nothing reaches a student until the teacher approves. The database enforces that." |
| 1:15–1:35 | المعلم يعتمد. ثم بعد حلّ الطلاب: صفحة المقارنة | "The teacher approves. Students practise. Then Axis compares the follow-up check with the first results, and hands that back to the teacher. It reports what changed. It does not claim why." |
| 1:35–1:52 | جدول الأدلة | "How we tested it: on invented classes, it handled twenty-one of twenty-two set cases, and eight of eight science cases. It passed all eighteen of our rule-breaking checks. No real students yet." |
| 1:52–2:00 | شعار NABTA وجملة الختام | "The assistant follows every student. The teacher decides. That is NABTA." |

**ملاحظات على النص:**
- الجملة في 1:15–1:35 تُقال **فقط** إن نجح التشغيل الثاني فعلًا على بيانات الاختبار. وإلا تُستبدل بها: "Next, it compares the follow-up check with the first results. That run is our next test." ولا يظهر رقم.
- أرقام 0:00–0:20 من جدول المقابلات (4 معلمين، 5–6 ديسمبر 2026): إعداد تدريب واحد يأخذ 20 إلى 90 دقيقة والوسيط 40، والأربعة أجابوا «نعم» عن تجربة أداة ذكية لسد الفجوات. هذا قبول للتجربة، لا التزام بالدفع، فلا يُقال «سيشترونه».
- أرقام 1:35–1:52 من ملفات الأدلة في المستودع: `RESULTS.md` (21 من 22، و8 من 8، وكلها حيّة **بلا قاعدة بيانات**) و`check_guards.ts` (18 من 18). إن تغيّرت قبل التسجيل، يُحدَّث النص.

---

## 3. ما لا يُقال في الفيديو

مأخوذ من «ما يجب ألا يُدّعى» في وثيقة التدقيق:

1. أن NABTA حسّن تعلّم الطلاب أو رفع الدرجات.
2. الرقمان 33% و79% (مثبّتان في سكربت التقييم، وليسا نتيجة).
3. «دقة 95%» أو أي نسبة عامة.
4. أنه جُرِّب مع طلاب أو مدارس حقيقية.
5. أنه يوفّر للمعلم عددًا معينًا من الساعات. المسموح: ما قاله المعلمون الأربعة عن زمن الإعداد.
6. أن المعلمين مستعدون للدفع، أو أي رقم سعر من المقابلات: الأرقام تراوحت بين 4 و10000 دولار بلا مدة محددة.
7. أن الوكيل يعمل وحده. هو يقترح، والمعلم يقرر.
8. أن المقارنة تعمل بالعربية.
9. «آمن 100%» أو «متوافق» مع FERPA أو GDPR أو COPPA.
10. أن الرابط منشور للمحكّمين قبل نشره فعلًا.

---

## 4. ما تبقّى قبل التسجيل

- [ ] موافقتك على البند 1 وحدّ إنفاقه، ثم التشغيل الحي الكامل.
- [ ] تطبيق الترحيلات المحلية 065 إلى 069 على مشروع الاختبار، بموافقتك.
- [ ] رابط المحكّمين (البند 2) بعد الدومين والاشتراكات.
- [ ] مراجعة النص الإنجليزي بصوتك قبل التسجيل.
