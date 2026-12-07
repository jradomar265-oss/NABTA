import {
  LESSON_CONTEXT_PROMPT_VERSION,
  LESSON_CONTEXT_SCHEMA_VERSION,
  lessonContextSchema,
  lessonContextSourceSchema,
  type LessonContextFactSource,
  type LessonContextGenerator,
  type LessonContextGeneration,
  type LessonContextSource,
  type LessonContextV1,
} from "./lesson-context";
import { DEFAULT_OUTPUT_LOCALE, outputLocale, pickLanguage, type Locale } from "./language";
import { AiAnalysisError } from "./types";

/**
 * Deterministic Phase 1 stand-in for a live lesson-context generator.
 *
 * It is the only adapter enabled in Phase 1, so the private-context workflow
 * (generate -> review -> approve -> store) can be built, tested and demoed with
 * no provider spend. Properties that matter:
 *
 *   - identical input => deep-equal `context` and `run` (no clock, no randomness;
 *     `durationMs` is always 0);
 *   - every string is derived from the supplied source fields only — title,
 *     objective hint, lesson content and approved objectives. No curriculum facts
 *     are invented;
 *   - anything the source does not say is reported in `uncertainties` instead of
 *     being guessed (missing grade/subject/curriculum/objectives/content), and
 *     facts without textual support are simply omitted;
 *   - no student names or identifiers are read or emitted; input is parsed with
 *     the source schema first, which strips unknown keys.
 */

type Fact = LessonContextV1["facts"][number];

