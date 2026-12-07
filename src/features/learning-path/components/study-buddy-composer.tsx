"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

import { Icon } from "@/components/ui/icon";
import { useI18n } from "@/i18n/client";
import { studentBuddy } from "@/i18n/messages/student-buddy";

type LessonOption = { id: string; title: string };

type MentionState = {
  start: number;
  end: number;
  query: string;
};

type RecognitionResult = {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
};
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: RecognitionResult) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

const MAX_SUGGESTIONS = 6;

function findMention(value: string, cursor: number): MentionState | null {
  const before = value.slice(0, cursor);
  const at = before.lastIndexOf("@");
  if (at < 0) return null;
  if (at > 0 && !/\s/.test(before.charAt(at - 1))) return null;
  const query = before.slice(at + 1);
  if (query.includes("\n") || query.length > 80) return null;
  return { start: at, end: cursor, query };
}

function SendButton() {
  const { pending } = useFormStatus();
  const { m } = useI18n(studentBuddy);
  const label = pending ? m.composer.sending : m.composer.send;
  return (
    <button
      aria-label={label}
      className="grid size-11 shrink-0 place-items-center rounded-full bg-lime-500 text-forest-900 transition hover:bg-lime-600 disabled:cursor-wait disabled:opacity-60"
      disabled={pending}
      title={label}
      type="submit"
    >
      {pending ? (
        <span aria-hidden="true" className="nabta-button-spinner" />
      ) : (
        <Icon name="arrow-right" size={20} />
      )}
    </button>
  );
}

