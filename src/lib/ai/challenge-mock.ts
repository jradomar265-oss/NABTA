import { parseChallenge, type ChallengeGenerator, type ChallengeInput, type ChallengeRun, type GeneratedQuestion } from "./challenge";
import { isArabic } from "./language";
import { AiAnalysisError } from "./types";

/**
 * Deterministic stand-in for a real challenge generator.
 *
 * Every template has a mathematically correct answer that was checked by hand, so
 * mock mode never produces a wrong answer key. It refuses to run on content it
 * does not understand instead of inventing questions, and it always attaches each
 * question to one of the teacher's approved objectives.
 *
 * Each template also has an Arabic wording (`ar`) used when the teacher's interface
 * is Arabic. The numbers, the correct option's position and the answer are the same;
 * true/false options stay ["True", "False"] because that is the stored contract. The
 * Arabic keywords in the patterns only let it read Arabic lessons and objectives.
 */

type Template = {
  keywords: RegExp;
  objectiveKeywords: RegExp;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  kind: "multiple_choice" | "true_false";
  difficulty: "easy" | "medium" | "hard";
  ar: { prompt: string; options: string[]; explanation: string };
};

const TRUE_FALSE = ["True", "False"];

// Arabic words shared by several templates.
const AR_COMPARE = "مقارنة|قارن|يقارن|ترتيب|رتّب|يرتّب|أكبر|أصغر";
const AR_COMPARE_OBJECTIVE = /compare|order|يقارن|المقارنة|ترتيب|يرتّب/i;

