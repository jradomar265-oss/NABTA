"use client";

import { useMemo, useState } from "react";

import { updateQuestion } from "@/app/actions/assessments";
import { useI18n } from "@/i18n/client";
import { teacherStudioChallenges } from "@/i18n/messages/teacher-studio-challenges";
import { isolate, optionDir, textDir } from "@/i18n/text-dir";

/**
 * Question editor.
 *
 * The correct answer is chosen by POSITION, so it must be derived from the options the
 * teacher is currently typing — not from the saved ones. Rendering the picker from the
 * stored options meant that editing the list left a stale "correct answer" pointing at
 * an option that no longer existed, and whatever the picker held was what got submitted.
 */
export function QuestionEditor({
  questionId,
  prompt,
  kind,
  options,
  correctIndex,
  explanation,
}: {
  questionId: string;
  prompt: string;
  kind: "multiple_choice" | "true_false";
  options: string[];
  correctIndex: number;
  explanation: string;
}) {
  const { m: messages, fmt } = useI18n(teacherStudioChallenges);
  const m = messages.editor;
  const [optionText, setOptionText] = useState(options.join("\n"));
  const [selected, setSelected] = useState(correctIndex);

  const lines = useMemo(
    () => optionText.split("\n").map((line) => line.trim()).filter(Boolean),
    [optionText],
  );

  const duplicates = useMemo(() => {
    const seen = new Set<string>();
    const repeated: string[] = [];
    for (const line of lines) {
      const key = line.toLowerCase();
      if (seen.has(key)) repeated.push(line);
      seen.add(key);
    }
    return repeated;
  }, [lines]);

  // Clamp rather than trust: shrinking the list must never leave a dangling index.
  const safeIndex = selected >= 0 && selected < lines.length ? selected : 0;
  const listChanged = lines.length !== options.length || lines.some((line, index) => line !== options[index]);
  const tooFewOptions = lines.length < 2;
  const blocked = tooFewOptions || duplicates.length > 0;

  return (
    <form action={updateQuestion} className="mt-2 space-y-2">
      <input name="questionId" type="hidden" value={questionId} />

      <label className="block text-xs font-semibold text-ink-soft">
        {m.question}
        <textarea
          className="mt-1 min-h-14 w-full rounded-lg border border-line px-2 py-1.5 text-sm font-normal"
          defaultValue={prompt}
          dir={textDir(prompt)}
          maxLength={600}
          name="prompt"
          required
        />
      </label>

      <div className="grid gap-2 sm:grid-cols-[1fr_9rem]">
        <label className="block text-xs font-semibold text-ink-soft">
          {m.options} <span className="font-normal text-ink-soft">{m.optionsHint}</span>
          <textarea
            className="mt-1 min-h-24 w-full rounded-lg border border-line px-2 py-1.5 font-mono text-sm font-normal"
            dir={optionDir(optionText, prompt)}
            name="options"
            onChange={(event) => setOptionText(event.target.value)}
            required
            value={optionText}
          />
        </label>

        <div className="space-y-2">
          <label className="block text-xs font-semibold text-ink-soft">
            {m.format}
            <select
              className="mt-1 min-h-11 w-full rounded-lg border border-line bg-surface px-2 text-sm font-normal"
              defaultValue={kind}
              name="kind"
            >
              <option value="multiple_choice">{messages.kind.multipleChoice}</option>
              <option value="true_false">{messages.kind.trueFalse}</option>
            </select>
          </label>

          <label className="block text-xs font-semibold text-ink-soft">
            {m.correctAnswer}
            <select
              className="mt-1 min-h-11 w-full rounded-lg border border-line bg-surface px-2 text-sm font-normal"
              disabled={lines.length === 0}
              name="correctIndex"
              onChange={(event) => setSelected(Number(event.target.value))}
              value={String(safeIndex)}
            >
              {lines.length === 0
                ? <option value="0">{m.addOptionFirst}</option>
                : lines.map((line, index) => (
                  <option key={`${index}-${line}`} value={index}>
                    {fmt.fill(m.optionItem, { n: fmt.number(index + 1), text: isolate(line.slice(0, 28), optionDir(line, prompt)) })}
                  </option>
                ))}
            </select>
          </label>
        </div>
      </div>

      {listChanged && (
        <p className="rounded-lg bg-surface-muted px-3 py-2 text-xs leading-5 text-ink-soft">
          {m.listChanged}
        </p>
      )}
      {duplicates.length > 0 && (
        <p className="rounded-lg bg-surface-muted px-3 py-2 text-xs leading-5 text-ink-soft" role="alert">
          {fmt.plural(m.duplicates, duplicates.length, { list: duplicates.join(m.listSeparator) })}
        </p>
      )}
      {tooFewOptions && (
        <p className="rounded-lg bg-surface-muted px-3 py-2 text-xs leading-5 text-ink-soft" role="alert">
          {m.tooFew}
        </p>
      )}

      <label className="block text-xs font-semibold text-ink-soft">
        {m.explanation} <span className="font-normal text-ink-soft">{m.explanationHint}</span>
        <textarea
          className="mt-1 min-h-12 w-full rounded-lg border border-line px-2 py-1.5 text-sm font-normal"
          defaultValue={explanation}
          dir={textDir(explanation)}
          maxLength={600}
          name="explanation"
          required
        />
      </label>

      <button
        className="min-h-11 press rounded-full border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-mint-50 disabled:opacity-50"
        disabled={blocked}
        type="submit"
      >
        {m.save}
      </button>
    </form>
  );
}
