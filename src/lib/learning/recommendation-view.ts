export type RecommendationViewStatus = "active" | "shown" | "started" | "completed";

/**
 * Interface language. Kept local (same values as `Locale` in src/i18n/config.ts) because this
 * file is also compiled on its own by scripts/ai/tsconfig.check.json, whose rootDir is src/lib.
 */
export type RecommendationLocale = "en" | "ar";

export type RecommendationPresentation = {
  eyebrow: string;
  statusLabel: string;
  statusTone: "lime" | "turquoise" | "fresh" | "neutral";
  ctaLabel: string | null;
  canStart: boolean;
  isComplete: boolean;
  description: string;
};

type StateCopy = { statusLabel: string; ctaLabel: string | null; description: string };

const COPY: Record<RecommendationLocale, { eyebrow: string; states: Record<RecommendationViewStatus, StateCopy>; kinds: Record<"practice" | "challenge" | "follow_up" | "none", string> }> = {
  en: {
    eyebrow: "A little extra practice", // i18n-ignore (English half of a bilingual table)
    states: {
      active: {
        statusLabel: "Suggested for you", // i18n-ignore (English half of a bilingual table)
        ctaLabel: "Try this activity", // i18n-ignore (English half of a bilingual table)
        description: "A little more practice with this skill could help. This is guidance, not a label.", // i18n-ignore (English half of a bilingual table)
      },
      shown: {
        statusLabel: "Ready when you are", // i18n-ignore (English half of a bilingual table)
        ctaLabel: "Start practice", // i18n-ignore (English half of a bilingual table)
        description: "Take your time. This practice is here to help the idea settle.", // i18n-ignore (English half of a bilingual table)
      },
      started: {
        statusLabel: "In progress", // i18n-ignore (English half of a bilingual table)
        ctaLabel: "Continue practice", // i18n-ignore (English half of a bilingual table)
        description: "You have started this practice. Continue whenever you are ready.", // i18n-ignore (English half of a bilingual table)
      },
      completed: {
        statusLabel: "Practice complete", // i18n-ignore (English half of a bilingual table)
        ctaLabel: null,
        description: "Nice work finishing this practice. You can revisit the lesson any time.", // i18n-ignore (English half of a bilingual table)
      },
    },
    kinds: {
      practice: "Targeted practice", // i18n-ignore (English half of a bilingual table)
      challenge: "Lesson challenge", // i18n-ignore (English half of a bilingual table)
      follow_up: "Follow-up check", // i18n-ignore (English half of a bilingual table)
      none: "Learning activity", // i18n-ignore (English half of a bilingual table)
    },
  },
  ar: {
    eyebrow: "تدريب إضافي قصير",
    states: {
      active: {
        statusLabel: "مقترح لك",
        ctaLabel: "جرّب هذا النشاط",
        description: "قليل من التدريب الإضافي على هذه المهارة قد يفيدك. هذا توجيه، وليس حكمًا عليك.",
      },
      shown: {
        statusLabel: "جاهز متى أردت",
        ctaLabel: "ابدأ التدريب",
        description: "خذ وقتك. هذا التدريب موجود ليساعد الفكرة على الثبات.",
      },
      started: {
        statusLabel: "قيد التقدّم",
        ctaLabel: "أكمل التدريب",
        description: "بدأت هذا التدريب. أكمله متى كنت مستعدًا.",
      },
      completed: {
        statusLabel: "اكتمل التدريب",
        ctaLabel: null,
        description: "أحسنت بإنهاء هذا التدريب. يمكنك العودة إلى الدرس في أي وقت.",
      },
    },
    kinds: {
      practice: "تدريب موجّه",
      challenge: "تحدي الدرس",
      follow_up: "تحقق متابعة",
      none: "نشاط تعلّم",
    },
  },
};

const BEHAVIOUR: Record<RecommendationViewStatus, Pick<RecommendationPresentation, "statusTone" | "canStart" | "isComplete">> = {
  active: { statusTone: "lime", canStart: true, isComplete: false },
  shown: { statusTone: "turquoise", canStart: true, isComplete: false },
  started: { statusTone: "fresh", canStart: true, isComplete: false },
  completed: { statusTone: "neutral", canStart: false, isComplete: true },
};

/**
 * Student-facing copy for a recommendation. Kept pure so the language and
 * lifecycle presentation can be tested without rendering the page.
 */
export function recommendationPresentation(status: RecommendationViewStatus, locale: RecommendationLocale = "en"): RecommendationPresentation {
  const copy = COPY[locale];
  const state = copy.states[status];
  return {
    eyebrow: copy.eyebrow,
    statusLabel: state.statusLabel,
    statusTone: BEHAVIOUR[status].statusTone,
    ctaLabel: state.ctaLabel,
    canStart: BEHAVIOUR[status].canStart,
    isComplete: BEHAVIOUR[status].isComplete,
    description: state.description,
  };
}

export function activityKindLabel(kind: "practice" | "challenge" | "follow_up" | null, locale: RecommendationLocale = "en"): string {
  return COPY[locale].kinds[kind ?? "none"];
}
