/* eslint-disable @typescript-eslint/no-require-imports -- Node check script loads the compiled CommonJS build */
/**
 * Output language of AI-generated text.
 *
 *   node scripts/ai/check_ai_language.cjs   (after tsc -p scripts/ai/tsconfig.check.json)
 *
 * Decision of 2026-12-06: AI text follows the interface language of the person who
 * triggered it. This proves, with no network and no key:
 *  - every prompt builder carries the language instruction for "ar" and "en", and English is the default;
 *  - the mocks write Arabic for "ar" and exactly the same English as before for "en";
 *  - the language never adds a provider call: "ar" and "en" make the same number of requests;
 *  - error mapping, the Arabic order-dependent option check and digit normalisation.
 */
const B = "../../.check-build";
const language = require(`${B}/ai/language.js`);
const { lessonAnalysisSystemPrompt, challengeSystemPrompt, ANALYSIS_SYSTEM_PROMPT } = require(`${B}/ai/prompts.js`);
const { analysisSystemPrompt, evidenceLimitNote } = require(`${B}/ai/analysis.js`);
const { companionSystemPrompt } = require(`${B}/ai/companion.js`);
const { bankSystemPrompt, createBankGenerator } = require(`${B}/ai/objective-bank.js`);
const { lessonContextSystemPrompt, resolveOpenAIConfig, createOpenAILessonContextGenerator } = require(`${B}/ai/lesson-context-openai.js`);
const { mockLessonAnalyzer } = require(`${B}/ai/mock-analyzer.js`);
const { mockChallengeGenerator } = require(`${B}/ai/challenge-mock.js`);
const { mockLearningAnalyst } = require(`${B}/ai/analysis-mock.js`);
const { mockCompanion } = require(`${B}/ai/companion-mock.js`);
const { mockLessonContextGenerator } = require(`${B}/ai/lesson-context-mock.js`);
const { createHttpAnalyzer } = require(`${B}/ai/http-analyzer.js`);
const { createHttpChallengeGenerator } = require(`${B}/ai/challenge-http.js`);
const { createLiveLearningAnalyst } = require(`${B}/ai/analysis-live.js`);
const { createLiveCompanion } = require(`${B}/ai/companion-live.js`);
const { aiErrorMessage } = require(`${B}/ai/error-text.js`);
const { AiAnalysisError } = require(`${B}/ai/types.js`);
const { describeContext } = require(`${B}/education/context.js`);
const { buildAnalysisFacts } = require(`${B}/learning/analysis.js`);

const failures = [];
let passed = 0;
const check = (condition, message) => {
  if (condition) passed += 1;
  else failures.push(message);
};

const ARABIC = /[؀-ۿ]/;
const AR_RULE = "write every sentence meant for people in Arabic";
const EN_RULE = "write every sentence meant for people in English";
const arabicShare = (value) => {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  const letters = text.match(/[A-Za-z؀-ۿ]/g) ?? [];
  return letters.length ? letters.filter((letter) => ARABIC.test(letter)).length / letters.length : 0;
};

// ---------------------------------------------------------------- the language rule itself
check(language.DEFAULT_OUTPUT_LOCALE === "en", "the default output language must be English");
check(language.outputLanguageInstruction() === language.outputLanguageInstruction("en"), "the instruction must default to English");
check(language.outputLanguageInstruction("ar").includes(AR_RULE), "the Arabic instruction must ask for Arabic");
check(language.outputLanguageInstruction("ar").includes("Western digits"), "the Arabic instruction must ask for Western digits");
check(language.outputLanguageInstruction("ar").includes('"True" and "False"'), "the Arabic instruction must keep True/False in English");
check(language.outputLanguageInstruction("en", { lessonQuotes: true }).includes("do not translate quotes"), "the quote rule must be added on request");
check(language.outputLocale("ar") === "ar" && language.outputLocale("fr") === "en" && language.outputLocale(undefined) === "en", "unknown locales must fall back to English");