const TEMPLATES: Template[] = [
  {
    keywords: /equivalent|same amount|equal fraction|متكافئ|تكافؤ|الكمية نفسها/i,
    objectiveKeywords: /equivalent|كافئ/i,
    prompt: "Which fraction is equivalent to 1/2?", // i18n-ignore
    options: ["2/4", "1/3", "3/5", "2/5"],
    correctIndex: 0,
    explanation: "Multiply the numerator and denominator of 1/2 by 2 to get 2/4. Both name the same amount.", // i18n-ignore
    kind: "multiple_choice",
    difficulty: "medium",
    ar: {
      prompt: "أيّ كسر يكافئ 1/2؟",
      options: ["2/4", "1/3", "3/5", "2/5"],
      explanation: "اضرب بسط 1/2 ومقامه في 2 لتحصل على 2/4. الكسران يعبّران عن الكمية نفسها.",
    },
  },
  {
    keywords: /simplif|lowest term|common factor|تبسيط|أبسط صورة|عامل مشترك/i,
    objectiveKeywords: /simplif|common factor|تبسيط|عامل مشترك|العوامل المشتركة/i,
    prompt: "Simplify 6/8 to its lowest terms.",
    options: ["3/4", "2/3", "6/8", "1/2"],
    correctIndex: 0,
    explanation: "6 and 8 share the factor 2. Dividing both by 2 gives 3/4, and 3 and 4 share no further factor.",
    kind: "multiple_choice",
    difficulty: "medium",
    ar: {
      prompt: "بسّط الكسر 6/8 إلى أبسط صورة.",
      options: ["3/4", "2/3", "6/8", "1/2"],
      explanation: "العدد 2 عامل مشترك بين 6 و8. بقسمة كلٍّ منهما على 2 نحصل على 3/4، ولا يوجد عامل مشترك آخر بين 3 و4.",
    },
  },
  {
    keywords: new RegExp(`compare|order|greater|larger|less than|${AR_COMPARE}`, "i"),
    objectiveKeywords: AR_COMPARE_OBJECTIVE,
    prompt: "Which is greater: 3/4 or 5/8?", // i18n-ignore
    options: ["3/4", "5/8", "They are equal", "It cannot be decided"], // i18n-ignore
    correctIndex: 0,
    explanation: "Rewrite 3/4 as 6/8. Since 6/8 is greater than 5/8, 3/4 is greater.",
    kind: "multiple_choice",
    difficulty: "medium",
    ar: {
      prompt: "أيّهما أكبر: 3/4 أم 5/8؟",
      options: ["3/4", "5/8", "هما متساويان", "لا يمكن التحديد"],
      explanation: "اكتب 3/4 على صورة 6/8. وبما أن 6/8 أكبر من 5/8، فإن 3/4 هو الأكبر.",
    },
  },
  {
    keywords: /numerator|denominator|البسط|المقام/i,
    objectiveKeywords: /numerator|denominator|notation|البسط|المقام|رموز/i,
    prompt: "In the fraction 5/8, what does the 8 tell you?", // i18n-ignore
    options: ["How many equal parts make up the whole", "How many parts we have", "The size of the whole", "How many wholes there are"], // i18n-ignore
    correctIndex: 0,
    explanation: "The denominator counts the equal parts the whole is divided into; the numerator (5) counts the parts taken.", // i18n-ignore
    kind: "multiple_choice",
    difficulty: "medium",
    ar: {
      prompt: "في الكسر 5/8، ماذا يخبرك العدد 8؟",
      options: ["عدد الأجزاء المتساوية التي يتكوّن منها الكلّ", "عدد الأجزاء التي لدينا", "حجم الكلّ", "عدد الأشياء الكاملة"],
      explanation: "المقام يعدّ الأجزاء المتساوية التي قُسم إليها الكلّ، أمّا البسط (5) فيعدّ الأجزاء المأخوذة.",
    },
  },
  {
    keywords: /mixed number|improper|عدد كسري|أعداد كسرية|غير فعلي/i,
    objectiveKeywords: /mixed|improper|كسري|كسرية|غير فعلي/i,
    prompt: "Write 7/4 as a mixed number.",
    options: ["1 3/4", "1 1/2", "2 1/4", "1 3/5"],
    correctIndex: 0,
    explanation: "7/4 is one whole (4/4) plus 3/4, so it is 1 3/4.",
    kind: "multiple_choice",
    difficulty: "medium",
    ar: {
      prompt: "اكتب 7/4 على صورة عدد كسري.",
      options: ["1 3/4", "1 1/2", "2 1/4", "1 3/5"],
      explanation: "7/4 تساوي واحدًا صحيحًا (4/4) مضافًا إليه 3/4، أي 1 3/4.",
    },
  },
  {
    keywords: /numerator|denominator|fraction|البسط|المقام|كسر|كسور/i,
    objectiveKeywords: /fraction|notation|كسر|رموز/i,
    prompt: "In the fraction 3/5, the numerator is 3.", // i18n-ignore
    options: TRUE_FALSE,
    correctIndex: 0,
    explanation: "The top number of a fraction is the numerator, so in 3/5 the numerator is indeed 3.", // i18n-ignore
    kind: "true_false",
    difficulty: "medium",
    ar: {
      prompt: "في الكسر 3/5، البسط هو 3.",
      options: TRUE_FALSE,
      explanation: "العدد العلوي في الكسر هو البسط، لذلك فالبسط في 3/5 هو 3 فعلًا.",
    },
  },
  {
    keywords: new RegExp(`compare|order|greater|${AR_COMPARE}`, "i"),
    objectiveKeywords: AR_COMPARE_OBJECTIVE,
    prompt: "1/2 is greater than 3/4.",
    options: TRUE_FALSE,
    correctIndex: 1,
    explanation: "3/4 equals 0.75 and 1/2 equals 0.5, so 1/2 is smaller than 3/4.",
    kind: "true_false",
    difficulty: "medium",
    ar: {
      prompt: "الكسر 1/2 أكبر من 3/4.",
      options: TRUE_FALSE,
      explanation: "3/4 تساوي 0.75 و1/2 تساوي 0.5، لذلك 1/2 أصغر من 3/4.",
    },
  },
  {
    keywords: /decimal|percentage|percent|عشري|نسبة مئوية|النسبة المئوية/i,
    objectiveKeywords: /decimal|percent|عشري|مئوية/i,
    prompt: "Which decimal is equal to 3/4?", // i18n-ignore
    options: ["0.75", "0.34", "0.43", "0.7"],
    correctIndex: 0,
    explanation: "3 divided by 4 is 0.75, so 3/4 = 0.75 = 75%.",
    kind: "multiple_choice",
    difficulty: "medium",
    ar: {
      prompt: "أيّ عدد عشري يساوي 3/4؟",
      options: ["0.75", "0.34", "0.43", "0.7"],
      explanation: "ناتج قسمة 3 على 4 هو 0.75، لذلك 3/4 = 0.75 = 75%.",
    },
  },
  // Enough questions on one skill for practice and a separate follow-up.
  {
    keywords: new RegExp(`compare|order|greater|${AR_COMPARE}`, "i"),
    objectiveKeywords: AR_COMPARE_OBJECTIVE,
    prompt: "Which fraction is the smallest?", // i18n-ignore
    options: ["1/6","1/3","1/2","1/4"],
    correctIndex: 0,
    explanation: "The numerators are all 1, so the most parts give the smallest piece: sixths are smaller than quarters, thirds and halves.", // i18n-ignore
    kind: "multiple_choice",
    difficulty: "medium",
    ar: {
      prompt: "أيّ هذه الكسور هو الأصغر؟",
      options: ["1/6", "1/3", "1/2", "1/4"],
      explanation: "بسط كل الكسور 1، لذلك كلما زاد عدد الأجزاء صغر الجزء: الأسداس أصغر من الأرباع والأثلاث والأنصاف.",
    },
  },
  {
    keywords: new RegExp(`compare|order|greater|${AR_COMPARE}`, "i"),
    objectiveKeywords: AR_COMPARE_OBJECTIVE,
    prompt: "Which list goes from smallest to largest?", // i18n-ignore
    options: ["1/4, 1/2, 3/4","1/2, 1/4, 3/4","3/4, 1/2, 1/4","1/4, 3/4, 1/2"],
    correctIndex: 0,
    explanation: "In quarters the fractions are 1/4, 2/4 and 3/4, so that is the order.", // i18n-ignore
    kind: "multiple_choice",
    difficulty: "medium",
    ar: {
      prompt: "أيّ قائمة مرتّبة من الأصغر إلى الأكبر؟",
      options: ["1/4، 1/2، 3/4", "1/2، 1/4، 3/4", "3/4، 1/2، 1/4", "1/4، 3/4، 1/2"],
      explanation: "بالأرباع تصبح الكسور 1/4 و2/4 و3/4، وهذا هو الترتيب.",
    },
  },
  {
    keywords: new RegExp(`compare|order|greater|${AR_COMPARE}`, "i"),
    objectiveKeywords: AR_COMPARE_OBJECTIVE,
    prompt: "Sara ate 2/3 of a pizza and Ali ate 2/5 of one the same size. Who ate more?", // i18n-ignore
    options: ["Sara","Ali","They ate the same","It cannot be decided"], // i18n-ignore
    correctIndex: 0,
    explanation: "Both ate 2 pieces, and thirds are bigger pieces than fifths, so Sara ate more.", // i18n-ignore
    kind: "multiple_choice",
    difficulty: "medium",
    ar: {
      prompt: "أكلت سارة 2/3 بيتزا، وأكل علي 2/5 بيتزا أخرى بالحجم نفسه. من أكل أكثر؟",
      options: ["سارة", "علي", "أكلا الكمية نفسها", "لا يمكن التحديد"],
      explanation: "أكل كلٌّ منهما قطعتين، والأثلاث قطع أكبر من الأخماس، لذلك أكلت سارة أكثر.",
    },
  },
  {
    keywords: new RegExp(`compare|order|greater|${AR_COMPARE}`, "i"),
    objectiveKeywords: AR_COMPARE_OBJECTIVE,
    prompt: "Which fraction is greater than 1/2?", // i18n-ignore
    options: ["5/8","3/8","2/5","1/3"],
    correctIndex: 0,
    explanation: "Half of 8 is 4, so 5/8 is more than half. The others are less than half.", // i18n-ignore
    kind: "multiple_choice",
    difficulty: "medium",
    ar: {
      prompt: "أيّ كسر أكبر من 1/2؟",
      options: ["5/8", "3/8", "2/5", "1/3"],
      explanation: "نصف 8 هو 4، لذلك 5/8 أكبر من النصف، أمّا الكسور الأخرى فأصغر من النصف.",
    },
  },
  {
    keywords: new RegExp(`compare|order|greater|${AR_COMPARE}`, "i"),
    objectiveKeywords: AR_COMPARE_OBJECTIVE,
    prompt: "1/8 is greater than 1/5 because 8 is greater than 5.",
    options: ["True","False"],
    correctIndex: 1,
    explanation: "More parts make smaller pieces, so 1/8 is smaller than 1/5.", // i18n-ignore
    kind: "true_false",
    difficulty: "medium",
    ar: {
      prompt: "الكسر 1/8 أكبر من 1/5 لأن 8 أكبر من 5.",
      options: TRUE_FALSE,
      explanation: "كلما زاد عدد الأجزاء صغر الجزء، لذلك 1/8 أصغر من 1/5.",
    },
  },
  {
    keywords: new RegExp(`compare|order|greater|${AR_COMPARE}`, "i"),
    objectiveKeywords: AR_COMPARE_OBJECTIVE,
    prompt: "2/3 is greater than 1/2.",
    options: ["True","False"],
    correctIndex: 0,
    explanation: "In sixths, 2/3 is 4/6 and 1/2 is 3/6, so 2/3 is greater.", // i18n-ignore
    kind: "true_false",
    difficulty: "medium",
    ar: {
      prompt: "الكسر 2/3 أكبر من 1/2.",
      options: TRUE_FALSE,
      explanation: "بالأسداس، 2/3 تساوي 4/6 و1/2 تساوي 3/6، لذلك 2/3 أكبر.",
    },
  },
];

