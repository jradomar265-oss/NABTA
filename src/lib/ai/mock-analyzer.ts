import { analysisSchema } from "./schema";
import { isArabic } from "./language";
import { AiAnalysisError, type AnalyzerRun, type LessonAnalysisInput, type LessonAnalyzer } from "./types";

/**
 * Deterministic stand-in for a real model.
 *
 * It exists so the full teacher workflow (analyse -> review -> edit -> approve ->
 * shown to students) can be built and tested with no API spend. Its output is
 * derived from the lesson text with fixed rules, so the same lesson always yields
 * the same objectives, and it is labelled as mock in every surface that shows it.
 *
 * The words it writes follow the teacher's interface language (`input.locale`); the
 * evidence quotes are copied from the lesson as written. The Arabic keywords in each
 * pattern only let it read Arabic lesson text; English text matches exactly as before.
 */

type Rule = {
  match: RegExp;
  concept: string;
  objective: string;
  skills: string[];
  ar: { concept: string; objective: string; skills: string[] };
};

const RULES: Rule[] = [
  {
    match: /fraction|كسر|كسور/i,
    concept: "A fraction describes equal parts of a whole", // i18n-ignore
    objective: "Explain that a fraction describes equal parts of a whole and name the whole being divided.", // i18n-ignore
    skills: ["fraction meaning", "equal parts", "vocabulary"],
    ar: {
      concept: "الكسر يصف أجزاءً متساوية من كلٍّ واحد",
      objective: "يشرح أن الكسر يصف أجزاءً متساوية من كلٍّ واحد، ويسمّي الكلّ المقسوم.",
      skills: ["معنى الكسر", "الأجزاء المتساوية", "المفردات"],
    },
  },
  {
    match: /numerator|denominator|البسط|المقام/i,
    concept: "Numerator and denominator carry different meanings", // i18n-ignore
    objective: "Identify the numerator and the denominator and state what each one counts.", // i18n-ignore
    skills: ["fraction notation", "vocabulary"],
    ar: {
      concept: "للبسط معنى وللمقام معنى آخر",
      objective: "يحدّد البسط والمقام، ويذكر ما يعدّه كلٌّ منهما.",
      skills: ["رموز الكسور", "المفردات"],
    },
  },
  {
    match: /equivalent|متكافئ|تكافؤ/i,
    concept: "Equivalent fractions name the same amount", // i18n-ignore
    objective: "Recognise and produce equivalent fractions for a given fraction.", // i18n-ignore
    skills: ["equivalent fractions", "reasoning"],
    ar: {
      concept: "الكسور المتكافئة تعبّر عن الكمية نفسها",
      objective: "يتعرّف كسورًا مكافئة لكسر معطى، ويكتب أمثلة عليها.",
      skills: ["الكسور المتكافئة", "الاستدلال"],
    },
  },
  {
    match: /simplif|lowest term|reduce|تبسيط|أبسط صورة/i,
    concept: "Fractions can be simplified by common factors", // i18n-ignore
    objective: "Simplify a fraction by dividing the numerator and denominator by a common factor.", // i18n-ignore
    skills: ["common factors", "procedure"],
    ar: {
      concept: "يُبسَّط الكسر بالقسمة على عامل مشترك",
      objective: "يبسّط كسرًا بقسمة بسطه ومقامه على عامل مشترك.",
      skills: ["العوامل المشتركة", "الإجراء"],
    },
  },
  {
    match: /mixed number|improper|عدد كسري|أعداد كسرية|غير فعلي/i,
    concept: "Mixed numbers and improper fractions are interchangeable", // i18n-ignore
    objective: "Convert between improper fractions and mixed numbers.", // i18n-ignore
    skills: ["mixed numbers", "conversion"],
    ar: {
      concept: "يمكن التحويل بين الأعداد الكسرية والكسور غير الفعلية",
      objective: "يحوّل بين الكسور غير الفعلية والأعداد الكسرية.",
      skills: ["الأعداد الكسرية", "التحويل"],
    },
  },
  {
    match: /decimal|percentage|percent|عشري|نسبة مئوية|النسبة المئوية/i,
    concept: "Fractions relate to decimals and percentages", // i18n-ignore
    objective: "Convert between fractions, decimals and percentages for the same quantity.", // i18n-ignore
    skills: ["conversion", "representations"],
    ar: {
      concept: "ترتبط الكسور بالأعداد العشرية والنسب المئوية",
      objective: "يحوّل بين الكسور والأعداد العشرية والنسب المئوية للكمية نفسها.",
      skills: ["التحويل", "التمثيلات"],
    },
  },
  {
    match: /compare|order|greater than|less than|مقارنة|قارن|ترتيب|رتّب|أكبر من|أصغر من/i,
    concept: "Fractions are ordered by size, not by denominator", // i18n-ignore
    objective: "Compare and order fractions with different denominators and justify the order.", // i18n-ignore
    skills: ["comparing", "reasoning"],
    ar: {
      concept: "تُرتَّب الكسور حسب قيمتها، لا حسب مقاماتها",
      objective: "يقارن كسورًا مختلفة المقامات ويرتّبها، ويبرّر الترتيب.",
      skills: ["المقارنة", "الاستدلال"],
    },
  },
  {
    match: /add|subtract|sum|difference|جمع|طرح|مجموع|الفرق/i,
    concept: "Adding and subtracting fractions needs a common denominator", // i18n-ignore
    objective: "Add and subtract fractions with unlike denominators.", // i18n-ignore
    skills: ["common denominator", "procedure"],
    ar: {
      concept: "جمع الكسور وطرحها يحتاجان إلى مقام مشترك",
      objective: "يجمع كسورًا مختلفة المقامات ويطرحها.",
      skills: ["المقام المشترك", "الإجراء"],
    },
  },
  {
    match: /multipl|times|divide|division|ضرب|قسمة/i,
    concept: "Multiplying a fraction by a whole number", // i18n-ignore
    objective: "Multiply a fraction by a whole number and explain the result.", // i18n-ignore
    skills: ["multiplication", "reasoning"],
    ar: {
      concept: "ضرب كسر في عدد صحيح",
      objective: "يضرب كسرًا في عدد صحيح، ويفسّر الناتج.",
      skills: ["الضرب", "الاستدلال"],
    },
  },
  {
    match: /number line|خط الأعداد/i,
    concept: "Fractions have a position on the number line", // i18n-ignore
    objective: "Place fractions on a number line and use it to compare them.", // i18n-ignore
    skills: ["number line", "representation"],
    ar: {
      concept: "لكل كسر موقع على خط الأعداد",
      objective: "يعيّن مواقع الكسور على خط الأعداد، ويستخدمه لمقارنتها.",
      skills: ["خط الأعداد", "التمثيل"],
    },
  },
  {
    match: /word problem|real life|real-world|story|مسألة كلامية|مسائل كلامية|الحياة اليومية|قصة/i,
    concept: "Fraction operations model real situations", // i18n-ignore
    objective: "Choose the correct fraction operation to solve a word problem and justify the choice.", // i18n-ignore
    skills: ["problem solving", "modelling"],
    ar: {
      concept: "عمليات الكسور تمثّل مواقف من الحياة",
      objective: "يختار عملية الكسور المناسبة لحل مسألة كلامية، ويبرّر اختياره.",
      skills: ["حل المشكلات", "النمذجة"],
    },
  },
];

