"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolvePostAuthDestination } from "@/lib/auth/post-auth";

export type SignInState = {
  error?: string;
  message?: string;
  next?: string;
};

const signInSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const signUpSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
  email: z.string().trim().email(),
  password: z.string().min(8).max(72),
});

function configuredSupabaseError() {
  return { error: "Authentication is unavailable until Supabase is configured." };
}

function logAuthFailure(operation: "sign_in" | "sign_up" | "oauth", error: { code?: string; status?: number } | null) {
  console.error("[auth] request failed", {
    operation,
    code: error?.code ?? "unknown",
    status: error?.status ?? null,
  });
}

function signInErrorMessage(error: { code?: string }) {
  if (error.code === "invalid_credentials") return "The email or password is incorrect.";
  return "Those sign-in details could not be verified.";
}

export async function signIn(
  _previousState: SignInState,
  formData: FormData,
): Promise<SignInState> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: "Enter a valid email address and password." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return configuredSupabaseError();

  const { error: signInError } = await supabase.auth.signInWithPassword(parsed.data);
  if (signInError) {
    logAuthFailure("sign_in", signInError);
    return { error: signInErrorMessage(signInError) };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: "Your session could not be confirmed. Please try again." };
  }

  return {
    message: "Signed in successfully. Opening your workspace…",
    next: await resolvePostAuthDestination({ supabase, user }),
  };
}

export async function signUp(
  _previousState: SignInState,
  formData: FormData,
): Promise<SignInState> {
  const parsed = signUpSchema.safeParse({
    displayName: formData.get("displayName"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: "Use a name, a valid email address, and a password of at least 8 characters." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return configuredSupabaseError();

  const origin = await requestOrigin();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { display_name: parsed.data.displayName, signup_path: "self_service_student" },
      emailRedirectTo: `${origin}/auth/callback`,
    },
  });
  if (error) {
    logAuthFailure("sign_up", error);
    // A double submit or retry can reach Supabase after the first request already
    // created the account. Verify the same credentials before reporting failure.
    const { data: retryData, error: retryError } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });
    if (retryError || !retryData.session) {
      return { error: "That account could not be created. Check the details and try again." };
    }
    return {
      message: "Your account is ready. Continuing to your onboarding…",
      next: await resolvePostAuthDestination(),
    };
  }

  if (!data.session) {
    return { message: "Check your email to confirm your account, then sign in." };
  }

  // A redirect from a form action using useActionState is not reliably followed
  // in the browser with the current Next.js version. Return the server-resolved
  // destination and let the client perform the navigation after the session
  // cookies have been set.
  return {
    message: "Your account is ready. Continuing to your onboarding…",
    next: await resolvePostAuthDestination(),
  };
}

export async function signInWithOAuth(formData: FormData) {
  const provider = z.enum(["google"]).safeParse(formData.get("provider"));
  if (!provider.success) redirect("/login?error=" + encodeURIComponent("Choose a supported sign-in provider."));

  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login?error=" + encodeURIComponent("Authentication is unavailable until Supabase is configured."));

  const origin = await requestOrigin();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: provider.data,
    options: { redirectTo: `${origin}/auth/callback` },
  });
  if (error || !data.url) {
    logAuthFailure("oauth", error);
    redirect("/login?error=" + encodeURIComponent("That sign-in provider is not available yet."));
  }
  redirect(data.url);
}

async function requestOrigin(): Promise<string> {
  const configured = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/$/, "");
  if (configured) return configured;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();

  if (supabase) {
    await supabase.auth.signOut();
  }

  redirect("/login");
}
