"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { adoptLinkSession } from "@/app/actions/password";

/** Reads the session an email link left in the URL fragment, then reloads the page signed in. */
export function LinkSession() {
  const router = useRouter();
  const [state, setState] = useState<"reading" | "missing">("reading");

  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const access = fragment.get("access_token");
    const refresh = fragment.get("refresh_token");
    // Remove the tokens from the address bar and history straight away.
    window.history.replaceState(null, "", window.location.pathname);
    const adopted = access && refresh ? adoptLinkSession(access, refresh) : Promise.resolve(false);
    adopted.then((ok) => (ok ? router.refresh() : setState("missing")));
  }, [router]);

  return (
    <p className="mt-4 text-sm leading-6 text-ink-muted" role="status">
      {state === "reading"
        ? "Checking your link…"
        : "This link has expired or was already used. Ask your school to send a new one, or sign in if you already chose a password."}
    </p>
  );
}
