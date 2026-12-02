import { approveLessonContext, generateLessonContext } from "@/app/actions/lesson-context";
import type { LessonContextV1 } from "@/lib/ai";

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
      expectedLevel = parts.length > 0 ? parts.join(" — ") : null;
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

function sourceLabel(source: string | null): string {
  if (source === "lesson") return "Lesson text";
  if (source === "objective") return "Approved objective";
  if (source === "context") return "Classroom context";
  return source ?? "Not recorded";
}

function formatWhen(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const STATUS_STYLE: Record<LessonContextStatus, string> = {
  draft: "border-amber-300 bg-amber-50 text-amber-700",
  approved: "border-leaf-100 bg-leaf-50 text-forest-800",
  superseded: "border-line bg-surface-muted text-ink-muted",
};

const STATUS_LABEL: Record<LessonContextStatus, string> = {
  draft: "Draft",
  approved: "Approved",
  superseded: "Superseded",
};

function generationLabel(status: string): string {
  if (status === "succeeded") return "Generated";
  if (status === "failed") return "Generation failed";
  if (status === "pending") return "Generation pending";
  if (status === "running") return "Generating";
  return status;
}

function generationTone(status: string): string {
  if (status === "succeeded") return "border-leaf-100 bg-leaf-50 text-forest-800";
  if (status === "failed") return "border-danger-500/30 bg-danger-50 text-danger-700";
  return "border-amber-300 bg-amber-50 text-amber-700";
}

function canApprove(row: LessonContextRow): boolean {
  return row.status === "draft" && row.generationStatus === "succeeded";
}

function sortDescending(contexts: LessonContextRow[]): LessonContextRow[] {
  return [...contexts].sort((left, right) => right.version - left.version);
}

/* ------------------------------------------------------------------ atoms */

function StatusChip({ status }: { status: LessonContextStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.08em] ${STATUS_STYLE[status] ?? STATUS_STYLE.superseded}`}
    >
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

function GenerationChip({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${generationTone(status)}`}
    >
      {generationLabel(status)}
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
      <button
        className={
          primary
            ? "nb-btn nb-btn-lime press mt-3 min-h-11 w-full px-4 text-[12.5px] font-extrabold sm:w-auto"
            : "nb-btn nb-btn-light press mt-3 min-h-11 w-full px-4 text-[12px] font-extrabold sm:w-auto"
        }
        type="submit"
      >
        {label}
      </button>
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
      <button
        className="nb-btn nb-btn-lime press mt-3 min-h-11 w-full px-4 text-[12.5px] font-extrabold sm:w-auto"
        type="submit"
      >
        {label}
      </button>
    </form>
  );
}

function ChipList({ items, empty }: { items: string[]; empty: string }) {
  if (items.length === 0) {
    return <p className="text-[12px] leading-5 text-ink-muted">{empty}</p>;
  }
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li
          className="inline-flex max-w-full items-center rounded-full border border-line bg-white px-2.5 py-1 text-[11.5px] font-semibold text-ink-soft"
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
    return <p className="text-[12px] leading-5 text-ink-muted">{empty}</p>;
  }
  return (
    <ul className="list-disc space-y-1 pl-4 text-[12.5px] leading-5 text-ink-soft">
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

function ProvenanceLine({ row }: { row: LessonContextRow }) {
  const created = formatWhen(row.createdAt);
  const approved = formatWhen(row.approvedAt);
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] font-semibold text-ink-muted">
      {created ? <span>Created {created}</span> : null}
      {approved ? <span>Approved {approved}</span> : null}
      {row.promptVersion ? <span>Prompt v{row.promptVersion}</span> : null}
      {row.schemaVersion ? <span>Schema v{row.schemaVersion}</span> : null}
      {row.provider && row.provider !== "mock" ? (
        <span>
          {row.provider}
          {row.model ? ` · ${row.model}` : ""}
        </span>
      ) : null}
      {row.sourceHash ? (
        <span className="font-mono" title={row.sourceHash}>
          hash {row.sourceHash.slice(0, 10)}…
        </span>
      ) : null}
    </p>
  );
}

/* ------------------------------------------------------------------ panel */

