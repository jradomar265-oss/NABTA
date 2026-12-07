"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { adoptLinkSession } from "@/app/actions/password";
import { useMessages } from "@/i18n/client";
import { authFlows } from "@/i18n/messages/auth-flows";

/** Reads the session an email link left in the URL fragment, then reloads the page signed in. */
export function LinkSession() {
  const router = useRouter();
  const t = useMessages(authFlows).setPassword;
  const [state, setState] = useState<"reading" | "missing">("reading");

  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const access = fragment.get("access_token");
    const refresh = fragment.get("refresh_token");
    // Remove the tokens from the address bar and history straight away.
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    const adopted = access && refresh ? adoptLinkSession(access, refresh) : Promise.resolve(false);
    adopted.then((ok) => (ok ? router.refresh() : setState("missing")));
  }, [router]);

  return (
    <p className="mt-4 text-sm leading-6 text-ink-muted" role="status">
      {state === "reading"
        ? t.checking
        : t.expired}
    </p>
  );
}
