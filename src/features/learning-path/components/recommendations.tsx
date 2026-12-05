import { refreshStudentRecommendations, startLearningRecommendation } from "@/app/actions/learning-improvement";
import { Badge, Button, Card, buttonClasses } from "@/components/ui";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import { Icon } from "@/components/ui/icon";
import {
  activityKindLabel,
  recommendationPresentation,
} from "@/lib/learning/recommendation-view";
import type { StudentLearningRecommendation } from "@/lib/server/learning/improvement";

function RecommendationCard({ recommendation }: { recommendation: StudentLearningRecommendation }) {
  const presentation = recommendationPresentation(recommendation.status);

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
              {recommendation.statement || "A skill worth revisiting"}
            </h3>
          </div>
        </div>
        <Badge tone={presentation.statusTone}>{presentation.statusLabel}</Badge>
      </div>

      <p className="mt-3 text-sm leading-6 text-ink-muted">{presentation.description}</p>
      {recommendation.rationale ? (
        <p className="mt-1 text-sm leading-6 text-ink-soft">{recommendation.rationale}</p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-muted px-3.5 py-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-ink-muted">Try next</p>
          <p className="mt-0.5 truncate text-sm font-semibold text-ink">
            {recommendation.activityTitle ?? activityKindLabel(recommendation.activityKind)}
          </p>
          <p className="text-xs text-ink-muted">{activityKindLabel(recommendation.activityKind)}</p>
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
            Finished
          </span>
        )}
      </div>

      {!presentation.isComplete ? (
        <p className="mt-3 text-xs leading-5 text-ink-muted">
          {recommendation.limitations[0] ?? "This is guidance to try another activity, not a label."}
        </p>
      ) : null}
    </Card>
  );
}

export function StudentRecommendations({
  recommendations,
  error,
}: {
  recommendations: StudentLearningRecommendation[];
  error?: string;
}) {
  return (
    <section aria-labelledby="practice-suggestions" className="rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-lg font-semibold text-ink" id="practice-suggestions">Practice for you</h2>
      {error ? (
        <p className="mt-2 text-sm leading-6 text-ink-muted">
          Practice suggestions are not available right now. Your lessons and progress are still here.
        </p>
      ) : recommendations.length === 0 ? (
        <p className="mt-2 text-sm leading-6 text-ink-muted">No extra practice is needed right now.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {recommendations.map((recommendation) => (
            <RecommendationCard key={recommendation.id} recommendation={recommendation} />
          ))}
        </ul>
      )}
      <form action={refreshStudentRecommendations} className="mt-4">
        <PendingSubmitButton className={buttonClasses("secondary", "sm", "rounded-full")} pendingLabel="Checking…">
          Check for new practice
        </PendingSubmitButton>
      </form>
    </section>
  );
}