export function LessonContextPanel({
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
          <p className="t-micro text-forest-700">Lesson intelligence</p>
          <h3 className="mt-1 text-[15px] font-extrabold leading-snug tracking-[-0.01em] text-forest-800">
            Private AI Lesson Context — Teacher Only
          </h3>
          <p className="mt-1 max-w-[62ch] text-[12px] leading-5 text-ink-soft">
            Internal planning notes for your eyes only. Students never see this, and it is not part of the
            lesson content they read.
          </p>
          <p className="mt-2 max-w-[62ch] rounded-lg bg-amber-50 px-3 py-2 text-[11.5px] font-semibold leading-5 text-amber-800">
            Generated by AI assistance. It is unverified planning material: review the uncertainties and approve deliberately.
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center rounded-full border border-leaf-100 bg-leaf-50 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.08em] text-forest-800">
          AI-assisted
        </span>
      </div>

      {latest === null ? (
        <div className="mt-4 rounded-xl border border-dashed border-line-strong bg-white px-4 py-5">
          <p className="text-sm font-bold text-forest-800">No private context generated yet</p>
          <p className="mt-1 max-w-[60ch] text-[12.5px] leading-6 text-ink-soft">
            Generate a structured internal context for this lesson. It stays in your teacher workspace,
            ships as a draft, and only becomes approved when you review it. Student pages never read it.
          </p>
          <GenerateForm
            label="Generate private lesson context"
            lessonId={lessonId}
            primary
            returnTo={returnTo}
          />
        </div>
      ) : (
        <>
          <div className="mt-4 rounded-xl border border-line bg-white p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] font-extrabold tabular-nums text-forest-800">
                Version {latest.version}
              </span>
              <StatusChip status={latest.status} />
              <GenerationChip status={latest.generationStatus} />
              {latest.status === "approved" ? (
                <span className="text-[11px] font-bold text-forest-800">In use for planning</span>
              ) : null}
            </div>

            {latest.status === "approved" ? (
              <p className="mt-2 rounded-lg bg-leaf-50 px-3 py-2 text-[11.5px] font-semibold leading-5 text-forest-800">
                Approved{latest.approvedAt ? ` ${formatWhen(latest.approvedAt)}` : ""}. This is the current
                approved version; approving a newer draft will supersede it while keeping it in history.
              </p>
            ) : null}

            {latest.status === "superseded" ? (
              <p className="mt-2 rounded-lg bg-surface-muted px-3 py-2 text-[11.5px] font-semibold leading-5 text-ink-soft">
                This version is kept for history only and cannot be approved again.
              </p>
            ) : null}

            {latestFailed ? (
              <p className="mt-2 rounded-lg border border-danger-500/30 bg-danger-50 px-3 py-2 text-[11.5px] font-semibold leading-5 text-danger-700">
                The latest generation failed, so no new version was stored. Any previously approved
                version remains the one in use. Generate a newer version to try again.
              </p>
            ) : null}

            <ProvenanceLine row={latest} />

            {latestApprovable ? (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <ApproveForm
                  contextId={latest.id}
                  label={`Approve version ${latest.version}`}
                  lessonId={lessonId}
                  returnTo={returnTo}
                />
                <p className="max-w-[46ch] text-[11px] leading-5 text-ink-muted">
                  Approving marks this version as your reviewed planning context. It never publishes
                  anything to students.
                </p>
              </div>
            ) : null}

            {latest.status === "draft" && latest.generationStatus !== "succeeded" ? (
              <p className="mt-2 text-[11px] leading-5 text-ink-muted">
                Only a successfully generated draft can be approved.
              </p>
            ) : null}

            {hasStructuredContext ? (
              <div className="mt-4 space-y-4 border-t border-line pt-4">
                <Section title="Overview">
                  {latestContext.overview ? (
                    <p className="max-w-[78ch] text-[12.5px] leading-6 text-ink-soft">{latestContext.overview}</p>
                  ) : (
                    <p className="text-[12px] leading-5 text-ink-muted">No overview recorded.</p>
                  )}
                </Section>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Section title="Core concepts">
                    <ChipList items={latestContext.keyConcepts} empty="No core concepts recorded." />
                  </Section>
                  <Section title="Skills">
                    <ChipList items={latestContext.skills} empty="No skills recorded." />
                  </Section>
                </div>

                <Section title="Facts and definitions">
                  {latestContext.definitions.length === 0 ? (
                    <p className="text-[12px] leading-5 text-ink-muted">No facts or definitions recorded.</p>
                  ) : (
                    <dl className="space-y-2.5">
                      {latestContext.definitions.map((definition, index) => (
                        <div
                          className="rounded-lg border border-line bg-surface-muted/60 px-3 py-2"
                          key={`${definition.term}-${index}`}
                        >
                          {definition.term ? (
                            <dt className="text-[12.5px] font-extrabold text-forest-800">{definition.term}</dt>
                          ) : null}
                          <dd className="mt-0.5 text-[12.5px] leading-5 text-ink-soft">{definition.definition}</dd>
                          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.06em] text-ink-muted">
                            <span>Source</span>
                            <span className="rounded border border-line bg-white px-1.5 py-0.5 normal-case tracking-normal">
                              {sourceLabel(definition.source)}
                            </span>
                          </p>
                        </div>
                      ))}
                    </dl>
                  )}
                </Section>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Section title="Learning objectives">
                    {latestContext.learningObjectives.length === 0 ? (
                      <p className="text-[12px] leading-5 text-ink-muted">No learning objectives recorded.</p>
                    ) : (
                      <ol className="list-decimal space-y-1 pl-4 text-[12.5px] leading-5 text-ink-soft">
                        {latestContext.learningObjectives.map((objective) => (
                          <li className="break-words" key={objective}>
                            {objective}
                          </li>
                        ))}
                      </ol>
                    )}
                  </Section>
                  <Section title="Expected knowledge level">
                    {latestContext.expectedLevel ? (
                      <p className="text-[12.5px] leading-6 text-ink-soft">{latestContext.expectedLevel}</p>
                    ) : (
                      <p className="text-[12px] leading-5 text-ink-muted">No expected level recorded.</p>
                    )}
                  </Section>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Section title="Common misconceptions">
                    <BulletList
                      empty="No misconceptions recorded."
                      items={latestContext.misconceptions}
                    />
                  </Section>
                  <Section title="Assessable concepts">
                    <ChipList
                      empty="No assessable concepts recorded."
                      items={latestContext.assessableConcepts}
                    />
                  </Section>
                </div>

                <Section title="Concept to outcome mappings">
                  {latestContext.outcomeMappings.length === 0 ? (
                    <p className="text-[12px] leading-5 text-ink-muted">No outcome mappings recorded.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {latestContext.outcomeMappings.map((mapping, index) => (
                        <li
                          className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-lg border border-line bg-white px-3 py-2 text-[12px] leading-5"
                          key={`${mapping.concept}-${index}`}
                        >
                          <span className="font-bold text-forest-800">{mapping.concept}</span>
                          {mapping.outcome ? (
                            <>
                              <span aria-hidden="true" className="text-ink-muted">
                                →
                              </span>
                              <span className="text-ink-soft">{mapping.outcome}</span>
                            </>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                <section className="rounded-xl border border-amber-300 bg-amber-50 p-3.5">
                  <h4 className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-amber-700">
                    Uncertainties and missing source
                  </h4>
                  {latestContext.missingSourceNote ? (
                    <p className="mt-1.5 text-[12.5px] font-semibold leading-5 text-amber-700">
                      {latestContext.missingSourceNote}
                    </p>
                  ) : null}
                  {latestContext.uncertainties.length > 0 ? (
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[12.5px] leading-5 text-amber-700">
                      {latestContext.uncertainties.map((uncertainty) => (
                        <li className="break-words" key={uncertainty}>
                          {uncertainty}
                        </li>
                      ))}
                    </ul>
                  ) : latestContext.missingSourceNote ? null : (
                    <p className="mt-1.5 text-[12px] leading-5 text-amber-700">
                      No uncertainties were recorded for this version. Treat the context as a planning
                      aid, not as a verified source.
                    </p>
                  )}
                </section>
              </div>
            ) : (
              <p className="mt-3 rounded-lg bg-surface-muted px-3 py-2 text-[12px] leading-5 text-ink-soft">
                No validated context was stored for this version. Generate a newer version and check the
                result before approving anything.
              </p>
            )}

            <GenerateForm
              label={latest.context ? "Generate newer version" : "Generate a new version"}
              lessonId={lessonId}
              returnTo={returnTo}
            />
          </div>

          {history.length > 0 ? (
            <section className="mt-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="t-micro">Version history</h4>
                <p className="text-[10.5px] font-semibold text-ink-muted">
                  {history.length} earlier version{history.length === 1 ? "" : "s"} kept for audit
                </p>
              </div>
              <ul className="mt-2 space-y-2">
                {history.map((row) => (
                  <li className="rounded-xl border border-line bg-white px-3 py-2.5" key={row.id}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[12px] font-extrabold tabular-nums text-forest-800">
                        Version {row.version}
                      </span>
                      <StatusChip status={row.status} />
                      <GenerationChip status={row.generationStatus} />
                    </div>
                    <ProvenanceLine row={row} />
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
