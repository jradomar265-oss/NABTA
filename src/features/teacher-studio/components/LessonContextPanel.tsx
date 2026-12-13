import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import { approveLessonContext, generateLessonContext } from "@/app/actions/lesson-context";
import type { Messages } from "@/i18n/define";
import type { Formatter } from "@/i18n/format";
import { teacherStudioContext } from "@/i18n/messages/teacher-studio-context";
import { getI18n } from "@/i18n/server";
import type { LessonContextV1 } from "@/lib/ai";

type ContextMessages = Messages<typeof teacherStudioContext.en>;

/**
 * Private AI lesson context — teacher review surface.
 *
 * Layer A is internal planning data: it is never rendered for students and is not
 * part of the lesson content they read. The panel only displays validated versions
 * that were stored by the server action; it never fetches private data from the
 * client and it does not generate content itself.
 *
 * Versions are immutable: approving a draft supersedes the previously approved
 * version, and superseded versions stay visible as read-only history.
 */

export type LessonContextStatus = "draft" | "approved" | "superseded";

/** One stored context version mapped from `public.lesson_contexts`. */
export type LessonContextRow = {
  id: string;
  lessonId: string;
  version: number;
  status: LessonContextStatus;
  generationStatus: string;
  promptVersion: string | null;
  schemaVersion: string | null;
  provider: string | null;
  model: string | null;
  sourceHash: string | null;
  createdAt: string;
  approvedAt: string | null;
  context: LessonContextV1 | null;
};

/* ------------------------------------------------------------------ normalisation */

type LooseRecord = Record<string, unknown>;

type DefinitionView = { term: string; definition: string; source: string | null };
type OutcomeMappingView = { concept: string; outcome: string };

type NormalizedContext = {
  overview: string | null;
  keyConcepts: string[];
  definitions: DefinitionView[];
  skills: string[];
  learningObjectives: string[];
  expectedLevel: string | null;
  misconceptions: string[];
  assessableConcepts: string[];
  outcomeMappings: OutcomeMappingView[];
  uncertainties: string[];
  missingSourceNote: string | null;
};

const EMPTY_CONTEXT: NormalizedContext = {
  overview: null,
  keyConcepts: [],
  definitions: [],
  skills: [],
  learningObjectives: [],
  expectedLevel: null,
  misconceptions: [],
  assessableConcepts: [],
  outcomeMappings: [],
  uncertainties: [],
  missingSourceNote: null,
};

function asRecord(value: unknown): LooseRecord | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return value as LooseRecord;
}

function readString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length > 0 ? text : null;
}

function firstString(record: LooseRecord, keys: string[]): string | null {
  for (const key of keys) {
    const value = readString(record[key]);
    if (value) return value;
  }
  return null;
}

function readStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry === "string") {
      const text = entry.trim();
      if (text) out.push(text);
      continue;
    }
    const record = asRecord(entry);
    if (!record) continue;
    const text =
      firstString(record, ["label", "name", "statement", "concept", "text", "title"]) ??
      firstString(record, ["description", "note"]);
    if (text) out.push(text);
  }
  return out;
}

function readDefinitions(value: unknown): DefinitionView[] {
  if (!Array.isArray(value)) return [];
  const out: DefinitionView[] = [];
  for (const entry of value) {
    if (typeof entry === "string") {
      const definition = entry.trim();
      if (definition) out.push({ term: "", definition, source: null });
      continue;
    }
    const record = asRecord(entry);
    if (!record) continue;
    const term =
      firstString(record, ["term", "name", "label", "concept", "word"]) ?? "";
    const definition =
      firstString(record, ["definition", "meaning", "explanation", "description", "text"]) ?? "";
    if (!definition) continue;
    const source = firstString(record, ["source", "sourceTag", "citation", "evidence", "from"]);
    out.push({ term, definition, source });
  }
  return out;
}

function readOutcomeMappings(value: unknown): OutcomeMappingView[] {
  if (!Array.isArray(value)) return [];
  const out: OutcomeMappingView[] = [];
  for (const entry of value) {
    if (typeof entry === "string") {
      const concept = entry.trim();
      if (concept) out.push({ concept, outcome: "" });
      continue;
    }
    const record = asRecord(entry);
    if (!record) continue;
    const concept =
      firstString(record, ["concept", "conceptName", "skill", "name", "label", "statement"]) ?? "";
    const outcome =
      firstString(record, [
        "outcome",
        "outcomeCode",
        "objective",
        "objectiveStatement",
        "target",
        "mapsTo",
        "statement",
      ]) ?? "";
    if (!concept && !outcome) continue;
    out.push({ concept: concept || outcome, outcome: concept ? outcome : "" });
  }
  return out;
}