// ---------------------------------------------------------------- every prompt builder
const builders = [
  ["lesson analysis", (locale) => (locale ? lessonAnalysisSystemPrompt(locale) : lessonAnalysisSystemPrompt())],
  ["challenge", (locale) => (locale ? challengeSystemPrompt(null, locale) : challengeSystemPrompt(null))],
  ["learning analyst", (locale) => (locale ? analysisSystemPrompt(null, locale) : analysisSystemPrompt(null))],
  ["companion", (locale) => (locale ? companionSystemPrompt(null, locale) : companionSystemPrompt(null))],
  ["practice bank", (locale) => (locale ? bankSystemPrompt(null, locale) : bankSystemPrompt(null))],
  ["lesson context", (locale) => (locale ? lessonContextSystemPrompt(locale) : lessonContextSystemPrompt())],
];
for (const [name, build] of builders) {
  const ar = build("ar");
  const en = build("en");
  check(ar.includes(AR_RULE) && !ar.includes(EN_RULE), `${name} prompt must carry the Arabic instruction for "ar"`);
  check(en.includes(EN_RULE) && !en.includes(AR_RULE), `${name} prompt must carry the English instruction for "en"`);
  check(build() === en, `${name} prompt must default to English`);
  check(ar.replace(language.outputLanguageInstruction("ar"), "") === en.replace(language.outputLanguageInstruction("en"), ""),
    `${name} prompt must differ only in the language line (schema and rules unchanged)`);
}
check(ANALYSIS_SYSTEM_PROMPT === lessonAnalysisSystemPrompt("en"), "the exported analysis prompt must stay the English one");
check(evidenceLimitNote("thin") === evidenceLimitNote("thin", "en") && ARABIC.test(evidenceLimitNote("thin", "ar")), "evidence notes must default to English and exist in Arabic");
check(describeContext({ gradeLevel: 6, subject: "Mathematics", curriculum: null }) === "Grade 6 · Mathematics", "the English context label must be unchanged");
check(describeContext({ gradeLevel: 6, subject: "Mathematics", curriculum: null }, "ar") === "الصف 6 · Mathematics", "the Arabic context label must keep Western digits and the typed subject");

// ---------------------------------------------------------------- helpers
check(language.toLatinDigits("٤٥٪ من ١٢ و۷") === "45٪ من 12 و7", "Arabic-Indic and Persian digits must become 0-9");
check(language.toLatinDigits("45% of 12") === "45% of 12", "Western digits must be left alone");

// Lesson material keeps its own language (decision revised 2026-12-06): the language is read from the lesson text.
check(language.contentLanguage("الكسور المركبة", "نتعلم في هذا الدرس جمع الكسور") === "ar", "an Arabic lesson must be detected as Arabic");
check(language.contentLanguage("Chemical bonds", "Ionic bonds transfer electrons; covalent bonds share them.") === "en", "an English lesson must be detected as English");
check(language.contentLanguage("حل المعادلة 2x + 3 = 7") === "ar", "an Arabic lesson with a formula must stay Arabic (symbols and digits count for neither)");
check(language.contentLanguage("Photosynthesis", "Plants make food from light. (البناء الضوئي)") === "en", "an English lesson with a few Arabic words must stay English");
check(language.contentLanguage("", null, undefined) === "en", "empty text must fall back to English");
check(language.contentLanguage("12 + 5 = 17") === "en", "text with no letters must fall back to English");
check(language.contentLanguage("Fractions", "درس الكسور: جمع الكسور ذات المقامات المختلفة وطرحها") === "ar", "an Arabic lesson with an English title must be Arabic");
for (const option of ["جميع ما سبق", "كلاهما", "لا شيء مما سبق", "كل الإجابات صحيحة"]) {
  check(language.ARABIC_ORDER_DEPENDENT_OPTION.test(option), `"${option}" must count as order-dependent`);
}
check(!language.ARABIC_ORDER_DEPENDENT_OPTION.test("الكسر 2/4"), "an ordinary Arabic option must not count as order-dependent");

