export type RecommendationViewStatus = "active" | "shown" | "started" | "completed";

export type RecommendationPresentation = {
  eyebrow: string;
  statusLabel: string;
  statusTone: "lime" | "turquoise" | "fresh" | "neutral";
  ctaLabel: string | null;
  canStart: boolean;
  isComplete: boolean;
  description: string;
};

/**
 * Student-facing copy for a recommendation. Kept pure so the language and
 * lifecycle presentation can be tested without rendering the page.
 */
export function recommendationPresentation(status: RecommendationViewStatus): RecommendationPresentation {
  switch (status) {
    case "active":
      return {
        eyebrow: "A little extra practice",
        statusLabel: "Suggested for you",
        statusTone: "lime",
        ctaLabel: "Try this activity",
        canStart: true,
        isComplete: false,
        description: "A little more practice with this skill could help. This is guidance, not a label.",
      };
    case "shown":
      return {
        eyebrow: "A little extra practice",
        statusLabel: "Ready when you are",
        statusTone: "turquoise",
        ctaLabel: "Start practice",
        canStart: true,
        isComplete: false,
        description: "Take your time. This practice is here to help the idea settle.",
      };
    case "started":
      return {
        eyebrow: "A little extra practice",
        statusLabel: "In progress",
        statusTone: "fresh",
        ctaLabel: "Continue practice",
        canStart: true,
        isComplete: false,
        description: "You have started this practice. Continue whenever you are ready.",
      };
    case "completed":
      return {
        eyebrow: "A little extra practice",
        statusLabel: "Practice complete",
        statusTone: "neutral",
        ctaLabel: null,
        canStart: false,
        isComplete: true,
        description: "Nice work finishing this practice. You can revisit the lesson any time.",
      };
  }
}

export function activityKindLabel(kind: "practice" | "challenge" | "follow_up" | null): string {
  if (kind === "practice") return "Targeted practice";
  if (kind === "challenge") return "Lesson challenge";
  if (kind === "follow_up") return "Follow-up check";
  return "Learning activity";
}