function pickObjective(input: ChallengeInput, template: Template): string {
  const scored = input.objectives.map((objective) => {
    const haystack = `${objective.statement} ${objective.skills.join(" ")}`;
    const score = template.objectiveKeywords.test(haystack) ? 2 : 0;
    return { id: objective.id, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.id ?? input.objectives[0].id;
}

/** Puts the requested question types first. */
function byKind(templates: Template[], mix?: Partial<Record<Template["kind"], number>>): Template[] {
  if (!mix) return templates;
  const left = { ...mix };
  const wanted = templates.filter((template) => (left[template.kind] = (left[template.kind] ?? 0) - 1) >= 0);
  return [...wanted, ...templates.filter((template) => !wanted.includes(template))];
}

export const mockChallengeGenerator: ChallengeGenerator = {
  id: "mock",
  label: "Mock generator (deterministic, no model call)",
  isMock: true,

  async generate(input: ChallengeInput): Promise<ChallengeRun> {
    const started = Date.now();
    const content = input.content.trim();

    if (input.objectives.length === 0) {
      throw new AiAnalysisError(
        "Approve at least one learning objective first — every challenge question has to be tied to an objective.",
        "mock:no-objectives",
      );
    }

    if (content.length < 120) {
      throw new AiAnalysisError(
        "The lesson text is too short to build challenges from. Add at least a short paragraph.",
        "mock:content-too-short",
      );
    }

    const arabic = isArabic(input.locale);
    const worded = (template: Template) => (arabic ? template.ar : template);
    const readable = `${content} ${input.title}`;
    const avoid = new Set(input.requirements?.avoidPrompts ?? []);
    const known = TEMPLATES.filter((template) => template.keywords.test(readable) && !avoid.has(worded(template).prompt));
    // Practice for one objective stays on that objective when there is enough to ask.
    const [only] = input.objectives;
    const onTopic = input.objectives.length === 1
      ? known.filter((template) => template.objectiveKeywords.test(`${only.statement} ${only.skills.join(" ")}`))
      : [];
    const closest = onTopic.filter((template) => template.objectiveKeywords.source === onTopic[0].objectiveKeywords.source);
    const matched = closest.length >= 3 ? byKind(closest, input.requirements?.kindMix) : onTopic.length >= 3 ? byKind(onTopic, input.requirements?.kindMix) : known;

    if (matched.length < 2) {
      throw new AiAnalysisError(
        "The mock generator only understands fraction lessons. Configure a live AI provider to generate challenges for other topics.",
        "mock:unsupported-topic",
      );
    }

    // Honour a requested size so a follow-up can mirror the original's shape, and
    // always request at least one question per approved objective.
    const requested = input.requirements?.questionCount;
    const desired = Math.max(
      typeof requested === "number" && requested > 0 ? requested : 5,
      input.objectives.length,
    );
    if (input.objectives.length > matched.length) {
      throw new AiAnalysisError(
        `The mock generator can cover only ${matched.length} of ${input.objectives.length} approved objectives. Configure a live AI provider or approve fewer objectives.`,
        "mock:coverage-impossible",
      );
    }
    const limit = Math.min(desired, matched.length);

    // Deterministic, honest coverage selection: pick one matching template per
    // approved objective first, then fill remaining slots. No fabricated
    // objective assignments.
    const usedTemplateIndexes = new Set<number>();
    const selected: { template: Template; objectiveId: string | null }[] = [];
    for (const objective of input.objectives) {
      const haystack = `${objective.statement} ${objective.skills.join(" ")}`;
      const index = matched.findIndex(
        (template, templateIndex) => !usedTemplateIndexes.has(templateIndex) && template.objectiveKeywords.test(haystack),
      );
      if (index < 0) {
        throw new AiAnalysisError(
          "The mock generator cannot build a question for every approved objective. Configure a live AI provider or approve fewer objectives.",
          "mock:coverage-impossible",
        );
      }
      usedTemplateIndexes.add(index);
      selected.push({ template: matched[index], objectiveId: objective.id });
    }
    for (let index = 0; index < matched.length && selected.length < limit; index += 1) {
      if (!usedTemplateIndexes.has(index)) {
        usedTemplateIndexes.add(index);
        selected.push({ template: matched[index], objectiveId: null });
      }
    }

    // An approved exact mix is assigned deterministically to the selected
    // questions. Without a requested mix, template difficulty is preserved.
    const requestedMix = input.requirements?.difficultyMix;
    let difficultyLevels: ("easy" | "medium" | "hard")[] | null = null;
    if (requestedMix) {
      const counts = {
        easy: requestedMix.easy ?? 0,
        medium: requestedMix.medium ?? 0,
        hard: requestedMix.hard ?? 0,
      };
      const total = counts.easy + counts.medium + counts.hard;
      const invalid = Object.values(counts).some((count) => !Number.isInteger(count) || count < 0);
      if (invalid || total !== selected.length) {
        throw new AiAnalysisError(
          "The approved difficulty mix is invalid for this question count.",
          "mock:invalid-difficulty-mix",
        );
      }
      difficultyLevels = [
        ...Array<"easy">(counts.easy).fill("easy"),
        ...Array<"medium">(counts.medium).fill("medium"),
        ...Array<"hard">(counts.hard).fill("hard"),
      ];
    }

    const questions: GeneratedQuestion[] = selected.map(({ template, objectiveId }, index) => ({
      prompt: worded(template).prompt,
      kind: template.kind,
      difficulty: difficultyLevels ? difficultyLevels[index] : template.difficulty,
      options: worded(template).options,
      correctIndex: template.correctIndex,
      explanation: worded(template).explanation,
      objectiveId: objectiveId ?? pickObjective(input, template),
    }));

    // Same validator a live model must pass, including grounding, coverage and any approved mix.
    const parsed = parseChallenge(
      { questions },
      input.objectives.map((objective) => objective.id),
      { requireAllObjectives: true, requiredDifficultyMix: requestedMix },
    );
    if (!parsed.ok) {
      throw new AiAnalysisError("The generated challenge failed validation.", `mock:invalid-output: ${parsed.reason}`);
    }

    return {
      challenge: parsed.value,
      provider: "mock",
      model: "deterministic-templates",
      durationMs: Date.now() - started,
      repaired: false,
    };
  },
};