function normalizeContext(raw: LessonContextV1 | null): NormalizedContext {
  const record = asRecord(raw as unknown);
  if (!record) return EMPTY_CONTEXT;

  const expectedLevelValue = record.expectedLevel ?? record.expectedKnowledgeLevel ?? record.level;
  let expectedLevel: string | null = readString(expectedLevelValue);
  if (!expectedLevel) {
    const levelRecord = asRecord(expectedLevelValue);
    if (levelRecord) {
      const parts = [
        firstString(levelRecord, ["label", "level", "band"]),
        firstString(levelRecord, ["description", "rationale", "summary", "note"]),
      ].filter((part): part is string => Boolean(part));
      expectedLevel = parts.length > 0 ? parts.join(", ") : null;
    }
  }

  const uncertaintyList = Array.isArray(record.uncertainties)
    ? readStringList(record.uncertainties)
    : [];

  return {
    overview: firstString(record, ["overview", "summary", "description"]) ?? null,
    keyConcepts: readStringList(record.keyConcepts ?? record.coreConcepts ?? record.concepts),
    definitions: readDefinitions(record.definitions ?? record.factsAndDefinitions ?? record.facts),
    skills: readStringList(record.skills),
    learningObjectives: readStringList(
      record.learningObjectives ?? record.objectives ?? record.lessonObjectives ?? record.learningOutcomes,
    ),
    expectedLevel,
    misconceptions: readStringList(record.misconceptions ?? record.commonMisconceptions),
    assessableConcepts: readStringList(record.assessableConcepts ?? record.assessableIdeas),
    outcomeMappings: readOutcomeMappings(
      record.objectiveLinks ?? record.outcomeMappings ?? record.conceptOutcomeMappings ?? record.outcomes,
    ),
    uncertainties: uncertaintyList,
    missingSourceNote:
      firstString(record, ["missingSourceNote", "missingSource", "sourceGaps", "missingSources", "sourceGap"]) ??
      null,
  };
}

/* ------------------------------------------------------------------ helpers */

function sourceLabel(source: string | null, m: ContextMessages): string {
  if (source === "lesson") return m.source.lesson;
  if (source === "objective") return m.source.objective;
  if (source === "context") return m.source.context;
  return source ?? m.source.notRecorded;
}

function formatWhen(iso: string | null, fmt: Formatter): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return fmt.date(date, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const STATUS_STYLE: Record<LessonContextStatus, string> = {
  draft: "border-gold-300 bg-gold-50 text-gold-700",
  approved: "border-leaf-100 bg-leaf-50 text-forest-800",
  superseded: "border-line bg-surface-muted text-ink-muted",
};

function generationLabel(status: string, m: ContextMessages): string {
  if (status === "succeeded") return m.generation.succeeded;
  if (status === "failed") return m.generation.failed;
  if (status === "pending") return m.generation.pending;
  if (status === "running") return m.generation.running;
  return status;
}

function generationTone(status: string): string {
  if (status === "succeeded") return "border-leaf-100 bg-leaf-50 text-forest-800";
  if (status === "failed") return "border-danger-500/30 bg-danger-50 text-danger-700";
  return "border-gold-300 bg-gold-50 text-gold-700";
}

function canApprove(row: LessonContextRow): boolean {
  return row.status === "draft" && row.generationStatus === "succeeded";
}

function sortDescending(contexts: LessonContextRow[]): LessonContextRow[] {
  return [...contexts].sort((left, right) => right.version - left.version);
}

/* ------------------------------------------------------------------ atoms */

function StatusChip({ status, m }: { status: LessonContextStatus; m: ContextMessages }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[status] ?? STATUS_STYLE.superseded}`}
    >
      {m.status[status] ?? status}
    </span>
  );
}

function GenerationChip({ status, m }: { status: string; m: ContextMessages }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${generationTone(status)}`}
    >
      {generationLabel(status, m)}
    </span>
  );
}

