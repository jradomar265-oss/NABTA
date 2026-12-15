import type { ReactNode } from "react";

import { textDir } from "@/i18n/text-dir";

/**
 * LessonText — a deliberately small Markdown subset renderer.
 *
 * The lesson body is authored as light Markdown. Rendering it as React nodes
 * (never `dangerouslySetInnerHTML`) keeps the content exactly as written and
 * introduces no HTML-injection surface and no new dependency.
 *
 * Supported: # / ## / ### headings, paragraphs, "-" and "1." lists, --- rules,
 * **bold** and *italic* inline spans. Anything unrecognised is rendered as text.
 */

type Block =
  | { kind: "h"; level: 1 | 2 | 3; text: string }
  | { kind: "p"; text: string }
  | { kind: "ul" | "ol"; items: string[] }
  | { kind: "hr" };

function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { kind: "ul" | "ol"; items: string[] } | null = null;

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ kind: "p", text: paragraph.join(" ").trim() });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list && list.items.length) blocks.push({ kind: list.kind, items: list.items });
    list = null;
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const trimmed = line.trim();

    if (!trimmed) { flushParagraph(); flushList(); continue; }
    if (/^-{3,}$/.test(trimmed)) { flushParagraph(); flushList(); blocks.push({ kind: "hr" }); continue; }

    const heading = /^(#{1,3})\s+(.*)$/.exec(trimmed);
    if (heading) {
      flushParagraph(); flushList();
      blocks.push({ kind: "h", level: heading[1].length as 1 | 2 | 3, text: heading[2] });
      continue;
    }

    const bullet = /^[-*]\s+(.*)$/.exec(trimmed);
    if (bullet) {
      flushParagraph();
      if (!list || list.kind !== "ul") { flushList(); list = { kind: "ul", items: [] }; }
      list.items.push(bullet[1]);
      continue;
    }

    const ordered = /^\d+[.)]\s+(.*)$/.exec(trimmed);
    if (ordered) {
      flushParagraph();
      if (!list || list.kind !== "ol") { flushList(); list = { kind: "ol", items: [] }; }
      list.items.push(ordered[1]);
      continue;
    }

    flushList();
    paragraph.push(trimmed);
  }
  flushParagraph();
  flushList();
  return blocks;
}

/** Inline **bold** and *italic* only — no HTML. */
function inline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    if (token.startsWith("**")) {
      nodes.push(<strong className="font-semibold text-ink" key={`${keyPrefix}-b${index}`}>{token.slice(2, -2)}</strong>);
    } else {
      nodes.push(<em className="italic" key={`${keyPrefix}-i${index}`}>{token.slice(1, -1)}</em>);
    }
    last = match.index + token.length;
    index += 1;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export function LessonText({ content, className }: { content: string; className?: string }) {
  const blocks = parseBlocks(content);

  return (
    <div className={className}>
      {blocks.map((block, i) => {
        const key = `b${i}`;
        switch (block.kind) {
          case "h":
            if (block.level <= 1) return <h3 className="t-section mt-6 first:mt-0" dir={textDir(block.text)} key={key}>{inline(block.text, key)}</h3>;
            if (block.level === 2) return <h4 className="mt-6 text-base font-semibold text-ink first:mt-0" dir={textDir(block.text)} key={key}>{inline(block.text, key)}</h4>;
            return <h5 className="mt-5 text-sm font-semibold text-plant-600 first:mt-0" dir={textDir(block.text)} key={key}>{inline(block.text, key)}</h5>;
          case "hr":
            return <hr className="my-6 border-0 border-t border-line" key={key} />;
          case "ul":
            return (
              <ul className="mt-3 list-disc space-y-1.5 ps-5 text-sm leading-7 text-ink-soft" dir={textDir(block.items.join(" "))} key={key}>
                {block.items.map((item, j) => <li key={`${key}-${j}`}>{inline(item, `${key}-${j}`)}</li>)}
              </ul>
            );
          case "ol":
            return (
              <ol className="mt-3 list-decimal space-y-1.5 ps-5 text-sm leading-7 text-ink-soft" dir={textDir(block.items.join(" "))} key={key}>
                {block.items.map((item, j) => <li key={`${key}-${j}`}>{inline(item, `${key}-${j}`)}</li>)}
              </ol>
            );
          default:
            return <p className="mt-3 text-sm leading-7 text-ink-soft first:mt-0" dir={textDir(block.text)} key={key}>{inline(block.text, key)}</p>;
        }
      })}
    </div>
  );
}
