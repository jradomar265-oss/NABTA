import { Alert, Badge, Card } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import Link from "next/link";

import { setClassroomShopEnabled } from "@/app/actions/economy";

export function ClassroomShopSettingsPanel({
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
  return (
    <Card className="mt-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-mint-100 text-forest-800" aria-hidden="true">
            <Icon name="layers" size={20} />
          </span>
          <div>
            <h2 className="text-lg font-semibold text-ink">Classroom shop</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-muted">
              Control whether students in this classroom can open the shop. The setting is off by default.
              Turning it on does not add items, prices, purchases or Wallet XP.
            </p>
          </div>
        </div>
        <Badge tone={shopEnabled ? "lime" : "neutral"}>{shopEnabled ? "Shop on" : "Shop off"}</Badge>
      </div>

      <div className="mt-4">
        {unavailable ? (
          <>
            <Alert tone="error" title="Shop setting could not be loaded">
              The classroom setting is temporarily unavailable. Nothing has been changed.
            </Alert>
            {retryHref ? (
              <Link
                aria-label="Try loading the classroom shop setting again"
                className="mt-2 inline-flex min-h-11 items-center text-xs font-semibold text-plant-700 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plant-600"
                href={retryHref}
              >
                Try again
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
                I understand this changes the classroom shop setting only. It does not fund wallets,
                create a catalogue, make a purchase or award XP.
              </span>
            </label>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <PendingSubmitButton
                className={shopEnabled ? "nb-btn nb-btn-light !min-h-11" : "nb-btn !min-h-11"}
                pendingLabel="Saving…"
              >
                {shopEnabled ? "Disable shop" : "Enable shop"}
              </PendingSubmitButton>
              <span className="text-xs text-ink-muted">
                {shopEnabled ? "The classroom setting will be saved as disabled." : "The classroom setting will be saved as enabled."}
              </span>
            </div>
          </form>
        )}
      </div>
    </Card>
  );
}
