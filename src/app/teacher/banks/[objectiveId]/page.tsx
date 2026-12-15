import Link from "next/link";
import { notFound } from "next/navigation";

import { approveObjectiveBank, generateObjectiveBank, returnObjectiveBankToDraft, saveBankMaterials } from "@/app/actions/plans";
import { Alert, buttonClasses, inputClasses } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import { resolveBankGenerator } from "@/lib/ai/objective-bank";
import type { Messages } from "@/i18n/define";
import { teacherStudioBanks } from "@/i18n/messages/teacher-studio-banks";
import { common } from "@/i18n/messages/common";
import { displayOption } from "@/i18n/answers";
import { optionDir, textDir } from "@/i18n/text-dir";
import type { Locale } from "@/i18n/config";
import { getI18n, getMessages } from "@/i18n/server";
import { requireRole } from "@/lib/auth/require-role";
import { loadBank, type BankQuestionRow } from "@/lib/learning/plans";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Params = Promise<{ objectiveId: string }>;
type SearchParams = Promise<{ from?: string; error?: string; notice?: string }>;

type BankMessages = Messages<typeof teacherStudioBanks.en>;
const NOTICE_KEYS = ["written", "approved", "draft", "materials"] as const satisfies readonly (keyof BankMessages["notices"])[];
const isNoticeKey = (value: string): value is (typeof NOTICE_KEYS)[number] => (NOTICE_KEYS as readonly string[]).includes(value);
const UUID = /^[0-9a-f-]{36}$/i;