function GenerateForm({
  lessonId,
  returnTo,
  label,
  primary,
}: {
  lessonId: string;
  returnTo: string;
  label: string;
  primary?: boolean;
}) {
  return (
    <form action={generateLessonContext}>
      <input name="lessonId" type="hidden" value={lessonId} />
      <input name="returnTo" type="hidden" value={returnTo} />
      <PendingSubmitButton
        className={
          primary
            ? "nb-btn nb-btn-lime press mt-3 min-h-11 w-full px-4 text-xs font-semibold sm:w-auto"
            : "nb-btn nb-btn-light press mt-3 min-h-11 w-full px-4 text-xs font-semibold sm:w-auto"
        }
      >
        {label}
      </PendingSubmitButton>
    </form>
  );
}

function ApproveForm({
  lessonId,
  contextId,
  returnTo,
  label,
}: {
  lessonId: string;
  contextId: string;
  returnTo: string;
  label: string;
}) {
  return (
    <form action={approveLessonContext}>
      <input name="lessonId" type="hidden" value={lessonId} />
      <input name="contextId" type="hidden" value={contextId} />
      <input name="returnTo" type="hidden" value={returnTo} />
      <PendingSubmitButton className="nb-btn nb-btn-lime press mt-3 min-h-11 w-full px-4 text-xs font-semibold sm:w-auto">
        {label}
      </PendingSubmitButton>
    </form>
  );
}

function ChipList({ items, empty }: { items: string[]; empty: string }) {
  if (items.length === 0) {
    return <p className="text-xs leading-5 text-ink-muted">{empty}</p>;
  }
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li
          className="inline-flex max-w-full items-center rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink-soft"
          key={item}
        >
          <span className="break-words">{item}</span>
        </li>
      ))}
    </ul>
  );
}

function BulletList({ items, empty }: { items: string[]; empty: string }) {
  if (items.length === 0) {
    return <p className="text-xs leading-5 text-ink-muted">{empty}</p>;
  }
  return (
    <ul className="list-disc space-y-1 ps-4 text-xs leading-5 text-ink-soft">
      {items.map((item) => (
        <li className="break-words" key={item}>
          {item}
        </li>
      ))}
    </ul>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0">
      <h4 className="t-micro">{title}</h4>
      <div className="mt-1.5">{children}</div>
    </section>
  );
}

function ProvenanceLine({ row, m, fmt }: { row: LessonContextRow; m: ContextMessages; fmt: Formatter }) {
  const created = formatWhen(row.createdAt, fmt);
  const approved = formatWhen(row.approvedAt, fmt);
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-ink-muted">
      {created ? <span>{fmt.fill(m.provenance.created, { when: created })}</span> : null}
      {approved ? <span>{fmt.fill(m.provenance.approved, { when: approved })}</span> : null}
      {row.promptVersion ? <span>{fmt.fill(m.provenance.prompt, { version: row.promptVersion })}</span> : null}
      {row.schemaVersion ? <span>{fmt.fill(m.provenance.schema, { version: row.schemaVersion })}</span> : null}
      {row.provider && row.provider !== "mock" ? (
        <span>
          {row.provider}
          {row.model ? ` (${row.model})` : ""}
        </span>
      ) : null}
      {row.sourceHash ? (
        <span className="font-mono" dir="ltr" title={row.sourceHash}>
          {fmt.fill(m.provenance.hash, { hash: row.sourceHash.slice(0, 10) })}
        </span>
      ) : null}
    </p>
  );
}

/* ------------------------------------------------------------------ panel */

