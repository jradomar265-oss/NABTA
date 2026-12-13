"use client";

import { useState } from "react";

const pad = (value: number) => String(value).padStart(2, "0");

/** `YYYY-MM-DDTHH:mm` in the browser's own time zone, as a datetime-local field shows it. */
function toLocalValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * A date and time field read in the user's own time zone.
 *
 * A datetime-local value carries no offset, so the server (UTC on Vercel) would read "10:00"
 * as 10:00 UTC. The browser converts it here and the form sends `name` as an exact ISO instant.
 * The existing value is shown after load, in the browser's zone, so the server render and the
 * first client render match.
 */
export function LocalDateTimeInput({
  name,
  defaultIso,
  required = false,
  className,
}: {
  name: string;
  defaultIso?: string | null;
  required?: boolean;
  className?: string;
}) {
  const [iso, setIso] = useState(defaultIso ?? "");
  return (
    <>
      <input
        className={className}
        onChange={(event) => {
          const date = new Date(event.target.value);
          setIso(event.target.value && !Number.isNaN(date.getTime()) ? date.toISOString() : "");
        }}
        ref={(element) => {
          if (element && defaultIso && !element.value) element.value = toLocalValue(defaultIso);
        }}
        required={required}
        type="datetime-local"
      />
      <input name={name} type="hidden" value={iso} />
    </>
  );
}