export function StudyBuddyComposer({
  action,
  lessons,
  defaultAssignmentId,
}: {
  action: (formData: FormData) => void | Promise<void>;
  lessons: LessonOption[];
  defaultAssignmentId: string;
}) {
  const { m, fmt } = useI18n(studentBuddy);
  const t = m.composer;
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [recognition, setRecognition] = useState<Recognition | null>(null);
  const [mention, setMention] = useState<MentionState | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const suggestions = useMemo(() => {
    if (!mention) return [];
    const query = mention.query.trim().toLowerCase();
    return lessons
      .filter((lesson) => lesson.title.toLowerCase().includes(query))
      .slice(0, MAX_SUGGESTIONS);
  }, [lessons, mention]);

  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      if (!suggestionsOpen) return;
      if (!wrapperRef.current?.contains(event.target as Node)) {
        setSuggestionsOpen(false);
        setMention(null);
      }
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [suggestionsOpen]);

  function closeSuggestions() {
    setSuggestionsOpen(false);
    setMention(null);
  }

  function updateText(value: string, cursor: number) {
    setText(value);
    const nextMention = findMention(value, cursor);
    setMention(nextMention);
    setSuggestionsOpen(Boolean(nextMention));
    if (nextMention) setActiveIndex(0);
  }

  function selectLesson(lesson: LessonOption) {
    if (!mention) return;
    const before = text.slice(0, mention.start);
    const after = text.slice(mention.end);
    const insertion = `@${lesson.title}`;
    const needsSpace = after.length === 0 || !/^\s/.test(after);
    const next = `${before}${insertion}${needsSpace ? " " : ""}${after}`;
    const cursor = before.length + insertion.length + (needsSpace ? 1 : 0);
    setText(next);
    closeSuggestions();
    requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(cursor, cursor);
    });
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!suggestionsOpen) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((current) => (suggestions.length ? (current + 1) % suggestions.length : 0));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) =>
        suggestions.length ? (current - 1 + suggestions.length) % suggestions.length : 0,
      );
      return;
    }
    if (event.key === "Enter" && suggestions.length > 0) {
      event.preventDefault();
      selectLesson(suggestions[Math.min(activeIndex, suggestions.length - 1)]);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      closeSuggestions();
    }
  }

  function startVoice() {
    setVoiceError(null);
    closeSuggestions();
    if (listening) {
      recognition?.stop();
      return;
    }
    const controller = window as RecognitionWindow;
    const SpeechRecognition = controller.SpeechRecognition ?? controller.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceError(t.voiceUnsupported);
      return;
    }
    const instance = new SpeechRecognition();
    instance.lang = t.speechLang;
    instance.interimResults = false;
    instance.continuous = false;
    instance.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setText((current) => `${current}${current.trim() ? " " : ""}${transcript}`);
      }
    };
    instance.onerror = (event) => {
      setVoiceError(
        event.error === "not-allowed" || event.error === "service-not-allowed"
          ? t.voiceDenied
          : t.voiceFailed,
      );
      setListening(false);
    };
    instance.onend = () => {
      setListening(false);
      setRecognition(null);
    };
    try {
      instance.start();
      setRecognition(instance);
      setListening(true);
    } catch {
      setVoiceError(t.voiceFailed);
      setListening(false);
    }
  }

  return (
    <div className="relative" ref={wrapperRef}>
      {suggestionsOpen ? (
        <div
          className="absolute inset-x-0 bottom-full z-30 mb-2 max-h-64 overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-xl"
          id="study-buddy-lessons"
          role="listbox"
        >
          <p className="px-2.5 pb-1 pt-1.5 text-xs font-semibold text-ink-muted">
            {t.lessons}
          </p>
          {suggestions.length > 0 ? (
            suggestions.map((lesson, index) => (
              <button
                aria-selected={index === activeIndex}
                className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-2.5 text-start text-sm font-semibold ${
                  index === activeIndex ? "bg-lime-50 text-forest-800" : "text-ink-soft hover:bg-surface-muted"
                }`}
                id={`study-buddy-lesson-${lesson.id}`}
                key={lesson.id}
                onClick={() => selectLesson(lesson)}
                onMouseEnter={() => setActiveIndex(index)}
                role="option"
                type="button"
              >
                <Icon className="shrink-0 text-forest-700" name="book" size={16} />
                <span className="truncate">{lesson.title}</span>
              </button>
            ))
          ) : (
            <p className="px-2.5 py-2 text-xs leading-5 text-ink-muted">{t.noMatch}</p>
          )}
        </div>
      ) : null}

      <form action={action} className="rounded-xl border border-line bg-surface p-4">
        <input name="assignmentId" type="hidden" value={defaultAssignmentId} />
        <input name="returnTo" type="hidden" value="buddy" />
        <label className="block">
          <span className="sr-only">{t.label}</span>
          <textarea
            aria-activedescendant={
              suggestionsOpen && suggestions[activeIndex]
                ? `study-buddy-lesson-${suggestions[activeIndex].id}`
                : undefined
            }
            aria-autocomplete="list"
            aria-controls="study-buddy-lessons"
            aria-expanded={suggestionsOpen}
            className="min-h-28 w-full resize-none rounded-xl border border-line-strong bg-surface px-4 py-3 text-base leading-6 outline-none focus:ring-4 focus:ring-lime-500/25"
            id="study-buddy-question"
            maxLength={600}
            name="question"
            onChange={(event) => updateText(event.target.value, event.target.selectionStart)}
            onKeyDown={handleKeyDown}
            placeholder={t.placeholder}
            ref={textareaRef}
            required
            role="combobox"
            value={text}
          />
        </label>

        {voiceError ? (
          <p className="mt-3 text-xs font-semibold text-gold-700" role="alert">
            {voiceError}
          </p>
        ) : null}

        <div className="mt-3 flex items-center justify-end gap-2">
          <button
            aria-label={listening ? t.voiceStop : t.voiceStart}
            aria-pressed={listening}
            className={`grid size-11 shrink-0 place-items-center rounded-full border transition ${
              listening
                ? "border-danger-500 bg-danger-50 text-danger-700"
                : "border-line bg-surface text-ink-soft hover:bg-surface-muted"
            }`}
            onClick={startVoice}
            title={listening ? t.voiceStop : t.voiceStart}
            type="button"
          >
            <Icon name={listening ? "mic-off" : "mic"} size={20} />
          </button>
          <SendButton />
        </div>
        <p className="mt-2 text-xs leading-5 text-ink-muted">
          {fmt.rich(t.hint, { b: (chunk) => <span className="font-semibold">{chunk}</span> })}
        </p>
      </form>
    </div>
  );
}
