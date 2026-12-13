"use client";

import { useState } from "react";

import { Input } from "@/components/ui";
import { useI18n } from "@/i18n/client";
import { schoolPeople } from "@/i18n/messages/school-people";

// Same limits and the same rule as inviteSchoolMembers: every piece holding "@" is an address.
const MAX_BYTES = 200_000;
const MAX_ADDRESSES = 500;
const LOOKS_VALID = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const SHOWN = 12;

type Preview =
  | { kind: "error"; problem: "none" | "tooMany" | "tooLarge"; count?: number }
  | { kind: "ok"; rows: number; unique: string[]; repeats: number; invalid: string[] };

function read(text: string): Preview {
  const rows = text.split(/\r?\n/).filter((line) => line.trim()).length;
  const found = text.split(/[\s,;"'<>]+/).filter((part) => part.includes("@")).map((part) => part.toLowerCase());
  const unique = [...new Set(found)];
  if (unique.length === 0) return { kind: "error", problem: "none" };
  if (unique.length > MAX_ADDRESSES) return { kind: "error", problem: "tooMany", count: unique.length };
  return { kind: "ok", rows, unique, repeats: found.length - unique.length, invalid: unique.filter((email) => !LOOKS_VALID.test(email)) };
}

/** The CSV field of the invitation form, with a preview read in the browser. Nothing is sent until the form is submitted. */
export function CsvPreview() {
  const [preview, setPreview] = useState<Preview | null>(null);
  const { m, fmt } = useI18n(schoolPeople);
  const t = m.csv;

  async function onChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return setPreview(null);
    if (file.size > MAX_BYTES) return setPreview({ kind: "error", problem: "tooLarge" });
    setPreview(read(await file.text()));
  }

  const errorText = (problem: "none" | "tooMany" | "tooLarge", count = 0) =>
    problem === "none" ? t.noEmails
      : problem === "tooLarge" ? t.tooLarge
        : fmt.fill(t.tooMany, { count: fmt.number(count), max: fmt.number(MAX_ADDRESSES) });

  return (
    <div>
      <Input accept=".csv,text/csv,text/plain" aria-describedby="csv-preview" className="py-2" id="file" name="file" onChange={onChange} type="file" />
      <div aria-live="polite" className="mt-2 text-sm" id="csv-preview">
        {preview?.kind === "error" ? <p className="text-danger-700">{errorText(preview.problem, preview.count)}</p> : null}
        {preview?.kind === "ok" ? (
          <>
            <p className="text-ink">
              {fmt.fill(t.found, { addresses: fmt.plural(t.addresses, preview.unique.length), lines: fmt.plural(t.lines, preview.rows) })}
              {preview.repeats ? fmt.plural(t.repeated, preview.repeats) : ""}{t.foundEnd}
            </p>
            {preview.invalid.length ? (
              <p className="text-danger-700">
                {fmt.plural(t.invalid, preview.invalid.length, {
                  list: `${preview.invalid.slice(0, 5).join(m.nameSeparator)}${preview.invalid.length > 5 ? t.andMoreInline : ""}`,
                })}
              </p>
            ) : null}
            <ul className="mt-1 text-ink-muted">
              {preview.unique.filter((email) => LOOKS_VALID.test(email)).slice(0, SHOWN).map((email) => <li className="truncate" key={email}><span className="ltr-value">{email}</span></li>)}
            </ul>
            {preview.unique.filter((email) => LOOKS_VALID.test(email)).length > SHOWN ? <p className="text-ink-muted">{fmt.fill(t.andMore, { n: fmt.number(preview.unique.filter((email) => LOOKS_VALID.test(email)).length - SHOWN) })}</p> : null}
            <p className="mt-1 text-ink-muted">{t.notImported}</p>
          </>
        ) : null}
      </div>
    </div>
  );
}