/** One objective's practice bank: what the AI wrote, the teacher's materials, and the approval. */
export default async function ObjectiveBankPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  await requireRole("teacher");
  const { m, fmt } = await getI18n(teacherStudioBanks);
  const c = await getMessages(common);
  const { objectiveId } = await params;
  const query = await searchParams;
  if (!UUID.test(objectiveId)) notFound();
  const from = query.from && UUID.test(query.from) ? query.from : null;
  const supabase = await createSupabaseServerClient();
  if (!supabase) notFound();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();

  const { data: objective } = await supabase
    .from("lesson_objectives")
    .select("id, statement, approved, lessons!inner(id, title, teacher_id)")
    .eq("id", objectiveId)
    .maybeSingle();
  const lesson = objective ? ((Array.isArray(objective.lessons) ? objective.lessons[0] : objective.lessons) as { id: string; title: string; teacher_id: string }) : null;
  if (!objective || !lesson) notFound();

  const isOwner = lesson.teacher_id === user.id;
  const { bank, questions } = await loadBank(supabase, objectiveId);
  // A teacher who only teaches the class sees an approved bank; drafts stay with the lesson's teacher.
  if (!isOwner && !bank) notFound();

  const { data: diagnosticRows } = isOwner
    ? await supabase.from("questions").select("answer_keys(option_misconceptions)").eq("objective_id", objectiveId)
    : { data: [] };
  const mistakes = [...new Set(((diagnosticRows ?? []) as { answer_keys: { option_misconceptions: string[] | null } | { option_misconceptions: string[] | null }[] | null }[])
    .flatMap((row) => (Array.isArray(row.answer_keys) ? row.answer_keys : row.answer_keys ? [row.answer_keys] : []))
    .flatMap((key) => key.option_misconceptions ?? [])
    .map((note) => note.trim())
    .filter((note) => note.length >= 5))].slice(0, 6);
  const live = resolveBankGenerator().generator !== null;

  const practice = questions.filter((question) => question.purpose === "practice");
  const checks = questions.filter((question) => question.purpose === "check");
  const hidden = (
    <>
      <input name="objectiveId" type="hidden" value={objectiveId} />
      {from ? <input name="from" type="hidden" value={from} /> : null}
      {bank ? <input name="bankId" type="hidden" value={bank.id} /> : null}
    </>
  );

  return (
    <section className="max-w-4xl">
      <Link
        className="inline-flex min-h-11 items-center gap-2 text-sm text-ink-muted underline-offset-4 hover:underline"
        href={from ? `/teacher/classrooms/${from}/mastery?lesson=${lesson.id}` : "/teacher"}
      >
        <Icon name="arrow-left" size={16} />
        {from ? m.backToMastery : m.backToStudio}
      </Link>
      <p className="mt-1 text-sm font-medium text-ink-muted">{lesson.title}</p>
      <h1 className="mt-1 text-3xl font-medium leading-tight text-ink">{m.title}</h1>
      <p className="mt-2 max-w-[68ch] text-base leading-7 text-ink-soft">{objective.statement}</p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {bank ? (
          <span className={`rounded-full px-3 py-1 text-sm font-semibold ${bank.status === "approved" ? "bg-plant-100 text-plant-700" : "bg-gold-100 text-gold-700"}`}>
            {bank.status === "approved" ? m.status.approved : m.status.draft}
          </span>
        ) : (
          <span className="rounded-full bg-surface-muted px-3 py-1 text-sm font-semibold text-ink-muted">{m.status.none}</span>
        )}
      </div>

      {query.error ? <Alert className="mt-4" tone="error">{query.error}</Alert> : null}
      {query.notice && isNoticeKey(query.notice) ? <Alert className="mt-4" tone="success">{m.notices[query.notice]}</Alert> : null}

      {isOwner && bank?.status !== "approved" ? (
        <div className="mt-6 rounded-xl border border-line bg-surface p-5">
          <h2 className="t-section">{bank ? m.write.again : m.write.first}</h2>
          <p className="mt-1 max-w-[64ch] text-sm leading-6 text-ink-muted">
            {m.write.intro}
          </p>
          {objective.approved ? null : <p className="mt-2 text-sm font-medium text-danger-700">{m.write.approveFirst}</p>}
          {mistakes.length ? (
            <div className="mt-3">
              <p className="text-sm font-semibold text-ink">{m.write.mistakesTitle}</p>
              <ul className="mt-1 list-disc space-y-1 ps-5 text-sm leading-6 text-ink-soft">
                {mistakes.map((mistake) => <li key={mistake}>{mistake}</li>)}
              </ul>
            </div>
          ) : (
            <p className="mt-3 text-sm text-ink-muted">{m.write.noMistakes}</p>
          )}
          {live ? null : <p className="mt-3 text-sm text-ink-muted">{m.write.notLive}</p>}
          <form action={generateObjectiveBank} className="mt-4">
            {hidden}
            <PendingSubmitButton
              className={buttonClasses(bank ? "secondary" : "primary")}
              disabled={!live || !objective.approved}
              pendingLabel={m.write.pending}
            >
              {bank ? m.write.againButton : m.write.first}
            </PendingSubmitButton>
          </form>
        </div>
      ) : null}

      {bank ? (
        <>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <article className="rounded-xl border border-line bg-surface p-5">
              <h2 className="t-section">{m.anotherWay}</h2>
              <p className="mt-2 text-sm leading-6 text-ink-soft">{bank.explanation}</p>
            </article>
            <article className="rounded-xl border border-line bg-surface p-5">
              <h2 className="t-section">{m.workedExample}</h2>
              <p className="mt-2 text-sm font-medium leading-6 text-ink">{bank.worked_example.problem}</p>
              <ol className="mt-2 list-decimal space-y-1 ps-5 text-sm leading-6 text-ink-soft">
                {bank.worked_example.steps.map((step, index) => <li key={index}>{step}</li>)}
              </ol>
              <p className="mt-2 text-sm leading-6 text-ink"><span className="font-semibold">{m.answer}</span> {bank.worked_example.answer}</p>
            </article>
          </div>

          <section aria-labelledby="remedies" className="mt-6 rounded-xl border border-line bg-surface p-5">
            <h2 className="t-section" id="remedies">{m.remedies.title}</h2>
            <p className="mt-1 text-sm text-ink-muted">{m.remedies.intro}</p>
            {bank.remedies.length ? (
              <ul className="mt-3 space-y-3">
                {bank.remedies.map((remedy) => (
                  <li className="rounded-lg bg-surface-muted px-4 py-3 text-sm leading-6" key={remedy.misconception}>
                    <p className="font-medium text-ink">{remedy.misconception}</p>
                    <p className="text-ink-soft">{remedy.hint}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-ink-muted">{m.remedies.empty}</p>
            )}
          </section>

          <QuestionGroup locale={fmt.locale} m={m} questions={practice} title={fmt.fill(m.practice, { n: fmt.number(practice.length) })} />
          <QuestionGroup
            locale={fmt.locale}
            m={m}
            note={m.checkNote}
            questions={checks}
            title={fmt.fill(m.check, { n: fmt.number(checks.length) })}
          />

          <section aria-labelledby="materials" className="mt-6 rounded-xl border border-line bg-surface p-5">
            <h2 className="t-section" id="materials">{m.materials.title}</h2>
            <p className="mt-1 text-sm text-ink-muted">{m.materials.intro}</p>
            {isOwner ? (
              <form action={saveBankMaterials} className="mt-3 grid gap-3">
                {hidden}
                <label className="block text-sm font-semibold text-ink" htmlFor="note">{m.materials.note}</label>
                <textarea className={`${inputClasses} min-h-24 py-2`} defaultValue={bank.teacher_note ?? ""} id="note" maxLength={600} name="note" />
                <label className="block text-sm font-semibold text-ink" htmlFor="link">{m.materials.link}</label>
                <input className={inputClasses} defaultValue={bank.teacher_link ?? ""} dir="ltr" id="link" name="link" placeholder="https://" type="url" />
                <div>
                  <PendingSubmitButton className={buttonClasses("secondary")} pendingLabel={c.states.saving}>{m.materials.save}</PendingSubmitButton>
                </div>
              </form>
            ) : (
              <p className="mt-3 text-sm leading-6 text-ink-soft">{bank.teacher_note || m.materials.noNote} {bank.teacher_link ? <a className="ltr-value text-plant-700 underline" href={bank.teacher_link} rel="noreferrer" target="_blank">{bank.teacher_link}</a> : null}</p>
            )}
          </section>

          {isOwner ? (
            <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-5">
              {bank.status === "draft" ? (
                <form action={approveObjectiveBank}>
                  {hidden}
                  <PendingSubmitButton className={buttonClasses("primary")} pendingLabel={m.approving}>{m.approve}</PendingSubmitButton>
                </form>
              ) : (
                <form action={returnObjectiveBankToDraft}>
                  {hidden}
                  <PendingSubmitButton className={buttonClasses("secondary")} pendingLabel={c.states.saving}>{m.returnToDraft}</PendingSubmitButton>
                </form>
              )}
              <p className="max-w-[56ch] text-sm text-ink-muted">
                {bank.status === "draft"
                  ? m.approveHelp
                  : m.approvedHelp}
              </p>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function QuestionGroup({ m, locale, title, note, questions }: { m: BankMessages; locale: Locale; title: string; note?: string; questions: BankQuestionRow[] }) {
  if (questions.length === 0) return null;
  return (
    <section className="mt-6">
      <h2 className="t-section">{title}</h2>
      {note ? <p className="mt-1 text-sm text-ink-muted">{note}</p> : null}
      <ol className="mt-3 space-y-3">
        {questions.map((question) => (
          <li className="rounded-xl border border-line bg-surface p-4" key={question.id}>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{m.level[question.difficulty]}</p>
            <p className="mt-1 text-sm font-medium leading-6 text-ink" dir={textDir(question.prompt)}>{question.prompt}</p>
            <ul className="mt-2 grid gap-1 text-sm">
              {question.options.map((option, index) => (
                <li className={`rounded-md px-3 py-1.5 ${index === question.correct_index ? "bg-plant-100 font-medium text-plant-700" : "bg-surface-muted text-ink-soft"}`} key={index}>
                  {index === question.correct_index ? <span className="sr-only">{m.correctAnswer}</span> : null}
                  <span dir={optionDir(displayOption(option, locale), question.prompt)}>{displayOption(option, locale)}</span>
                  {index !== question.correct_index && question.option_misconceptions?.[index] ? (
                    <span className="block text-xs text-ink-muted">{question.option_misconceptions[index]}</span>
                  ) : null}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs leading-5 text-ink-muted"><span className="font-semibold text-ink-soft">{m.hint}</span> <span dir={textDir(question.hint)}>{question.hint}</span></p>
            <p className="text-xs leading-5 text-ink-muted"><span className="font-semibold text-ink-soft">{m.why}</span> <span dir={textDir(question.explanation)}>{question.explanation}</span></p>
          </li>
        ))}
      </ol>
    </section>
  );
}
