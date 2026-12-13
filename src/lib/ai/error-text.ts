import { pickLanguage, type Bilingual, type Locale } from "./language";
import { AiAnalysisError } from "./types";

/**
 * Teacher- and student-facing wording for AI failures, in the interface language.
 *
 * `AiAnalysisError.message` is written in English at the place the failure happens and is
 * also what the audit trail stores. For the English interface it is shown unchanged. For
 * Arabic, the stable `detail` code (never the English sentence) chooses an Arabic message
 * with the same meaning, so nothing is promised that the English did not say.
 */

const AR = {
  timeout: "استغرق مزوّد الذكاء الاصطناعي وقتًا أطول من المسموح. حاول مرة أخرى.",
  network: "تعذّر الوصول إلى مزوّد الذكاء الاصطناعي. تحقّق من الاتصال بالشبكة، ثم حاول مرة أخرى.",
  empty: "أعاد مزوّد الذكاء الاصطناعي ردًّا فارغًا، ولم يُحفظ شيء. حاول مرة أخرى.",
  credentials: "رفض مزوّد الذكاء الاصطناعي بيانات الاعتماد. اطلب من مسؤول المنصة مراجعة مفتاح الواجهة البرمجية المضبوط على الخادم.",
  noCredit: "لا يوجد رصيد متبقٍّ في حساب الذكاء الاصطناعي، لذلك لم يُنشأ شيء. أضف رصيدًا إلى حساب المزوّد أو غيّر المزوّد؛ وعند حذف متغيرات الذكاء الاصطناعي يعمل التطبيق في الوضع التجريبي مع إظهار ذلك بوضوح.",
  rateLimit: "يحدّ مزوّد الذكاء الاصطناعي من عدد الطلبات الآن. انتظر قليلًا، ثم حاول مرة أخرى.",
  notFound: "لم يجد مزوّد الذكاء الاصطناعي النموذج أو العنوان المضبوط. اطلب من مسؤول المنصة مراجعة الإعدادات.",
  badRequest: "رفض مزوّد الذكاء الاصطناعي الطلب. التفاصيل المرفقة تذكر غالبًا الإعداد الخاطئ.",
  serverError: "حدث خطأ في خادم مزوّد الذكاء الاصطناعي. حاول مرة أخرى بعد قليل.",
  providerFailed: "تعذّر على مزوّد الذكاء الاصطناعي إكمال الطلب، ولم يُحفظ شيء.",
  invalidOutput: "لم يجتز ردّ الذكاء الاصطناعي الفحوص المطلوبة، ولم يُحفظ شيء. حاول مرة أخرى.",
  tooShort: "نص الدرس قصير جدًّا. أضف فقرة قصيرة على الأقل، ثم حاول مرة أخرى.",
  noObjectives: "اعتمد هدف تعلّم واحدًا على الأقل أولًا، فكل سؤال في التحدي يجب أن يرتبط بهدف.",
  unsupportedTopic: "المولّد التجريبي لا يفهم إلا دروس الكسور. اضبط مزوّد ذكاء اصطناعي فعليًّا لإنشاء تحديات في موضوعات أخرى.",
  coverage: "لا يستطيع المولّد التجريبي كتابة سؤال لكل هدف معتمد. اضبط مزوّد ذكاء اصطناعي فعليًّا، أو اعتمد أهدافًا أقل.",
  difficultyMix: "مزيج الصعوبة المعتمد لا يناسب عدد الأسئلة هذا.",
  mockInvalid: "لم يجتز الناتج التجريبي الفحص، ولم يُحفظ شيء.",
  configuration: "إعدادات مزوّد الذكاء الاصطناعي على الخادم غير مكتملة أو غير صحيحة، ولم يُحفظ شيء. اطلب من مسؤول المنصة مراجعتها.",
  refused: "رفض النموذج إنشاء سياق لهذا الدرس.",
  tokenLimit: "توقّف النموذج قبل أن ينتهي لأنه بلغ حدّ طول الرد. حاول مرة أخرى، أو اختصر مواد الدرس.",
  contentFilter: "حجب مرشّح المحتوى ردّ النموذج. راجع مواد الدرس قبل المحاولة مرة أخرى.",
  incomplete: "توقّف النموذج قبل أن يُكمل سياق الدرس. حاول مرة أخرى.",
  invalidSource: "مواد الدرس اللازمة لهذا السياق ناقصة أو غير صالحة، ولم يُحفظ شيء.",
  agentProvider: "يحتاج وكيل المتابعة إلى مزوّد متوافق مع OpenAI.",
  generic: "تعذّر إكمال طلب الذكاء الاصطناعي، ولم يُحفظ شيء. حاول مرة أخرى.",
};

function arabicFor(error: AiAnalysisError): string {
  const detail = error.detail ?? "";
  const message = error.message;
  if (/^timeout|^openai:timeout/.test(detail)) return AR.timeout;
  if (/^network|^openai:network/.test(detail)) return AR.network;
  if (/^empty/.test(detail)) return AR.empty;
  if (/^http-(401|403)|^openai:authentication/.test(detail)) return AR.credentials;
  if (/^http-(402|429)/.test(detail)) return message.startsWith("The AI account has no remaining credit") ? AR.noCredit : AR.rateLimit;
  if (/^openai:rate-limit/.test(detail)) return AR.rateLimit;
  if (/^http-404|^openai:not-found/.test(detail)) return AR.notFound;
  if (/^http-400|^openai:invalid-request/.test(detail)) return AR.badRequest;
  if (/^http-5\d\d|^openai:server-error/.test(detail)) return AR.serverError;
  if (/^http-|^openai:(unexpected-status|error-response|failed)/.test(detail)) return AR.providerFailed;
  if (/^invalid-output/.test(detail)) return AR.invalidOutput;
  if (detail === "mock:content-too-short") return AR.tooShort;
  if (detail === "mock:no-objectives") return AR.noObjectives;
  if (detail === "mock:unsupported-topic") return AR.unsupportedTopic;
  if (detail === "mock:coverage-impossible") return AR.coverage;
  if (detail === "mock:invalid-difficulty-mix") return AR.difficultyMix;
  if (/^mock:invalid/.test(detail)) return AR.mockInvalid;
  if (detail === "openai:refusal") return AR.refused;
  if (detail === "openai:incomplete-max-output-tokens") return AR.tokenLimit;
  if (detail === "openai:incomplete-content-filter") return AR.contentFilter;
  if (detail === "openai:incomplete") return AR.incomplete;
  if (detail === "lesson-context:invalid-source") return AR.invalidSource;
  if (detail === "openai:response-interrupted" || detail === "openai:network") return AR.network;
  if (detail === "openai:response-too-large") return AR.invalidOutput;
  if (/^(config|provider|openai):/.test(detail)) return AR.configuration;
  if (message === "The follow-up agent needs an OpenAI-compatible provider.") return AR.agentProvider;
  return AR.generic;
}

/**
 * The message to show for a failed AI call. A non-AI error gets `fallback`, already in the
 * requested language (for example "The lesson could not be analysed. Nothing was saved.").
 */
export function aiErrorMessage(error: unknown, locale: Locale, fallback: string): string {
  if (!(error instanceof AiAnalysisError)) return fallback;
  return locale === "ar" ? arabicFor(error) : error.message;
}

/** Same as `aiErrorMessage`, with the fallback given in both languages. */
export function aiErrorText(error: unknown, locale: Locale, fallback: Bilingual<string>): string {
  return aiErrorMessage(error, locale, pickLanguage(fallback, locale));
}