const timeout = new AiAnalysisError("The AI took too long to respond. Nothing was saved.", "timeout");
check(aiErrorMessage(timeout, "en", "fallback") === timeout.message, "English must keep the provider error text");
check(ARABIC.test(aiErrorMessage(timeout, "ar", "fallback")), "Arabic must replace the provider error text");
check(aiErrorMessage(new Error("boom"), "en", "fallback") === "fallback", "an unknown error must show the given fallback");

// ---------------------------------------------------------------- fixtures
const LESSON = "A fraction describes equal parts of a whole. The denominator tells us how many equal parts the whole is split into. " +
  "The numerator tells us how many of those parts we have. Two fractions are equivalent when they name the same amount, " +
  "for example 1/2 and 2/4. We can simplify a fraction by dividing the numerator and the denominator by a common factor. " +
  "To compare fractions with the same denominator, compare the numerators.";
const OBJ_A = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const OBJ_B = "3f2504e0-4f89-41d3-9a0c-0305e82c3302";
const analysisInput = { lessonId: "lesson-1", title: "Fractions", learningObjectiveHint: "", content: LESSON };
const challengeInput = {
  title: "Fractions",
  content: LESSON,
  objectives: [
    { id: OBJ_A, statement: "Recognise equivalent fractions.", skills: ["equivalent fractions"] },
    { id: OBJ_B, statement: "Simplify a fraction using a common factor.", skills: ["simplifying"] },
  ],
};
const facts = buildAnalysisFacts({
  classroom: { id: "class-1", name: "Grade 6 Maths" },
  lessons: [{ id: "lesson-1", title: "Fractions" }],
  objectives: challengeInput.objectives.map(({ id, statement }) => ({ id, statement })),
  questions: [{ id: "q1", objectiveId: OBJ_A, options: ["2/4", "1/3", "3/5", "2/5"], prompt: "Equivalent to 1/2?" }],
  answers: ["s1", "s2", "s3"].map((studentId, index) => ({
    questionId: "q1", objectiveId: OBJ_A, choiceIndex: index === 0 ? 1 : 0, correctIndex: 0, isCorrect: index !== 0,
    options: ["2/4", "1/3", "3/5", "2/5"], studentId, submittedAt: "",
  })),
  students: [{ id: "s1", displayName: "A" }, { id: "s2", displayName: "B" }, { id: "s3", displayName: "C" }],
});
const companionInput = { lessonTitle: "Fractions", lessonContent: LESSON, objectives: ["Recognise equivalent fractions."], question: "What does the denominator tell us?" };
const SOURCE = {
  lessonId: "7e000000-0000-4000-8000-00000000c019", title: "Fractions", grade: 6, subject: "Mathematics", curriculum: null,
  learningObjectiveHint: "Recognise equivalent fractions", lessonContent: LESSON,
  objectives: [{ id: "obj-1", statement: "Recognise equivalent fractions", skills: ["equivalent fractions"] }],
};
const stable = (run) => JSON.stringify(run, (key, value) => (key === "durationMs" ? 0 : value));

