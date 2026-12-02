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
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-forest-700/70">
              {presentation.eyebrow}
            </p>
            <h3 className="mt-1 text-[17px] font-extrabold leading-snug tracking-[-0.02em] text-ink">
              {recommendation.statement || "A skill worth revisiting"}
            </h3>
          </div>
        </div>
        <Badge tone={presentation.statusTone}>{presentation.statusLabel}</Badge>
      </div>

      <p className="mt-3 text-[13px] leading-6 text-ink-muted">{presentation.description}</p>
      {recommendation.rationale ? (
        <p className="mt-1 text-[13px] leading-6 text-ink-soft">{recommendation.rationale}</p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-muted px-3.5 py-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-muted">Try next</p>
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
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-forest-700">
            <Icon name="check" size={16} />
            Finished
          </span>
        )}
      </div>

      {!presentation.isComplete ? (
        <p className="mt-3 text-[11px] leading-5 text-ink-muted">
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
    <section aria-labelledby="practice-suggestions" className="mt-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-forest-700/70">
            Personal practice
          </p>
          <h2 className="mt-1 text-base font-extrabold tracking-[-0.02em]" id="practice-suggestions">
            A little more practice
          </h2>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <form action={refreshStudentRecommendations}>
            <PendingSubmitButton
              className={buttonClasses("secondary", "sm", "rounded-full")}
              pendingLabel="Refreshing…"
              title="Refresh practice suggestions from your latest saved evidence"
            >
              Refresh suggestions
            </PendingSubmitButton>
          </form>
          <span className="text-[11px] text-ink-muted">Based on saved evidence</span>
        </div>
      </div>

      {error ? (
        <Card className="mt-3 p-5">
          <p className="text-sm leading-6 text-ink-muted">
            Practice suggestions are not available right now. Your lessons and progress are still here.
          </p>
        </Card>
      ) : recommendations.length === 0 ? (
        <Card className="mt-3 p-5">
          <p className="text-sm leading-6 text-ink-muted">
            No extra practice is needed right now. Keep exploring your lessons.
          </p>
        </Card>
      ) : (
        <ul className="mt-3 space-y-3">
          {recommendations.map((recommendation) => (
            <RecommendationCard key={recommendation.id} recommendation={recommendation} />
          ))}
        </ul>
      )}
    </section>
  );
}