function collapse(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function crop(text: string, max: number): string {
  const collapsed = collapse(text);
  if (collapsed.length <= max) return collapsed;
  const slice = collapsed.slice(0, Math.max(1, max - 1));
  const lastSpace = slice.lastIndexOf(" ");
  const clipped = lastSpace > Math.floor(max * 0.5) ? slice.slice(0, lastSpace) : slice;
  return clipped.trim();
}

/** A trimmed label inside [min, max], or null when it cannot be a valid label. */
function boundedLabel(value: string, min: number, max: number): string | null {
  const label = crop(value.replace(/^[\s"'`]+|[\s"'`.,;:]+$/g, ""), max);
  return label.length >= min ? label : null;
}

function firstClause(text: string, max: number): string {
  const collapsed = collapse(text);
  if (!collapsed) return "";
  return crop(collapsed.split(/[.;:]\s/)[0] ?? collapsed, max);
}

function sentences(text: string): string[] {
  return collapse(text)
    .split(/(?<=[.!?؟])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function dedupe(values: Array<string | null>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(value);
  }
  return result;
}

function stripLeadingArticle(term: string): string {
  return term.replace(/^(?:the|a|an)\s+/i, "");
}

const STOP_TERMS = new Set([
  "this lesson",
  "the lesson",
  "this",
  "that",
  "it",
  "they",
  "students",
  "student",
  "we",
  "you",
]);

/**
 * Extract only explicit definition-shaped statements ("X is Y", "X: Y").
 * Nothing is generated when the text does not contain one.
 */
function extractFacts(text: string, source: LessonContextFactSource): Fact[] {
  const facts: Fact[] = [];
  const colonPattern = /^([A-Za-z0-9][\w '&()/.,+-]{1,79}):\s+(.{5,400})$/;
  const definitionPattern = /^([A-Za-z0-9][\w '&()/.,+-]{1,79}?)\s+(?:is|are|means|refers to|is called|are called)\s+(.{5,400})$/i;

  for (const sentence of sentences(text)) {
    const match = sentence.match(colonPattern) ?? sentence.match(definitionPattern);
    if (!match) continue;
    const term = boundedLabel(stripLeadingArticle(match[1]), 2, 80);
    const definition = boundedLabel(match[2], 5, 400);
    if (!term || !definition) continue;
    if (STOP_TERMS.has(term.toLowerCase())) continue;
    facts.push({ term, definition, source });
  }

  return facts;
}

// The Arabic keywords only let the mock read Arabic lesson text; English text matches as before.
const SKILL_KEYWORDS: Array<[RegExp, string, string]> = [
  [/explain|describe|summar|يشرح|اشرح|يصف|صف|لخّص|لخص/i, "explaining", "الشرح"],
  [/compare|contrast|order|يقارن|قارن|مقارنة|ترتيب|رتّب/i, "comparing", "المقارنة"],
  [/identify|name|label|recognis|recogniz|يحدّد|يحدد|حدّد|يسمّي|يتعرّف/i, "identifying", "التعرّف والتسمية"],
  [/calculate|compute|solve|work out|احسب|يحسب|حلّ|يحل/i, "problem solving", "حل المسائل"],
  [/analys|analyz|interpret|حلّل|يحلل|تحليل|فسّر|يفسر/i, "analysis", "التحليل"],
  [/diagram|graph|chart|model|table|رسم|مخطط|نموذج|جدول/i, "interpreting representations", "قراءة التمثيلات"],
  [/experiment|observe|measure|تجربة|لاحظ|يلاحظ|قِس|يقيس/i, "scientific observation", "الملاحظة العلمية"],
  [/sequence|steps|process|خطوات|مراحل|تسلسل/i, "sequencing", "ترتيب الخطوات"],
  [/vocabulary|term|definition|مفردات|مصطلح|تعريف/i, "subject vocabulary", "مفردات المادة"],
  [/reason|justify|explain why|برّر|يبرر|علّل|يعلل|استدلال/i, "reasoning", "الاستدلال"],
];

const MISCONCEPTION_SIGNAL = /often confuse|commonly (?:confus|mistak)|common (?:mistake|misconception)|(?:may|might) think|misconception|students (?:think|believe)|confuse[sd]? |يخلط|خطأ شائع|أخطاء شائعة|فهم خاطئ|مفهوم خاطئ|قد يظن|يظن الطلاب|يعتقد الطلاب/i;

/** Everything the mock writes itself, in both interface languages. Lesson text is quoted as written. */
const TEXT = {
  en: {
    fallbackConcept: "Lesson topic", // i18n-ignore
    genericSkill: "reading comprehension",
    gradeTerm: "Grade level", // i18n-ignore
    gradeFact: (grade: number) => `The classroom context tags this lesson as Grade ${grade}.`, // i18n-ignore
    subjectTerm: "Subject",
    curriculumTerm: "Curriculum",
    subjectFact: (value: string) => `The classroom context tags this lesson as ${value}.`, // i18n-ignore
    curriculumFact: (value: string) => `The classroom context tags this lesson as ${value}.`, // i18n-ignore
    untitled: "Untitled lesson", // i18n-ignore
    overviewTitle: (title: string) => `This lesson, "${title}", is summarised from the teacher-supplied context.`,
    overviewHint: (hint: string) => `The teacher's objective hint is: ${hint}.`, // i18n-ignore
    overviewBegins: (excerpt: string) => `The lesson text begins: ${excerpt}.`, // i18n-ignore
    overviewNoContent: "No lesson content was supplied, so the overview does not infer any lesson detail.", // i18n-ignore
    overviewObjectives: (count: number) => `${count} approved objective${count === 1 ? "" : "s"} are linked to this lesson.`,
    overviewFiller: "Lesson context summary.", // i18n-ignore
    expectedLevel: (grade: number) => `Grade ${grade}`,
    notSpecified: "not specified",
    uncertain: {
      grade: "Grade level is missing from the lesson context, so the expected level is not specified.", // i18n-ignore
      subject: "Subject is missing from the lesson context, so subject-specific terminology was not added.", // i18n-ignore
      curriculum: "Curriculum is missing from the lesson context, so no curriculum-specific standards or vocabulary were referenced.", // i18n-ignore
      objectives: "No approved objectives were supplied, so objective-linked skills and outcome mappings are empty.", // i18n-ignore
      content: "Lesson content is missing, so the overview and facts are based only on the title and objective hint.", // i18n-ignore
      facts: "No explicit definitions were found in the supplied lesson text or objectives, so no text-derived facts were added.", // i18n-ignore
      misconceptions: "No misconceptions are stated in the lesson, and none were invented.", // i18n-ignore
      skills: "No objective skills or skill keywords were found, so the skills list is limited to a generic reading-comprehension label.", // i18n-ignore
      concept: "The title is too short to derive concepts, so a generic topic label is used.", // i18n-ignore
    },
  },
  ar: {
    fallbackConcept: "موضوع الدرس",
    genericSkill: "فهم المقروء",
    gradeTerm: "الصف الدراسي",
    gradeFact: (grade: number) => `يصنّف سياق الفصل هذا الدرس ضمن الصف ${grade}.`,
    subjectTerm: "المادة",
    curriculumTerm: "المنهج",
    subjectFact: (value: string) => `يصنّف سياق الفصل هذا الدرس ضمن مادة ${value}.`,
    curriculumFact: (value: string) => `يصنّف سياق الفصل هذا الدرس ضمن منهج ${value}.`,
    untitled: "درس بلا عنوان",
    overviewTitle: (title: string) => `هذا ملخص لدرس «${title}» مأخوذ من السياق الذي قدّمه المعلم.`,
    overviewHint: (hint: string) => `ملاحظة المعلم عن الهدف: ${hint}.`,
    overviewBegins: (excerpt: string) => `يبدأ نص الدرس هكذا: ${excerpt}.`,
    overviewNoContent: "لم يُقدَّم محتوى للدرس، لذلك لا يستنتج الملخص أي تفاصيل عنه.",
    overviewObjectives: (count: number) => `عدد الأهداف المعتمدة المرتبطة بهذا الدرس: ${count}.`,
    overviewFiller: "ملخص سياق الدرس.",
    expectedLevel: (grade: number) => `الصف ${grade}`,
    notSpecified: "غير محدد",
    uncertain: {
      grade: "لا يذكر سياق الدرس الصف الدراسي، لذلك لم يُحدَّد المستوى المتوقع.",
      subject: "لا يذكر سياق الدرس المادة، لذلك لم تُضف مصطلحات خاصة بها.",
      curriculum: "لا يذكر سياق الدرس المنهج، لذلك لم يُشَر إلى معايير أو مفردات خاصة بمنهج معيّن.",
      objectives: "لم تُقدَّم أهداف معتمدة، لذلك بقيت المهارات المرتبطة بالأهداف وروابط النتائج فارغة.",
      content: "محتوى الدرس غير موجود، لذلك يعتمد الملخص والحقائق على العنوان وملاحظة الهدف فقط.",
      facts: "لم يُعثر على تعريفات صريحة في نص الدرس أو الأهداف، لذلك لم تُضف حقائق مأخوذة من النص.",
      misconceptions: "لا يذكر الدرس أي مفاهيم خاطئة، ولم يُختلَق أيٌّ منها.",
      skills: "لم يُعثر على مهارات للأهداف ولا على كلمات تدل على مهارات، لذلك اقتصرت قائمة المهارات على تسمية عامة هي فهم المقروء.",
      concept: "العنوان أقصر من أن تُستخرج منه مفاهيم، لذلك استُخدمت تسمية عامة للموضوع.",
    },
  },
};

type Derived = {
  context: LessonContextV1;
  usedGenericSkills: boolean;
  usedFallbackConcept: boolean;
};

function derive(source: LessonContextSource, locale: Locale): Derived {
  const t = pickLanguage(TEXT, locale);
  const arabic = locale === "ar";
  const materialText = (source.materials ?? [])
    .map((material) => material.text.trim())
    .filter(Boolean)
    .join("\n");
  const content = collapse([source.lessonContent, materialText].filter(Boolean).join("\n"));
  const hint = collapse(source.learningObjectiveHint);

  const objectiveStatements = source.objectives
    .map((objective) => boundedLabel(objective.statement, 5, 300))
    .filter((value): value is string => value !== null)
    .slice(0, 8);
  const objectiveText = objectiveStatements.join(" ").toLowerCase();

  // ---- concepts: title, objective hint, approved objectives, objective skills ----
  const objectiveConcepts = source.objectives
    .map((objective) => boundedLabel(objective.statement, 2, 120))
    .filter((value): value is string => value !== null);
  const skillConcepts = source.objectives
    .flatMap((objective) => objective.skills)
    .map((skill) => boundedLabel(skill, 2, 120))
    .filter((value): value is string => value !== null);

  let usedFallbackConcept = false;
  const concepts = dedupe([
    boundedLabel(source.title, 2, 120),
    boundedLabel(firstClause(hint, 120), 2, 120),
    ...objectiveConcepts,
    ...skillConcepts,
  ]).slice(0, 12);
  if (concepts.length === 0) {
    usedFallbackConcept = true;
    concepts.push(t.fallbackConcept);
  }

  // ---- skills: approved-objective skills, then keywords actually present in the text ----
  const skills: string[] = [];
  for (const objective of source.objectives) {
    for (const skill of objective.skills) {
      const label = boundedLabel(skill, 2, 80);
      if (label) skills.push(label);
    }
  }
  const dedupedSkills = dedupe(skills);
  const lowerContent = content.toLowerCase();
  for (const [pattern, english, arabicLabel] of SKILL_KEYWORDS) {
    const label = arabic ? arabicLabel : english;
    if (pattern.test(lowerContent) && !dedupedSkills.some((skill) => skill.toLowerCase() === label)) {
      dedupedSkills.push(label);
    }
  }
  let usedGenericSkills = false;
  if (dedupedSkills.length === 0) {
    usedGenericSkills = true;
    dedupedSkills.push(t.genericSkill);
  }
  const finalSkills = dedupedSkills.slice(0, 10);

  // ---- facts: only explicit definitions from lesson content / objectives, plus given metadata ----
  const facts: Fact[] = [];
  const seenFactKeys = new Set<string>();
  const pushFact = (fact: Fact) => {
    const key = `${fact.source}|${fact.term.toLowerCase()}|${fact.definition.toLowerCase()}`;
    if (seenFactKeys.has(key)) return;
    seenFactKeys.add(key);
    facts.push(fact);
  };
  for (const fact of extractFacts(content, "lesson")) pushFact(fact);
  for (const fact of extractFacts(objectiveStatements.join(" "), "objective")) pushFact(fact);
  if (source.grade !== null) {
    pushFact({
      term: t.gradeTerm,
      definition: t.gradeFact(source.grade),
      source: "context",
    });
  }
  if (source.subject !== null && source.subject.trim().length > 0) {
    pushFact({
      term: t.subjectTerm,
      definition: t.subjectFact(crop(source.subject, 80)),
      source: "context",
    });
  }
  if (source.curriculum !== null && source.curriculum.trim().length > 0) {
    pushFact({
      term: t.curriculumTerm,
      definition: t.curriculumFact(crop(source.curriculum, 80)),
      source: "context",
    });
  }
  const finalFacts = facts.slice(0, 12);
  const textDerivedFactCount = facts.filter((fact) => fact.source !== "context").length;

  // ---- misconceptions: only statements the lesson explicitly flags ----
  const misconceptions = dedupe(
    sentences(content)
      .filter((sentence) => MISCONCEPTION_SIGNAL.test(sentence))
      .map((sentence) => boundedLabel(sentence, 5, 300)),
  ).slice(0, 10);

  // ---- assessable concepts + objective -> concept mappings (grounded in approved objectives) ----
  const assessableConcepts = concepts
    .filter((concept) => objectiveText.includes(concept.toLowerCase()))
    .slice(0, 15);
  const outcomeMappings: LessonContextV1["outcomeMappings"] = [];
  const seenMappings = new Set<string>();
  for (const objective of objectiveStatements) {
    for (const concept of concepts) {
      const key = `${objective.toLowerCase()}|${concept.toLowerCase()}`;
      if (seenMappings.has(key)) continue;
      if (!objective.toLowerCase().includes(concept.toLowerCase())) continue;
      seenMappings.add(key);
      outcomeMappings.push({ objective, concept });
      if (outcomeMappings.length >= 20) break;
    }
    if (outcomeMappings.length >= 20) break;
  }

  // ---- overview: title + objective hint + first sentences of the lesson text ----
  const title = crop(source.title, 160) || t.untitled;
  const overviewParts: string[] = [
    t.overviewTitle(title),
  ];
  if (hint) {
    overviewParts.push(t.overviewHint(firstClause(hint, 240)));
  }
  if (content) {
    const excerpt = sentences(content).slice(0, 2).join(" ");
    overviewParts.push(t.overviewBegins(crop(excerpt || content, 400)));
  } else {
    overviewParts.push(t.overviewNoContent);
  }
  if (objectiveStatements.length > 0) {
    overviewParts.push(t.overviewObjectives(objectiveStatements.length));
  }
  let overview = crop(overviewParts.join(" "), 1200);
  if (overview.length < 20) overview = crop(`${overview} ${t.overviewFiller}`, 1200);

  // ---- uncertainties: every missing source field is stated explicitly ----
  const uncertainties: string[] = [];
  if (source.grade === null) {
    uncertainties.push(t.uncertain.grade);
  }
  if (source.subject === null || source.subject.trim().length === 0) {
    uncertainties.push(t.uncertain.subject);
  }
  if (source.curriculum === null || source.curriculum.trim().length === 0) {
    uncertainties.push(t.uncertain.curriculum);
  }
  if (objectiveStatements.length === 0) {
    uncertainties.push(t.uncertain.objectives);
  }
  if (content.length === 0) {
    uncertainties.push(t.uncertain.content);
  }
  if (textDerivedFactCount === 0) {
    uncertainties.push(t.uncertain.facts);
  }
  if (misconceptions.length === 0) {
    uncertainties.push(t.uncertain.misconceptions);
  }
  if (usedGenericSkills) {
    uncertainties.push(t.uncertain.skills);
  }
  if (usedFallbackConcept) {
    uncertainties.push(t.uncertain.concept);
  }

  return {
    usedFallbackConcept,
    usedGenericSkills,
    context: {
      overview,
      concepts,
      facts: finalFacts,
      skills: finalSkills,
      objectives: objectiveStatements,
      expectedLevel: source.grade !== null ? t.expectedLevel(source.grade) : t.notSpecified,
      misconceptions,
      assessableConcepts,
      outcomeMappings,
      uncertainties: dedupe(uncertainties).slice(0, 8),
    },
  };
}

/**
 * Deterministic Phase 1 generator. Validates its input, derives the context with
 * fixed rules, and runs the result through the same schema a live model must pass
 * so mock mode cannot drift into shapes the application would reject.
 */
export const mockLessonContextGenerator: LessonContextGenerator = {
  async generate(input: LessonContextSource, locale: Locale = DEFAULT_OUTPUT_LOCALE): Promise<LessonContextGeneration> {
    const parsedSource = lessonContextSourceSchema.safeParse(input);
    if (!parsedSource.success) {
      throw new AiAnalysisError(
        "The lesson context input is incomplete or malformed, so no context could be generated.",
        "mock:invalid-input",
      );
    }

    const source = parsedSource.data;
    const derived = derive(source, outputLocale(locale));

    const parsed = lessonContextSchema.safeParse(derived.context);
    if (!parsed.success) {
      throw new AiAnalysisError(
        "The lesson-context generator produced output that failed validation.",
        "mock:invalid-output",
      );
    }

    return {
      context: parsed.data,
      run: {
        provider: "mock",
        model: "mock",
        inputChars: JSON.stringify(source).length,
        durationMs: 0,
        promptVersion: LESSON_CONTEXT_PROMPT_VERSION,
        schemaVersion: LESSON_CONTEXT_SCHEMA_VERSION,
      },
    };
  },
};
