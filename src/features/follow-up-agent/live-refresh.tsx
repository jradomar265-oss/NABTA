"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-reads the page while the agent is working, so each step appears as it is saved. */
export function LiveRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 1500);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}