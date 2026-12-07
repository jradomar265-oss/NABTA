import { Alert, Badge, Card } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import Link from "next/link";

import { setClassroomShopEnabled } from "@/app/actions/economy";
import { getI18n } from "@/i18n/server";
import { studentEconomy } from "@/i18n/messages/student-economy";

export async function ClassroomShopSettingsPanel({
  classroomId,
  retryHref,
  shopEnabled,
  unavailable,
}: {
  classroomId: string;
  retryHref?: string;
  shopEnabled: boolean;
  unavailable: boolean;
}) {
  const { m } = await getI18n(studentEconomy);
  const t = m.panel;
  return (
    <Card className="mt-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-mint-100 text-forest-800" aria-hidden="true">
            <Icon name="layers" size={20} />
          </span>
          <div>
            <h2 className="text-lg font-semibold text-ink">{t.title}</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-muted">
              {t.body}
            </p>
          </div>
        </div>
        <Badge tone={shopEnabled ? "lime" : "neutral"}>{shopEnabled ? t.on : t.off}</Badge>
      </div>

      <div className="mt-4">
        {unavailable ? (
          <>
            <Alert tone="error" title={t.unavailableTitle}>
              {t.unavailableBody}
            </Alert>
            {retryHref ? (
              <Link
                aria-label={t.retryLabel}
                className="mt-2 inline-flex min-h-11 items-center text-xs font-semibold text-plant-700 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plant-600"
                href={retryHref}
              >
                {t.retry}
              </Link>
            ) : null}
          </>
        ) : (
          <form action={setClassroomShopEnabled} className="rounded-lg bg-canvas p-4">
            <input name="classroomId" type="hidden" value={classroomId} />
            <input name="enabled" type="hidden" value={shopEnabled ? "false" : "true"} />
            <label className="flex items-start gap-3 text-sm leading-6 text-ink-muted">
              <input className="mt-0.5 size-4 rounded border-line" name="confirm" required type="checkbox" />
              <span>
                {t.confirm}
              </span>
            </label>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <PendingSubmitButton
                className={shopEnabled ? "nb-btn nb-btn-light !min-h-11" : "nb-btn !min-h-11"}
                pendingLabel={t.saving}
              >
                {shopEnabled ? t.disable : t.enable}
              </PendingSubmitButton>
              <span className="text-xs text-ink-muted">
                {shopEnabled ? t.willDisable : t.willEnable}
              </span>
            </div>
          </form>
        )}
      </div>
    </Card>
  );
}
