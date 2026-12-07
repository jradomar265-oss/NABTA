"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolvePostAuthDestination } from "@/lib/auth/post-auth";
import { authLogin } from "@/i18n/messages/auth-login";
import { getMessages } from "@/i18n/server";
import { siteOrigin } from "@/lib/server/site-url";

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

async function configuredSupabaseError() {
  return { error: (await getMessages(authLogin)).errors.notConfigured };
}

function logAuthFailure(operation: "sign_in" | "sign_up" | "oauth", error: { code?: string; status?: number } | null) {
  console.error("[auth] request failed", {
    operation,
    code: error?.code ?? "unknown",
    status: error?.status ?? null,
  });
}

async function signInErrorMessage(error: { code?: string }) {
  const { errors } = await getMessages(authLogin);
  if (error.code === "invalid_credentials") return errors.invalidCredentials;
  return errors.unverified;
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
    return { error: (await getMessages(authLogin)).errors.invalidSignIn };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return await configuredSupabaseError();

  const { error: signInError } = await supabase.auth.signInWithPassword(parsed.data);
  if (signInError) {
    logAuthFailure("sign_in", signInError);
    return { error: await signInErrorMessage(signInError) };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: (await getMessages(authLogin)).errors.sessionUnconfirmed };
  }

  return {
    message: (await getMessages(authLogin)).notices.signedIn,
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
    // The zod issues are not shown: one message in the reader's language names every rule.
    return { error: (await getMessages(authLogin)).errors.invalidSignUp };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return await configuredSupabaseError();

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
      return { error: (await getMessages(authLogin)).errors.createFailed };
    }
    return {
      message: (await getMessages(authLogin)).notices.accountReady,
      next: await resolvePostAuthDestination(),
    };
  }

  if (!data.session) {
    return { message: (await getMessages(authLogin)).notices.confirmEmail };
  }

  // A redirect from a form action using useActionState is not reliably followed
  // in the browser with the current Next.js version. Return the server-resolved
  // destination and let the client perform the navigation after the session
  // cookies have been set.
  return {
    message: (await getMessages(authLogin)).notices.accountReady,
    next: await resolvePostAuthDestination(),
  };
}

export async function signInWithOAuth(formData: FormData) {
  const { errors } = await getMessages(authLogin);
  const provider = z.enum(["google"]).safeParse(formData.get("provider"));
  if (!provider.success) redirect("/login?error=" + encodeURIComponent(errors.unsupportedProvider));

  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/login?error=" + encodeURIComponent(errors.notConfigured));

  const origin = await requestOrigin();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: provider.data,
    options: { redirectTo: `${origin}/auth/callback` },
  });
  if (error || !data.url) {
    logAuthFailure("oauth", error);
    redirect("/login?error=" + encodeURIComponent(errors.providerUnavailable));
  }
  redirect(data.url);
}

async function requestOrigin(): Promise<string> {
  return siteOrigin();
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();

  if (supabase) {
    await supabase.auth.signOut();
  }

  redirect("/login");
}