(async () => {
  const realFetch = globalThis.fetch;
  let mockNetwork = 0;
  globalThis.fetch = async () => { mockNetwork += 1; throw new Error("network forbidden"); };
  try {
    // ------------------------------------------------------------ mocks: Arabic for "ar", English unchanged
    const mocks = [
      ["lesson analyzer", (locale) => mockLessonAnalyzer.analyze(locale ? { ...analysisInput, locale } : analysisInput), (run) => run.analysis],
      ["challenge generator", (locale) => mockChallengeGenerator.generate(locale ? { ...challengeInput, locale } : challengeInput), (run) => run.challenge.questions.map((q) => [q.prompt, q.explanation])],
      ["learning analyst", (locale) => (locale ? mockLearningAnalyst.analyse(facts, null, locale) : mockLearningAnalyst.analyse(facts)),
        // The mock's own sentences; objective statements, class names and ids are data and stay as written.
        (run) => [run.observations.summary.replace(/^[^:]*:/, ""), run.observations.difficultyRecommendation?.reason, run.observations.observations.map((o) => o.evidence)]],
      ["companion", (locale) => mockCompanion.answer(locale ? { ...companionInput, locale } : companionInput), (run) => [run.result.answer, run.result.nextStep]],
      ["lesson context", (locale) => (locale ? mockLessonContextGenerator.generate(SOURCE, locale) : mockLessonContextGenerator.generate(SOURCE)), (run) => [run.context.overview, run.context.expectedLevel, run.context.uncertainties]],
    ];
    for (const [name, call, written] of mocks) {
      const plain = await call();
      const english = await call("en");
      const arabic = await call("ar");
      check(stable(plain) === stable(english), `${name} mock: "en" must give exactly the default English output`);
      check(arabicShare(written(english)) === 0, `${name} mock: English output must contain no Arabic`);
      check(arabicShare(written(arabic)) > 0.5, `${name} mock: "ar" output must be mostly Arabic`);
    }
    const arChallenge = await mockChallengeGenerator.generate({ ...challengeInput, locale: "ar" });
    const enChallenge = await mockChallengeGenerator.generate(challengeInput);
    check(arChallenge.challenge.questions.length === enChallenge.challenge.questions.length, "Arabic challenge must have as many questions as English");
    check(arChallenge.challenge.questions.every((q, i) => q.objectiveId === enChallenge.challenge.questions[i].objectiveId && q.correctIndex === enChallenge.challenge.questions[i].correctIndex && q.kind === enChallenge.challenge.questions[i].kind),
      "Arabic challenge must keep objectives, kinds and answer keys");
    check(arChallenge.challenge.questions.filter((q) => q.kind === "true_false").every((q) => q.options[0] === "True" && q.options[1] === "False"),
      "true/false options must stay exactly True/False in Arabic");
    const arCompanion = await mockCompanion.answer({ ...companionInput, locale: "ar" });
    check(arCompanion.result.groundedIn.every((quote) => LESSON.includes(quote)), "Arabic companion answers must quote the lesson verbatim");
    const arQuestion = await mockCompanion.answer({ ...companionInput, question: "ماذا يخبرنا المقام؟", lessonContent: "المقام يخبرنا بعدد الأجزاء المتساوية التي يُقسم إليها الكل. البسط يخبرنا بعدد الأجزاء التي لدينا.", locale: "ar" });
    check(!arQuestion.result.refused && arabicShare(arQuestion.result.answer) > 0.5, "the Arabic companion must answer an Arabic question about an Arabic lesson");
    check(mockNetwork === 0, "the mocks must make no network call in either language");

    // ------------------------------------------------------------ live adapters: the language adds no request
    const chatCounts = async (make, run) => {
      const counts = {};
      for (const locale of ["en", "ar"]) {
        const calls = [];
        const adapter = make(async (system, user) => { calls.push({ system, user }); return "{}"; });
        try { await run(adapter, locale); } catch { /* invalid output twice is the expected ending */ }
        counts[locale] = calls;
      }
      return counts;
    };
    const analyst = await chatCounts(
      (chat) => createLiveLearningAnalyst({ id: "t", label: "t", model: "t", chat }),
      (adapter, locale) => adapter.analyse(facts, null, locale),
    );
    check(analyst.en.length === 2 && analyst.ar.length === 2, `live analyst must make initial + repair calls only (en ${analyst.en.length}, ar ${analyst.ar.length})`);
    check(analyst.ar.every((call) => call.system.includes(AR_RULE)) && analyst.en.every((call) => call.system.includes(EN_RULE)), "live analyst must send the language instruction on every attempt");
    const companion = await chatCounts(
      (chat) => createLiveCompanion({ id: "t", label: "t", model: "t", chat }),
      (adapter, locale) => adapter.answer({ ...companionInput, locale }),
    );
    check(companion.en.length === companion.ar.length && companion.en.length > 0, `live companion must make the same number of calls in both languages (en ${companion.en.length}, ar ${companion.ar.length})`);
    check(companion.ar.every((call) => call.system.includes(AR_RULE)), "live companion must send the Arabic instruction");

    const bankCalls = { en: [], ar: [] };
    for (const locale of ["en", "ar"]) {
      const generator = createBankGenerator({ baseUrl: "https://example.invalid/v1", apiKey: "test", model: "t", complete: async (_config, messages) => { bankCalls[locale].push(messages); return "{}"; } });
      try { await generator.generate({ lessonTitle: "Fractions", lessonContent: LESSON, objective: { id: OBJ_A, statement: "Recognise equivalent fractions." }, misconceptions: [], avoidPrompts: [], locale }); } catch { /* expected */ }
    }
    check(bankCalls.en.length === 2 && bankCalls.ar.length === 2, `bank generator must make one request plus one retry in both languages (en ${bankCalls.en.length}, ar ${bankCalls.ar.length})`);
    check(bankCalls.ar.every((messages) => messages[0].content.includes(AR_RULE)), "bank generator must send the Arabic instruction");

    // HTTP adapters, counted at fetch.
    const fetchCounts = async (respond, run) => {
      const counts = {};
      for (const locale of ["en", "ar"]) {
        const bodies = [];
        globalThis.fetch = async (_url, init) => { bodies.push(String(init && init.body)); return respond(); };
        try { await run(locale); } catch { /* invalid output is the expected ending */ }
        counts[locale] = bodies;
      }
      globalThis.fetch = async () => { mockNetwork += 1; throw new Error("network forbidden"); };
      return counts;
    };
    const chatJson = () => new Response(JSON.stringify({ choices: [{ message: { content: "{}" } }] }), { status: 200, headers: { "content-type": "application/json" } });
    const httpConfig = { baseUrl: "https://example.invalid/v1", apiKey: "test-key", model: "test-model" };
    const analyzer = await fetchCounts(chatJson, (locale) => createHttpAnalyzer(httpConfig).analyze({ ...analysisInput, locale }));
    check(analyzer.en.length === 2 && analyzer.ar.length === 2, `HTTP analyzer must make initial + repair requests only (en ${analyzer.en.length}, ar ${analyzer.ar.length})`);
    check(analyzer.ar.every((body) => body.includes(AR_RULE)), "HTTP analyzer must send the Arabic instruction");
    const challenge = await fetchCounts(chatJson, (locale) => createHttpChallengeGenerator(httpConfig).generate({ ...challengeInput, locale }));
    check(challenge.en.length === challenge.ar.length && challenge.en.length > 0, `HTTP challenge generator must make the same number of requests in both languages (en ${challenge.en.length}, ar ${challenge.ar.length})`);
    check(challenge.ar.every((body) => !body.includes('"role":"system"') || body.includes(AR_RULE)), "HTTP challenge generator must send the Arabic instruction in every system message");
    const responsesJson = () => new Response(JSON.stringify({
      id: "resp_test", object: "response", status: "completed", model: "gpt-test",
      output: [{ type: "message", id: "m", status: "completed", role: "assistant", content: [{ type: "output_text", text: "not json", annotations: [] }] }],
    }), { status: 200, headers: { "content-type": "application/json" } });
    const contextConfig = resolveOpenAIConfig({ AI_PROVIDER: "openai", OPENAI_API_KEY: "sk-test-0123456789", OPENAI_MODEL: "gpt-test", OPENAI_BASE_URL: "https://api.openai.com/v1" });
    const context = await fetchCounts(responsesJson, (locale) => createOpenAILessonContextGenerator(contextConfig).generate(SOURCE, locale));
    check(context.en.length === context.ar.length && context.en.length > 0, `OpenAI lesson context must make the same number of requests in both languages (en ${context.en.length}, ar ${context.ar.length})`);
    check(context.ar.every((body) => body.includes(AR_RULE)) && context.en.every((body) => body.includes(EN_RULE)), "OpenAI lesson context must send the language instruction");
  } finally {
    globalThis.fetch = realFetch;
  }

  if (failures.length) {
    console.log("FAILED");
    for (const failure of failures) console.log(" -", failure);
    process.exit(1);
  }
  console.log(`PASSED: ${passed} AI output-language checks (prompt instruction per builder, English default, Arabic mocks, unchanged English, no extra provider calls)`);
})().catch((error) => {
  console.log("FAILED");
  console.log(" -", error && error.stack ? error.stack : error);
  process.exit(1);
});
