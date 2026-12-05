import Link from "next/link";
import { notFound } from "next/navigation";

import { approveObjectiveBank, generateObjectiveBank, returnObjectiveBankToDraft, saveBankMaterials } from "@/app/actions/plans";
import { Alert, buttonClasses, inputClasses } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import { resolveBankGenerator } from "@/lib/ai/objective-bank";
import { requireRole } from "@/lib/auth/require-role";
import { loadBank, type BankQuestionRow } from "@/lib/learning/plans";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Params = Promise<{ objectiveId: string }>;
type SearchParams = Promise<{ from?: string; error?: string; notice?: string }>;

const NOTICES: Record<string, string> = {
  written: "The practice bank is written. Read it, then approve it so plans can use it.",
  approved: "Approved. Students whose plans include this objective will work from it.",
  draft: "Back to draft. Plans will not use it until you approve it again.",
  materials: "Your materials are saved.",
};
const LEVEL = { easy: "Easy", medium: "Medium", hard: "Hard" } as const;
const UUID = /^[0-9a-f-]{36}$/i;

/** One objective's practice bank: what the AI wrote, the teacher's materials, and the approval. */
export default async function ObjectiveBankPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  await requireRole("teacher");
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
        {from ? "Mastery map" : "Teacher studio"}
      </Link>
      <p className="mt-1 text-sm font-medium text-ink-muted">{lesson.title}</p>
      <h1 className="mt-1 text-3xl font-medium leading-tight text-ink">Practice bank</h1>
      <p className="mt-2 max-w-[68ch] text-base leading-7 text-ink-soft">{objective.statement}</p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {bank ? (
          <span className={`rounded-full px-3 py-1 text-sm font-semibold ${bank.status === "approved" ? "bg-plant-100 text-plant-700" : "bg-gold-100 text-gold-700"}`}>
            {bank.status === "approved" ? "Approved" : "Draft, not used by plans yet"}
          </span>
        ) : (
          <span className="rounded-full bg-surface-muted px-3 py-1 text-sm font-semibold text-ink-muted">Not written yet</span>
        )}
      </div>

      {query.error ? <Alert className="mt-4" tone="error">{query.error}</Alert> : null}
      {query.notice && NOTICES[query.notice] ? <Alert className="mt-4" tone="success">{NOTICES[query.notice]}</Alert> : null}

      {isOwner && bank?.status !== "approved" ? (
        <div className="mt-6 rounded-xl border border-line bg-surface p-5">
          <h2 className="t-section">{bank ? "Write it again" : "Write the practice bank"}</h2>
          <p className="mt-1 max-w-[64ch] text-sm leading-6 text-ink-muted">
            The AI writes it once for this objective, from your lesson: another way to explain it, a worked example, a hint for each mistake below,
            6 practice questions (2 easy, 2 medium, 2 hard) and 6 new questions to check mastery. Every student&apos;s plan then draws on what you approve.
          </p>
          {objective.approved ? null : <p className="mt-2 text-sm font-medium text-danger-700">Approve this objective in the studio first.</p>}
          {mistakes.length ? (
            <div className="mt-3">
              <p className="text-sm font-semibold text-ink">Mistakes the class diagnostic found</p>
              <ul className="mt-1 list-disc space-y-1 ps-5 text-sm leading-6 text-ink-soft">
                {mistakes.map((mistake) => <li key={mistake}>{mistake}</li>)}
              </ul>
            </div>
          ) : (
            <p className="mt-3 text-sm text-ink-muted">The diagnostic has no notes on wrong answers for this objective, so the hints will be general.</p>
          )}
          {live ? null : <p className="mt-3 text-sm text-ink-muted">This server runs without the live AI model, so it cannot write a bank.</p>}
          <form action={generateObjectiveBank} className="mt-4">
            {hidden}
            <PendingSubmitButton
              className={buttonClasses(bank ? "secondary" : "primary")}
              disabled={!live || !objective.approved}
              pendingLabel="Writing the bank… (up to a minute)"
            >
              {bank ? "Write it again (replaces this draft)" : "Write the practice bank"}
            </PendingSubmitButton>
          </form>
        </div>
      ) : null}

      {bank ? (
        <>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <article className="rounded-xl border border-line bg-surface p-5">
              <h2 className="t-section">Another way in</h2>
              <p className="mt-2 text-sm leading-6 text-ink-soft">{bank.explanation}</p>
            </article>
            <article className="rounded-xl border border-line bg-surface p-5">
              <h2 className="t-section">Worked example</h2>
              <p className="mt-2 text-sm font-medium leading-6 text-ink">{bank.worked_example.problem}</p>
              <ol className="mt-2 list-decimal space-y-1 ps-5 text-sm leading-6 text-ink-soft">
                {bank.worked_example.steps.map((step, index) => <li key={index}>{step}</li>)}
              </ol>
              <p className="mt-2 text-sm leading-6 text-ink"><span className="font-semibold">Answer:</span> {bank.worked_example.answer}</p>
            </article>
          </div>

          <section aria-labelledby="remedies" className="mt-6 rounded-xl border border-line bg-surface p-5">
            <h2 className="t-section" id="remedies">Hints for each mistake</h2>
            <p className="mt-1 text-sm text-ink-muted">A student whose answers show one of these mistakes twice gets its hint in their plan.</p>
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
              <p className="mt-2 text-sm text-ink-muted">No hints matched a mistake from the diagnostic. Students get each question&apos;s own hint.</p>
            )}
          </section>

          <QuestionGroup questions={practice} title={`Practice (${practice.length})`} />
          <QuestionGroup
            note="Students see these only when they check their mastery, two rounds of three."
            questions={checks}
            title={`Mastery check (${checks.length})`}
          />

          <section aria-labelledby="materials" className="mt-6 rounded-xl border border-line bg-surface p-5">
            <h2 className="t-section" id="materials">Your materials</h2>
            <p className="mt-1 text-sm text-ink-muted">A note or a link (a video, a worksheet) that students see with this objective in their plan.</p>
            {isOwner ? (
              <form action={saveBankMaterials} className="mt-3 grid gap-3">
                {hidden}
                <label className="block text-sm font-semibold text-ink" htmlFor="note">Note to students</label>
                <textarea className={`${inputClasses} min-h-24 py-2`} defaultValue={bank.teacher_note ?? ""} id="note" maxLength={600} name="note" />
                <label className="block text-sm font-semibold text-ink" htmlFor="link">Link (https)</label>
                <input className={inputClasses} defaultValue={bank.teacher_link ?? ""} id="link" name="link" placeholder="https://" type="url" />
                <div>
                  <PendingSubmitButton className={buttonClasses("secondary")} pendingLabel="Saving…">Save materials</PendingSubmitButton>
                </div>
              </form>
            ) : (
              <p className="mt-3 text-sm leading-6 text-ink-soft">{bank.teacher_note || "No note."} {bank.teacher_link ? <a className="text-plant-700 underline" href={bank.teacher_link} rel="noreferrer" target="_blank">{bank.teacher_link}</a> : null}</p>
            )}
          </section>

          {isOwner ? (
            <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-5">
              {bank.status === "draft" ? (
                <form action={approveObjectiveBank}>
                  {hidden}
                  <PendingSubmitButton className={buttonClasses("primary")} pendingLabel="Approving…">Approve the bank</PendingSubmitButton>
                </form>
              ) : (
                <form action={returnObjectiveBankToDraft}>
                  {hidden}
                  <PendingSubmitButton className={buttonClasses("secondary")} pendingLabel="Saving…">Return to draft to change it</PendingSubmitButton>
                </form>
              )}
              <p className="max-w-[56ch] text-sm text-ink-muted">
                {bank.status === "draft"
                  ? "Approve once you have read it. Plans use approved banks only."
                  : "While students are working on it, the bank stays approved."}
              </p>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function QuestionGroup({ title, note, questions }: { title: string; note?: string; questions: BankQuestionRow[] }) {
  if (questions.length === 0) return null;
  return (
    <section className="mt-6">
      <h2 className="t-section">{title}</h2>
      {note ? <p className="mt-1 text-sm text-ink-muted">{note}</p> : null}
      <ol className="mt-3 space-y-3">
        {questions.map((question) => (
          <li className="rounded-xl border border-line bg-surface p-4" key={question.id}>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{LEVEL[question.difficulty]}</p>
            <p className="mt-1 text-sm font-medium leading-6 text-ink">{question.prompt}</p>
            <ul className="mt-2 grid gap-1 text-sm">
              {question.options.map((option, index) => (
                <li className={`rounded-md px-3 py-1.5 ${index === question.correct_index ? "bg-plant-100 font-medium text-plant-700" : "bg-surface-muted text-ink-soft"}`} key={index}>
                  {index === question.correct_index ? <span className="sr-only">Correct answer: </span> : null}
                  {option}
                  {index !== question.correct_index && question.option_misconceptions?.[index] ? (
                    <span className="block text-xs text-ink-muted">{question.option_misconceptions[index]}</span>
                  ) : null}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs leading-5 text-ink-muted"><span className="font-semibold text-ink-soft">Hint:</span> {question.hint}</p>
            <p className="text-xs leading-5 text-ink-muted"><span className="font-semibold text-ink-soft">Why:</span> {question.explanation}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