export async function LessonContextPanel({
  lessonId,
  contexts,
  returnTo = "/teacher",
  providerHint,
}: {
  lessonId: string;
  contexts: LessonContextRow[];
  returnTo?: string;
  /** Server-resolved AI_PROVIDER label, used when no version exists yet. */
  providerHint?: string;
}) {
  const { m, fmt } = await getI18n(teacherStudioContext);
  const ordered = sortDescending(contexts);
  const latest = ordered[0] ?? null;
  const history = ordered.slice(1);
  const latestContext = latest ? normalizeContext(latest.context) : EMPTY_CONTEXT;

  const latestFailed = latest !== null && latest.generationStatus === "failed";
  const latestApprovable = latest !== null && canApprove(latest);
  const hasStructuredContext = latest !== null && latest.context !== null;

  return (
    <div className="nb-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="t-micro text-forest-700">{m.eyebrow}</p>
          <h3 className="mt-1 text-base font-semibold leading-snug text-forest-800">
            {m.title}
          </h3>
          <p className="mt-1 max-w-[62ch] text-xs leading-5 text-ink-soft">
            {m.intro}
          </p>
          <p className="mt-2 max-w-[62ch] rounded-lg bg-gold-50 px-3 py-2 text-xs font-semibold leading-5 text-gold-700">
            {m.warning}
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center rounded-full border border-leaf-100 bg-leaf-50 px-2.5 py-1 text-xs font-semibold text-forest-800">
          {m.badge}
        </span>
      </div>

      {latest === null ? (
        <div className="mt-4 rounded-xl border border-dashed border-line-strong bg-surface px-4 py-5">
          <p className="text-sm font-semibold text-forest-800">{m.emptyTitle}</p>
          <p className="mt-1 max-w-[60ch] text-xs leading-6 text-ink-soft">
            {m.emptyBody}
          </p>
          <GenerateForm
            label={m.generate}
            lessonId={lessonId}
            primary
            returnTo={returnTo}
          />
        </div>
      ) : (
        <>
          <div className="mt-4 rounded-xl border border-line bg-surface p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold tabular-nums text-forest-800">
                {fmt.fill(m.version, { n: fmt.number(latest.version) })}
              </span>
              <StatusChip m={m} status={latest.status} />
              <GenerationChip m={m} status={latest.generationStatus} />
              {latest.status === "approved" ? (
                <span className="text-xs font-semibold text-forest-800">{m.inUse}</span>
              ) : null}
            </div>

            {latest.status === "approved" ? (
              <p className="mt-2 rounded-lg bg-leaf-50 px-3 py-2 text-xs font-semibold leading-5 text-forest-800">
                {latest.approvedAt && formatWhen(latest.approvedAt, fmt) ? fmt.fill(m.approvedNoteAt, { when: formatWhen(latest.approvedAt, fmt) ?? "" }) : m.approvedNote}
              </p>
            ) : null}

            {latest.status === "superseded" ? (
              <p className="mt-2 rounded-lg bg-surface-muted px-3 py-2 text-xs font-semibold leading-5 text-ink-soft">
                {m.supersededNote}
              </p>
            ) : null}

            {latestFailed ? (
              <p className="mt-2 rounded-lg border border-danger-500/30 bg-danger-50 px-3 py-2 text-xs font-semibold leading-5 text-danger-700">
                {m.failedNote}
              </p>
            ) : null}

            <ProvenanceLine fmt={fmt} m={m} row={latest} />

            {latestApprovable ? (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <ApproveForm
                  contextId={latest.id}
                  label={fmt.fill(m.approveVersion, { n: fmt.number(latest.version) })}
                  lessonId={lessonId}
                  returnTo={returnTo}
                />
                <p className="max-w-[46ch] text-xs leading-5 text-ink-muted">
                  {m.approveHelp}
                </p>
              </div>
            ) : null}

            {latest.status === "draft" && latest.generationStatus !== "succeeded" ? (
              <p className="mt-2 text-xs leading-5 text-ink-muted">
                {m.onlySucceeded}
              </p>
            ) : null}

            {hasStructuredContext ? (
              <div className="mt-4 space-y-4 border-t border-line pt-4">
                <Section title={m.sections.overview}>
                  {latestContext.overview ? (
                    <p className="max-w-[78ch] text-xs leading-6 text-ink-soft">{latestContext.overview}</p>
                  ) : (
                    <p className="text-xs leading-5 text-ink-muted">{m.sections.noOverview}</p>
                  )}
                </Section>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Section title={m.sections.coreConcepts}>
                    <ChipList items={latestContext.keyConcepts} empty={m.sections.noCoreConcepts} />
                  </Section>
                  <Section title={m.sections.skills}>
                    <ChipList items={latestContext.skills} empty={m.sections.noSkills} />
                  </Section>
                </div>

                <Section title={m.sections.facts}>
                  {latestContext.definitions.length === 0 ? (
                    <p className="text-xs leading-5 text-ink-muted">{m.sections.noFacts}</p>
                  ) : (
                    <dl className="space-y-2.5">
                      {latestContext.definitions.map((definition, index) => (
                        <div
                          className="rounded-lg border border-line bg-surface-muted/60 px-3 py-2"
                          key={`${definition.term}-${index}`}
                        >
                          {definition.term ? (
                            <dt className="text-xs font-semibold text-forest-800">{definition.term}</dt>
                          ) : null}
                          <dd className="mt-0.5 text-xs leading-5 text-ink-soft">{definition.definition}</dd>
                          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-ink-muted">
                            <span>{m.sections.source}</span>
                            <span className="rounded border border-line bg-surface px-1.5 py-0.5 normal-case">
                              {sourceLabel(definition.source, m)}
                            </span>
                          </p>
                        </div>
                      ))}
                    </dl>
                  )}
                </Section>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Section title={m.sections.learningObjectives}>
                    {latestContext.learningObjectives.length === 0 ? (
                      <p className="text-xs leading-5 text-ink-muted">{m.sections.noLearningObjectives}</p>
                    ) : (
                      <ol className="list-decimal space-y-1 ps-4 text-xs leading-5 text-ink-soft">
                        {latestContext.learningObjectives.map((objective) => (
                          <li className="break-words" key={objective}>
                            {objective}
                          </li>
                        ))}
                      </ol>
                    )}
                  </Section>
                  <Section title={m.sections.expectedLevel}>
                    {latestContext.expectedLevel ? (
                      <p className="text-xs leading-6 text-ink-soft">{latestContext.expectedLevel}</p>
                    ) : (
                      <p className="text-xs leading-5 text-ink-muted">{m.sections.noExpectedLevel}</p>
                    )}
                  </Section>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Section title={m.sections.misconceptions}>
                    <BulletList
                      empty={m.sections.noMisconceptions}
                      items={latestContext.misconceptions}
                    />
                  </Section>
                  <Section title={m.sections.assessable}>
                    <ChipList
                      empty={m.sections.noAssessable}
                      items={latestContext.assessableConcepts}
                    />
                  </Section>
                </div>

                <Section title={m.sections.mappings}>
                  {latestContext.outcomeMappings.length === 0 ? (
                    <p className="text-xs leading-5 text-ink-muted">{m.sections.noMappings}</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {latestContext.outcomeMappings.map((mapping, index) => (
                        <li
                          className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-lg border border-line bg-surface px-3 py-2 text-xs leading-5"
                          key={`${mapping.concept}-${index}`}
                        >
                          <span className="font-semibold text-forest-800">{mapping.concept}</span>
                          {mapping.outcome ? (
                            <>
                              <span aria-hidden="true" className="text-ink-muted">
                                {m.sections.mappingArrow}
                              </span>
                              <span className="text-ink-soft">{mapping.outcome}</span>
                            </>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                <section className="rounded-xl border border-gold-300 bg-gold-50 p-3.5">
                  <h4 className="text-xs font-semibold text-gold-700">
                    {m.sections.uncertainties}
                  </h4>
                  {latestContext.missingSourceNote ? (
                    <p className="mt-1.5 text-xs font-semibold leading-5 text-gold-700">
                      {latestContext.missingSourceNote}
                    </p>
                  ) : null}
                  {latestContext.uncertainties.length > 0 ? (
                    <ul className="mt-1.5 list-disc space-y-1 ps-4 text-xs leading-5 text-gold-700">
                      {latestContext.uncertainties.map((uncertainty) => (
                        <li className="break-words" key={uncertainty}>
                          {uncertainty}
                        </li>
                      ))}
                    </ul>
                  ) : latestContext.missingSourceNote ? null : (
                    <p className="mt-1.5 text-xs leading-5 text-gold-700">
                      {m.sections.noUncertainties}
                    </p>
                  )}
                </section>
              </div>
            ) : (
              <p className="mt-3 rounded-lg bg-surface-muted px-3 py-2 text-xs leading-5 text-ink-soft">
                {m.noValidated}
              </p>
            )}

            <GenerateForm
              label={latest.context ? m.generateNewer : m.generateNew}
              lessonId={lessonId}
              returnTo={returnTo}
            />
          </div>

          {history.length > 0 ? (
            <section className="mt-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="t-micro">{m.history}</h4>
                <p className="text-xs font-semibold text-ink-muted">
                  {fmt.plural(m.historyCount, history.length)}
                </p>
              </div>
              <ul className="mt-2 space-y-2">
                {history.map((row) => (
                  <li className="rounded-xl border border-line bg-surface px-3 py-2.5" key={row.id}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold tabular-nums text-forest-800">
                        {fmt.fill(m.version, { n: fmt.number(row.version) })}
                      </span>
                      <StatusChip m={m} status={row.status} />
                      <GenerationChip m={m} status={row.generationStatus} />
                    </div>
                    <ProvenanceLine fmt={fmt} m={m} row={row} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
