import { defineMessages } from "../define";

/**
 * Evidence sentences produced in English by pure library code (src/lib/learning, src/lib/teacher)
 * and often stored with a record. The library keeps the English text byte for byte (tests and
 * stored rows rely on it); display code passes it through localizeEvidence() in
 * src/features/teacher-analytics/evidence-text.ts, which matches the English template and
 * returns the Arabic one.
 *
 * Every English template here must equal the library text exactly, with {placeholders} where the
 * library inserts values. Placeholders n, m, a, b, min, max, improved and lower are whole numbers;
 * kind, before, after, label and area are translated through `tokens`; detail is localized again;
 * anything else (an objective statement) is data and is kept as written.
 * A plural template is chosen by {n}.
 */
export const teacherEvidence = defineMessages({
  en: {
    templates: {
      // src/lib/learning/intervention-plan.ts (REBUILT_PLAN_LIMITATION)
      planRebuilt: "This plan was rebuilt from the saved practice. The evidence behind the original proposal was not stored, so treat it as a hypothesis.",
      // src/lib/learning/compare.ts
      compareSameKind: "Both sides come from a {kind} assessment, so there is no change to measure.",
      compareIncompatible: "A {before} assessment cannot be compared with a {after} assessment; only an initial challenge can be compared with a follow-up.",
      compareRefused: "These two sets of evidence cannot be compared, so no change is reported.",
      compareNoneComparable: "No objective had enough answers on both occasions, so no comparison can be made.",
      compareSummary: {
        one: "{improved} of {n} comparable objective moved up and {lower} moved down. This is a change between two assessments, not proof of what caused it.",
        other: "{improved} of {n} comparable objectives moved up and {lower} moved down. This is a change between two assessments, not proof of what caused it.",
      },
      compareOnlyBefore: {
        one: "Only {n} answer(s) on the first occasion; {min} are needed.",
        other: "Only {n} answer(s) on the first occasion; {min} are needed.",
      },
      compareOnlyAfter: {
        one: "Only {n} answer(s) on the follow-up; {min} are needed.",
        other: "Only {n} answer(s) on the follow-up; {min} are needed.",
      },
      compareNoAccuracy: "One side has no accuracy to compare.",

      // src/lib/learning/comparability.ts
      comparabilityLimitation:
        "Matching question counts, types and difficulty labels does not prove the two assessments measure the same thing equally well. Treat any movement as a signal to investigate, not as a measurement of learning.",
      comparabilityNoQuestions: "One of the two assessments has no questions.",
      comparabilityHeadlineNoQuestions: "Not directly comparable: one assessment has no questions.",
      comparabilityCount: "The first assessment has {a} questions and the follow-up has {b}.",
      comparabilityShare: {
        one: "The share of {kind} questions differs by {n} percentage points.",
        other: "The share of {kind} questions differs by {n} percentage points.",
      },
      comparabilityObjectivesExtra:
        "{n} objective(s) covered by the first assessment are not covered by the follow-up, and {m} new objective(s) appear only in the follow-up.",
      comparabilityObjectives: "{n} objective(s) covered by the first assessment are not covered by the follow-up.",
      comparabilityUnattributed: "{n} question(s) are not linked to a learning objective, so they cannot be matched between the two occasions.",
      comparabilityNoDifficulty: "Difficulty was not recorded for both assessments, so difficulty could not be matched at all.",
      comparabilityIdentical: "{n} question(s) are identical in both assessments, so those items are practice rather than a fresh check.",
      comparabilityHeadlineMatch: "The two assessments match on count, question types, objective coverage, difficulty and distinctness.",
      comparabilityHeadlineMismatch: {
        one: "Not directly comparable: {n} difference found. Score movement is not reliable evidence of learning here.",
        other: "Not directly comparable: {n} differences found. Score movement is not reliable evidence of learning here.",
      },

      // src/lib/server/interventions/evaluate.ts
      areaDetail: "{area}: {detail}",
      evaluationFewAnswers: "Fewer than 3 answers on at least one occasion; movement is not treated as reliable.",

      // src/lib/server/ai-actions/interventions-core.ts (stored with the intervention plan)
      interventionDiffers: "The follow-up differs from the first check. {detail}",
      interventionRationale:
        "Target objective: {statement}. This intervention was proposed from available class evidence; it is teacher-reviewed before students can see it.",

      // src/lib/learning/difficulty-director.ts
      difficultyClassLevel: "Class-level evidence from one assessment; this does not describe any individual student's ability.",
      difficultyNoAuto: "No difficulty change is applied automatically; teacher confirmation is required before generation.",
      difficultyKeep: "Evidence supports keeping the current difficulty; no change is proposed.",
      difficultyMinimum: "Evidence is at the minimum student threshold; review the analysis before applying.",
      difficultyInvalid: "The difficulty recommendation is invalid.",
      difficultyUnknownDirection: "The difficulty recommendation direction is not recognized.",
      difficultyReasonRequired: "A teacher-facing reason is required for a difficulty recommendation.",
      difficultyQuestionRange: "Question count must be an integer from {min} to {max}.",
      difficultyAggregateRequired: "Aggregate evidence is required before difficulty can be adapted.",
      difficultyMinStudents: "At least {n} students with answers are required before changing difficulty.",
      difficultyObjectiveRequired: "At least one assessed objective with aggregate evidence is required.",
      difficultyRowObjective: "Every evidence row must reference an assessed objective.",
      difficultyAttemptsInteger: "Objective attempts must be a non-negative integer.",
      difficultyStudentsInteger: "Objective student counts must be a non-negative integer.",
      difficultyAnswersPerObjective: "Each objective needs at least {n} answers before difficulty can be adapted.",
      difficultyStudentsPerObjective: "Each objective needs answers from at least {n} students.",
      difficultyStudentsOverAnswers: "Objective student counts cannot exceed the number of answers.",
      difficultyStudentsOverClass: "Objective student counts cannot exceed the class total.",
      difficultyMixMismatch: "The computed difficulty mix did not match the requested question count.",

      // src/lib/learning/improvement.ts
      improvementLimitation:
        "This recommendation is based on a small number of answers. It is guidance to try another activity, not a label or a claim about ability.",
      improvementComparisonLimitation:
        "A change between two assessments is a signal to investigate, not proof of what caused it. Matching question counts, types and difficulty labels also does not prove statistical equivalence.",
      improvementNoEvidence: "No comparison evidence was provided.",
      improvementCausal: "The comparison cannot make a causal claim.",
      improvementNoRow: "No comparison row exists for this objective.",
      improvementThreshold: "The comparison did not meet the evidence threshold.",
      improvementNoVerdict: "The comparison returned no interpretable verdict.",
      improvementRationale: "Short practice on “{statement}” could help. This is based on recent answers, not a label or a claim about ability.",

      // src/lib/learning/analysis.ts
      analysisNoSubmissions: "No student has submitted this challenge yet, so there is nothing to analyse.",
      analysisFewStudents: {
        one: "Only {n} student has answered. Conclusions about the class need at least {min}.",
        other: "Only {n} student has answered. Conclusions about the class need at least {min}.",
      },
      analysisThinObjectives: "{a} of {n} objectives have fewer than {min} answers, so they can only be reported as needing more evidence.",
      analysisUntouched: {
        one: "{n} objective has no questions answered at all.",
        other: "{n} objectives have no questions answered at all.",
      },

      // src/lib/learning/assessment-protection.ts
      protectionCannotVerifyWork: "NABTA could not verify whether this challenge already has student work, so nothing was changed. Try again.",
      protectionAlreadyLive:
        "This challenge is already {label}. Regenerating would overwrite a live assessment; nothing was changed. Keep this challenge and create a new lesson for a fresh assessment.",
      protectionCannotVerifyAttempts: "NABTA could not verify student attempts for this challenge, so nothing was changed. Try again.",
      protectionHasAttempts: {
        one: "This challenge already has {n} student attempt. Regenerating would destroy graded student work and XP-linked evidence, so nothing was changed. Keep this challenge and create a new lesson for a fresh assessment.",
        other: "This challenge already has {n} student attempts. Regenerating would destroy graded student work and XP-linked evidence, so nothing was changed. Keep this challenge and create a new lesson for a fresh assessment.",
      },

      // src/lib/teacher/analytics.ts
      triageDisclaimer: "Preliminary triage rule — not a validated mastery or diagnostic assessment.",
      pairingNoTarget: "This intervention has no target objective, so there is nothing to compare.",
      pairingNoBaseline: "Baseline unavailable — this lesson has no challenge assessment.",
      pairingManyBaselines: "Baseline unavailable — more than one challenge assessment was found for this lesson.",
      pairingPracticeGone: "Baseline unavailable — the linked practice assessment no longer exists.",
      pairingFollowUpGone: "No follow-up — the linked follow-up assessment no longer exists.",
    },
    /** Words the library inserts into the templates above. */
    tokens: {
      challenge: "challenge",
      practice: "practice",
      followUp: "follow-up",
      multipleChoice: "multiple choice",
      trueFalse: "true false",
      easy: "easy",
      medium: "medium",
      hard: "hard",
      approved: "approved",
      published: "published",
      notDraft: "no longer a draft",
      areaCount: "count",
      areaKinds: "kinds",
      areaObjectives: "objectives",
      areaDifficulty: "difficulty",
      areaDistinctness: "distinctness",
    },
  },
  ar: {
    templates: {
      planRebuilt: "أُعيد بناء هذه الخطة من التدريب المحفوظ. لم تُحفظ الأدلة التي بُني عليها الاقتراح الأصلي، فتعامل معها على أنها فرضية.",
      compareSameKind: "الجانبان كلاهما من تقييم {kind}، فلا يوجد تغيّر يمكن قياسه.",
      compareIncompatible: "لا يمكن مقارنة تقييم {before} بتقييم {after}؛ لا يُقارَن إلا التحدي الأول بتحقق المتابعة.",
      compareRefused: "لا يمكن مقارنة هاتين المجموعتين من الأدلة، لذلك لا يُعرض أي تغيّر.",
      compareNoneComparable: "لم يحصل أي هدف على إجابات كافية في المرتين، لذلك لا يمكن إجراء مقارنة.",
      compareSummary: {
        zero: "من بين {n} هدف قابل للمقارنة، ارتفع {improved} وانخفض {lower}. هذا تغيّر بين تقييمين، وليس دليلًا على ما سبّبه.",
        one: "من بين هدف واحد قابل للمقارنة، ارتفع {improved} وانخفض {lower}. هذا تغيّر بين تقييمين، وليس دليلًا على ما سبّبه.",
        two: "من بين هدفين قابلين للمقارنة، ارتفع {improved} وانخفض {lower}. هذا تغيّر بين تقييمين، وليس دليلًا على ما سبّبه.",
        few: "من بين {n} أهداف قابلة للمقارنة، ارتفع {improved} وانخفض {lower}. هذا تغيّر بين تقييمين، وليس دليلًا على ما سبّبه.",
        many: "من بين {n} هدفًا قابلًا للمقارنة، ارتفع {improved} وانخفض {lower}. هذا تغيّر بين تقييمين، وليس دليلًا على ما سبّبه.",
        other: "من بين {n} هدف قابل للمقارنة، ارتفع {improved} وانخفض {lower}. هذا تغيّر بين تقييمين، وليس دليلًا على ما سبّبه.",
      },
      compareOnlyBefore: {
        zero: "لا توجد أي إجابة في المرة الأولى؛ يلزم {min} إجابات.",
        one: "إجابة واحدة فقط في المرة الأولى؛ يلزم {min} إجابات.",
        two: "إجابتان فقط في المرة الأولى؛ يلزم {min} إجابات.",
        few: "{n} إجابات فقط في المرة الأولى؛ يلزم {min} إجابات.",
        many: "{n} إجابةً فقط في المرة الأولى؛ يلزم {min} إجابات.",
        other: "{n} إجابة فقط في المرة الأولى؛ يلزم {min} إجابات.",
      },
      compareOnlyAfter: {
        zero: "لا توجد أي إجابة في تحقق المتابعة؛ يلزم {min} إجابات.",
        one: "إجابة واحدة فقط في تحقق المتابعة؛ يلزم {min} إجابات.",
        two: "إجابتان فقط في تحقق المتابعة؛ يلزم {min} إجابات.",
        few: "{n} إجابات فقط في تحقق المتابعة؛ يلزم {min} إجابات.",
        many: "{n} إجابةً فقط في تحقق المتابعة؛ يلزم {min} إجابات.",
        other: "{n} إجابة فقط في تحقق المتابعة؛ يلزم {min} إجابات.",
      },
      compareNoAccuracy: "لا توجد لأحد الجانبين نسبة دقة تصلح للمقارنة.",

      comparabilityLimitation:
        "تطابق عدد الأسئلة وأنواعها وتصنيفات صعوبتها لا يُثبت أن التقييمين يقيسان الشيء نفسه بالجودة نفسها. تعامل مع أي تغيّر على أنه إشارة تستحق التحقق، لا قياسًا للتعلّم.",
      comparabilityNoQuestions: "أحد التقييمين لا يحتوي على أسئلة.",
      comparabilityHeadlineNoQuestions: "غير قابلين للمقارنة المباشرة: أحد التقييمين بلا أسئلة.",
      comparabilityCount: "عدد أسئلة التقييم الأول {a}، وعدد أسئلة تحقق المتابعة {b}.",
      comparabilityShare: {
        zero: "تختلف نسبة أسئلة {kind} بين التقييمين بمقدار {n} نقطة مئوية.",
        one: "تختلف نسبة أسئلة {kind} بين التقييمين بمقدار نقطة مئوية واحدة.",
        two: "تختلف نسبة أسئلة {kind} بين التقييمين بمقدار نقطتين مئويتين.",
        few: "تختلف نسبة أسئلة {kind} بين التقييمين بمقدار {n} نقاط مئوية.",
        many: "تختلف نسبة أسئلة {kind} بين التقييمين بمقدار {n} نقطةً مئوية.",
        other: "تختلف نسبة أسئلة {kind} بين التقييمين بمقدار {n} نقطة مئوية.",
      },
      comparabilityObjectivesExtra:
        "أهداف غطّاها التقييم الأول ولا يغطيها تحقق المتابعة: {n}، وأهداف جديدة لا تظهر إلا في تحقق المتابعة: {m}.",
      comparabilityObjectives: "أهداف غطّاها التقييم الأول ولا يغطيها تحقق المتابعة: {n}.",
      comparabilityUnattributed: "أسئلة غير مرتبطة بهدف تعلّم: {n}، لذا لا يمكن مطابقتها بين المرتين.",
      comparabilityNoDifficulty: "لم تُسجَّل الصعوبة في التقييمين كليهما، لذلك تعذّرت مطابقة الصعوبة كليًا.",
      comparabilityIdentical: "أسئلة متطابقة في التقييمين: {n}، لذا تُعدّ هذه الأسئلة تدريبًا لا تحققًا جديدًا.",
      comparabilityHeadlineMatch: "يتطابق التقييمان في عدد الأسئلة وأنواعها وتغطية الأهداف والصعوبة واختلاف الأسئلة.",
      comparabilityHeadlineMismatch: {
        zero: "غير قابلين للمقارنة المباشرة: لم يوجد أي اختلاف. تغيّر الدرجات هنا ليس دليلًا موثوقًا على التعلّم.",
        one: "غير قابلين للمقارنة المباشرة: وُجد اختلاف واحد. تغيّر الدرجات هنا ليس دليلًا موثوقًا على التعلّم.",
        two: "غير قابلين للمقارنة المباشرة: وُجد اختلافان. تغيّر الدرجات هنا ليس دليلًا موثوقًا على التعلّم.",
        few: "غير قابلين للمقارنة المباشرة: وُجدت {n} اختلافات. تغيّر الدرجات هنا ليس دليلًا موثوقًا على التعلّم.",
        many: "غير قابلين للمقارنة المباشرة: وُجد {n} اختلافًا. تغيّر الدرجات هنا ليس دليلًا موثوقًا على التعلّم.",
        other: "غير قابلين للمقارنة المباشرة: وُجد {n} اختلاف. تغيّر الدرجات هنا ليس دليلًا موثوقًا على التعلّم.",
      },

      areaDetail: "{area}: {detail}",
      evaluationFewAnswers: "أقل من 3 إجابات في مرة واحدة على الأقل؛ لذلك لا يُعدّ التغيّر موثوقًا.",

      interventionDiffers: "تحقق المتابعة يختلف عن التحقق الأول. {detail}",
      interventionRationale:
        "الهدف المستهدف: {statement}. اقتُرح هذا التدخّل العلاجي بناءً على أدلة الفصل المتاحة، ويراجعه المعلم قبل أن يراه الطلاب.",

      difficultyClassLevel: "أدلة على مستوى الفصل من تقييم واحد؛ وهي لا تصف قدرة أي طالب بعينه.",
      difficultyNoAuto: "لا يُطبَّق أي تغيير في الصعوبة تلقائيًا؛ يلزم تأكيد المعلم قبل الإنشاء.",
      difficultyKeep: "تدعم الأدلة الإبقاء على الصعوبة الحالية؛ ولا يُقترح أي تغيير.",
      difficultyMinimum: "الأدلة عند الحد الأدنى لعدد الطلاب؛ راجع التحليل قبل التطبيق.",
      difficultyInvalid: "توصية الصعوبة غير صالحة.",
      difficultyUnknownDirection: "اتجاه توصية الصعوبة غير معروف.",
      difficultyReasonRequired: "تحتاج توصية الصعوبة إلى سبب موجّه للمعلم.",
      difficultyQuestionRange: "يجب أن يكون عدد الأسئلة عددًا صحيحًا من {min} إلى {max}.",
      difficultyAggregateRequired: "تلزم أدلة مجمّعة قبل تكييف الصعوبة.",
      difficultyMinStudents: "يلزم {n} من الطلاب على الأقل لديهم إجابات قبل تغيير الصعوبة.",
      difficultyObjectiveRequired: "يلزم هدف واحد مُقيَّم على الأقل تتوفر له أدلة مجمّعة.",
      difficultyRowObjective: "يجب أن يشير كل صف من الأدلة إلى هدف مُقيَّم.",
      difficultyAttemptsInteger: "يجب أن يكون عدد محاولات الهدف عددًا صحيحًا غير سالب.",
      difficultyStudentsInteger: "يجب أن يكون عدد طلاب الهدف عددًا صحيحًا غير سالب.",
      difficultyAnswersPerObjective: "يحتاج كل هدف إلى {n} من الإجابات على الأقل قبل تكييف الصعوبة.",
      difficultyStudentsPerObjective: "يحتاج كل هدف إلى إجابات من {n} من الطلاب على الأقل.",
      difficultyStudentsOverAnswers: "لا يمكن أن يتجاوز عدد طلاب الهدف عدد الإجابات.",
      difficultyStudentsOverClass: "لا يمكن أن يتجاوز عدد طلاب الهدف عدد طلاب الفصل.",
      difficultyMixMismatch: "توزيع الصعوبة المحسوب لا يطابق عدد الأسئلة المطلوب.",

      improvementLimitation:
        "تستند هذه التوصية إلى عدد قليل من الإجابات. إنها إرشاد لتجربة نشاط آخر، وليست تصنيفًا ولا حكمًا على القدرة.",
      improvementComparisonLimitation:
        "التغيّر بين تقييمين إشارة تستحق التحقق، وليس دليلًا على ما سبّبه. كما أن تطابق عدد الأسئلة وأنواعها وتصنيفات صعوبتها لا يُثبت التكافؤ الإحصائي.",
      improvementNoEvidence: "لم تُقدَّم أدلة للمقارنة.",
      improvementCausal: "لا يمكن أن تتضمن المقارنة ادعاءً سببيًا.",
      improvementNoRow: "لا توجد بيانات مقارنة لهذا الهدف.",
      improvementThreshold: "لم تبلغ المقارنة الحد الأدنى من الأدلة.",
      improvementNoVerdict: "لم تُسفر المقارنة عن نتيجة يمكن تفسيرها.",
      improvementRationale: "قد يفيد تدريب قصير على «{statement}». يستند هذا إلى الإجابات الأخيرة، وليس تصنيفًا ولا حكمًا على القدرة.",

      analysisNoSubmissions: "لم يسلّم أي طالب هذا التحدي بعد، لذلك لا يوجد ما يُحلَّل.",
      analysisFewStudents: {
        zero: "لم يُجب أي طالب بعد. الاستنتاجات عن الفصل تحتاج إلى {min} من الطلاب على الأقل.",
        one: "أجاب طالب واحد فقط. الاستنتاجات عن الفصل تحتاج إلى {min} من الطلاب على الأقل.",
        two: "أجاب طالبان فقط. الاستنتاجات عن الفصل تحتاج إلى {min} من الطلاب على الأقل.",
        few: "أجاب {n} طلاب فقط. الاستنتاجات عن الفصل تحتاج إلى {min} من الطلاب على الأقل.",
        many: "أجاب {n} طالبًا فقط. الاستنتاجات عن الفصل تحتاج إلى {min} من الطلاب على الأقل.",
        other: "أجاب {n} طالب فقط. الاستنتاجات عن الفصل تحتاج إلى {min} من الطلاب على الأقل.",
      },
      analysisThinObjectives: "الأهداف التي لديها أقل من {min} إجابات: {a} من أصل {n}، لذا لا يمكن وصفها إلا بأنها تحتاج إلى أدلة أكثر.",
      analysisUntouched: {
        zero: "لا يوجد هدف بلا إجابات.",
        one: "هدف واحد لم يُجب عن أي من أسئلته.",
        two: "هدفان لم يُجب عن أي من أسئلتهما.",
        few: "{n} أهداف لم يُجب عن أي من أسئلتها.",
        many: "{n} هدفًا لم يُجب عن أي من أسئلتها.",
        other: "{n} هدف لم يُجب عن أي من أسئلتها.",
      },

      protectionCannotVerifyWork: "تعذّر على NABTA التحقق مما إذا كان لهذا التحدي عمل طلابي، لذلك لم يُغيَّر شيء. حاول مرة أخرى.",
      protectionAlreadyLive:
        "هذا التحدي {label} بالفعل. إعادة الإنشاء ستستبدل تقييمًا قيد الاستخدام، لذلك لم يُغيَّر شيء. أبقِ هذا التحدي وأنشئ درسًا جديدًا لتقييم جديد.",
      protectionCannotVerifyAttempts: "تعذّر على NABTA التحقق من محاولات الطلاب في هذا التحدي، لذلك لم يُغيَّر شيء. حاول مرة أخرى.",
      protectionHasAttempts: {
        zero: "لا توجد محاولات طلاب في هذا التحدي. إعادة الإنشاء ستمحو عمل الطلاب المصحَّح والأدلة المرتبطة بنقاط XP، لذلك لم يُغيَّر شيء. أبقِ هذا التحدي وأنشئ درسًا جديدًا لتقييم جديد.",
        one: "لهذا التحدي محاولة طالب واحدة بالفعل. إعادة الإنشاء ستمحو عمل الطلاب المصحَّح والأدلة المرتبطة بنقاط XP، لذلك لم يُغيَّر شيء. أبقِ هذا التحدي وأنشئ درسًا جديدًا لتقييم جديد.",
        two: "لهذا التحدي محاولتان من الطلاب بالفعل. إعادة الإنشاء ستمحو عمل الطلاب المصحَّح والأدلة المرتبطة بنقاط XP، لذلك لم يُغيَّر شيء. أبقِ هذا التحدي وأنشئ درسًا جديدًا لتقييم جديد.",
        few: "لهذا التحدي {n} محاولات من الطلاب بالفعل. إعادة الإنشاء ستمحو عمل الطلاب المصحَّح والأدلة المرتبطة بنقاط XP، لذلك لم يُغيَّر شيء. أبقِ هذا التحدي وأنشئ درسًا جديدًا لتقييم جديد.",
        many: "لهذا التحدي {n} محاولةً من الطلاب بالفعل. إعادة الإنشاء ستمحو عمل الطلاب المصحَّح والأدلة المرتبطة بنقاط XP، لذلك لم يُغيَّر شيء. أبقِ هذا التحدي وأنشئ درسًا جديدًا لتقييم جديد.",
        other: "لهذا التحدي {n} محاولة من الطلاب بالفعل. إعادة الإنشاء ستمحو عمل الطلاب المصحَّح والأدلة المرتبطة بنقاط XP، لذلك لم يُغيَّر شيء. أبقِ هذا التحدي وأنشئ درسًا جديدًا لتقييم جديد.",
      },

      triageDisclaimer: "قاعدة فرز أولية، وليست تقييمًا مُثبَت الصحة للإتقان أو للتشخيص.",
      pairingNoTarget: "لا يوجد هدف محدد لهذا التدخّل العلاجي، لذلك لا يوجد ما يُقارَن.",
      pairingNoBaseline: "خط الأساس غير متاح: لا يوجد تحدٍّ لهذا الدرس.",
      pairingManyBaselines: "خط الأساس غير متاح: وُجد أكثر من تحدٍّ لهذا الدرس.",
      pairingPracticeGone: "خط الأساس غير متاح: تقييم التدريب المرتبط لم يعد موجودًا.",
      pairingFollowUpGone: "لا يوجد تحقق متابعة: تقييم المتابعة المرتبط لم يعد موجودًا.",
    },
    tokens: {
      challenge: "التحدي",
      practice: "التدريب",
      followUp: "المتابعة",
      multipleChoice: "الاختيار من متعدد",
      trueFalse: "الصواب والخطأ",
      easy: "المستوى السهل",
      medium: "المستوى المتوسط",
      hard: "المستوى الصعب",
      approved: "معتمد",
      published: "منشور",
      notDraft: "لم يعد مسودة",
      areaCount: "عدد الأسئلة",
      areaKinds: "أنواع الأسئلة",
      areaObjectives: "الأهداف",
      areaDifficulty: "الصعوبة",
      areaDistinctness: "اختلاف الأسئلة",
    },
  },
});
