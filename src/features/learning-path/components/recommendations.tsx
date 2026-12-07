import { refreshStudentRecommendations, startLearningRecommendation } from "@/app/actions/learning-improvement";
import { Badge, Button, Card, buttonClasses } from "@/components/ui";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import { Icon } from "@/components/ui/icon";
import {
  activityKindLabel,
  recommendationPresentation,
} from "@/lib/learning/recommendation-view";
import type { StudentLearningRecommendation } from "@/lib/server/learning/improvement";
import { IMPROVEMENT_LIMITATION } from "@/lib/learning/improvement";
import type { Messages } from "@/i18n/define";
import type { Locale } from "@/i18n/config";
import { getI18n } from "@/i18n/server";
import { studentHome } from "@/i18n/messages/student-home";
import { localizeEvidence } from "@/features/teacher-analytics/evidence-text";

type Copy = Messages<typeof studentHome.en>["recommendations"];

function RecommendationCard({ recommendation, t, locale }: { recommendation: StudentLearningRecommendation; t: Copy; locale: Locale }) {
  const presentation = recommendationPresentation(recommendation.status, locale);
  const limitation = recommendation.limitations[0];

  return (
    <Card as="li" className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-lime-50 text-forest-800">
            <Icon name="spark" size={20} />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-forest-700/70">
              {presentation.eyebrow}
            </p>
            <h3 className="mt-1 text-lg font-semibold leading-snug text-ink">
              {recommendation.statement || t.fallbackStatement}
            </h3>
          </div>
        </div>
        <Badge tone={presentation.statusTone}>{presentation.statusLabel}</Badge>
      </div>

      <p className="mt-3 text-sm leading-6 text-ink-muted">{presentation.description}</p>
      {recommendation.rationale ? (
        <p className="mt-1 text-sm leading-6 text-ink-soft">{localizeEvidence(recommendation.rationale, locale)}</p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-muted px-3.5 py-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-ink-muted">{t.tryNext}</p>
          <p className="mt-0.5 truncate text-sm font-semibold text-ink">
            {recommendation.activityTitle ?? activityKindLabel(recommendation.activityKind, locale)}
          </p>
          <p className="text-xs text-ink-muted">{activityKindLabel(recommendation.activityKind, locale)}</p>
        </div>
        {presentation.canStart ? (
          <form action={startLearningRecommendation}>
            <input name="recommendationId" type="hidden" value={recommendation.id} />
            <Button className="min-h-11 shrink-0 rounded-full px-4" size="sm" type="submit" variant="lime">
              {presentation.ctaLabel}
            </Button>
          </form>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-forest-700">
            <Icon name="check" size={16} />
            {t.finished}
          </span>
        )}
      </div>

      {!presentation.isComplete ? (
        <p className="mt-3 text-xs leading-5 text-ink-muted">
          {limitation === IMPROVEMENT_LIMITATION ? t.limitation : (limitation ? localizeEvidence(limitation, locale) : t.guidance)}
        </p>
      ) : null}
    </Card>
  );
}

export async function StudentRecommendations({
  recommendations,
  error,
}: {
  recommendations: StudentLearningRecommendation[];
  error?: string;
}) {
  const { m, locale } = await getI18n(studentHome);
  const t = m.recommendations;
  return (
    <section aria-labelledby="practice-suggestions" className="rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-lg font-semibold text-ink" id="practice-suggestions">{t.title}</h2>
      {error ? (
        <p className="mt-2 text-sm leading-6 text-ink-muted">
          {t.unavailable}
        </p>
      ) : recommendations.length === 0 ? (
        <p className="mt-2 text-sm leading-6 text-ink-muted">{t.none}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {recommendations.map((recommendation) => (
            <RecommendationCard key={recommendation.id} locale={locale} recommendation={recommendation} t={t} />
          ))}
        </ul>
      )}
      <form action={refreshStudentRecommendations} className="mt-4">
        <PendingSubmitButton className={buttonClasses("secondary", "sm", "rounded-full")} pendingLabel={t.checking}>
          {t.refresh}
        </PendingSubmitButton>
      </form>
    </section>
  );
}