const CORE_UNCERTAINTIES: { match: RegExp; note: string; ar: string }[] = [
  {
    match: /denominator|المقام|مقام/i,
    note: "The lesson never names the denominator, so the notation objective may need a worked example.", // i18n-ignore
    ar: "لا يذكر الدرس المقام صراحةً، لذلك قد يحتاج هدف الرموز إلى مثال محلول.",
  },
  {
    match: /equivalent|متكافئ|تكافؤ/i,
    note: "Equivalent fractions are not mentioned; confirm whether they are in scope for this lesson.", // i18n-ignore
    ar: "لا يذكر الدرس الكسور المتكافئة؛ تأكّد هل هي ضمن نطاق هذا الدرس.",
  },
  {
    match: /model|diagram|picture|نموذج|رسم|صورة/i,
    note: "No visual model is described; consider adding a diagram for the concrete step.", // i18n-ignore
    ar: "لا يصف الدرس نموذجًا بصريًّا؛ فكّر في إضافة رسم للخطوة المحسوسة.",
  },
];

function excerpt(content: string, match: RegExp): string {
  const sentences = content.split(/(?<=[.!?؟])\s+/);
  const hit = sentences.find((sentence) => match.test(sentence));
  const text = (hit ?? sentences[0] ?? content).trim().replace(/\s+/g, " ");
  return text.length > 160 ? `${text.slice(0, 157)}...` : text;
}

export const mockLessonAnalyzer: LessonAnalyzer = {
  id: "mock",
  label: "Mock analyser (deterministic, no model call)",
  isMock: true,

  async analyze(input: LessonAnalysisInput): Promise<AnalyzerRun> {
    const started = Date.now();
    const content = input.content.trim();
    const arabic = isArabic(input.locale);

    // An honest failure path: too little text cannot produce useful objectives.
    if (content.length < 120) {
      throw new AiAnalysisError(
        "The lesson text is too short to analyse. Add at least a short paragraph, then try again.",
        "mock:content-too-short",
      );
    }

    const matched = RULES.filter((rule) => rule.match.test(content) || rule.match.test(input.title));
    const rules = matched.length >= 2 ? matched : RULES.slice(0, 3);

    const objectives = rules.slice(0, 6).map((rule) => ({
      statement: arabic ? rule.ar.objective : rule.objective,
      skills: arabic ? rule.ar.skills : rule.skills,
      evidence: excerpt(content, rule.match),
    }));

    const concepts = Array.from(new Set([
      ...rules.map((rule) => (arabic ? rule.ar.concept : rule.concept)),
      ...(input.learningObjectiveHint && input.learningObjectiveHint.trim().length >= 2 && input.learningObjectiveHint.trim().length <= 80 ? [input.learningObjectiveHint.trim()] : []),
    ]));

    const uncertainties = CORE_UNCERTAINTIES.filter((item) => !item.match.test(content)).map((item) => (arabic ? item.ar : item.note));

    const summary = arabic
      ? `عدد الأفكار التي يتناولها درس «${input.title.trim() || "الموضوع"}»: ${concepts.length}. الأهداف أدناه مأخوذة من صياغة نص الدرس.`
      : `This lesson covers ${concepts.length} idea${concepts.length === 1 ? "" : "s"} about ${input.title.trim() || "the topic"}. Objectives below are derived from the wording of the lesson text.`;

    // Run the canned output through the same validator a real model must pass, so
    // mock mode cannot drift into shapes the UI would never accept.
    const parsed = analysisSchema.safeParse({
      summary,
      concepts,
      objectives,
      uncertainties,
    });

    if (!parsed.success) {
      throw new AiAnalysisError("The analyser produced output that failed validation.", "mock:invalid-output");
    }

    return {
      analysis: parsed.data,
      provider: "mock",
      model: "deterministic-rules",
      durationMs: Date.now() - started,
      repaired: false,
    };
  },
};
