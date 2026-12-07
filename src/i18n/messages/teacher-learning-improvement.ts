import { defineMessages } from "../define";

/**
 * Errors from the learning-improvement actions (src/app/actions/learning-improvement.ts).
 * Students see these on their dashboard, so the Arabic speaks to the student.
 */
export const teacherLearningImprovement = defineMessages({
  en: {
    refreshFailed: "Recommendations could not be refreshed.",
    suggestionsRefreshFailed: "Practice suggestions could not be refreshed.",
    notFound: "That practice suggestion could not be found.",
    noLongerAvailable: "That practice suggestion is no longer available.",
    notInLessons: "That practice is not available in your lessons right now.",
    notAvailable: "That practice is not available right now.",
    couldNotOpen: "That practice could not be opened.",
    couldNotStart: "That practice could not be started.",
  },
  ar: {
    refreshFailed: "تعذّر تحديث التوصيات.",
    suggestionsRefreshFailed: "تعذّر تحديث اقتراحات التدريب.",
    notFound: "تعذّر العثور على اقتراح التدريب هذا.",
    noLongerAvailable: "اقتراح التدريب هذا لم يعد متاحًا.",
    notInLessons: "هذا التدريب غير متاح في دروسك الآن.",
    notAvailable: "هذا التدريب غير متاح الآن.",
    couldNotOpen: "تعذّر فتح هذا التدريب.",
    couldNotStart: "تعذّر بدء هذا التدريب.",
  },
});
