"use client";

import { useState } from "react";

import { completeStudentRegistration, saveOnboardingProfile } from "@/app/actions/learning";
import { Icon, type IconName } from "@/components/ui/icon";

type Step = "welcome" | "profile" | "class";

const markers: { key: "sprout" | "sun" | "leaf"; icon: IconName; label: string; tone: string }[] = [
  { key: "sprout", icon: "sprout", label: "Sprout", tone: "bg-lime-soft text-forest-800" },
  { key: "sun", icon: "sun", label: "Sun", tone: "bg-[#fff4d6] text-[#8a5a00]" },
  { key: "leaf", icon: "leaf", label: "Leaf", tone: "bg-[#e4f3e6] text-[#2c6440]" },
];

const steps: { key: Step; label: string }[] = [
  { key: "welcome", label: "Welcome" },
  { key: "profile", label: "Profile" },
  { key: "class", label: "Classroom" },
];

export function OnboardingFlow({
  initialName,
  initialAvatar,
  initialStep,
  error,
}: {
  initialName: string;
  initialAvatar: string;
  initialStep: Step;
  error?: string;
}) {
  const [step, setStep] = useState<Step>(initialStep);
  const [marker, setMarker] = useState<"sprout" | "sun" | "leaf">(
    initialAvatar === "sun" || initialAvatar === "leaf" ? initialAvatar : "sprout",
  );
  const stepIndex = steps.findIndex((item) => item.key === step);
  const current = markers.find((item) => item.key === marker) ?? markers[0];

  return (
    <div className="w-full max-w-5xl overflow-hidden rounded-[2rem] border border-line bg-white shadow-[0_30px_80px_-50px_rgba(19,58,39,0.5)]">
      <div className="grid lg:grid-cols-[0.92fr_1.08fr]">
        <aside className="relative overflow-hidden bg-forest-900 p-7 text-white sm:p-10">
          <div aria-hidden="true" className="absolute -right-16 -top-20 size-64 rounded-full border border-white/10" />
          <div aria-hidden="true" className="absolute -bottom-24 -left-20 size-72 rounded-full border border-white/10" />
          <div className="relative">
            <span className="grid size-12 place-items-center rounded-2xl bg-lime text-forest-900"><Icon name="seedling" size={24} /></span>
            <p className="mt-8 text-[11px] font-bold uppercase tracking-[0.2em] text-lime-200">Your learning journey</p>
            <h1 className="mt-3 max-w-sm text-4xl font-semibold leading-[1.05] tracking-[-0.04em] sm:text-[2.8rem]">
              Every great journey starts with a little growth.
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-6 text-white/70">
              Your learning journey starts here. Let&apos;s get your space ready — one calm step at a time.
            </p>
            <div className="mt-10 grid grid-cols-3 gap-2">
              {markers.map((item) => (
                <div className="rounded-2xl border border-white/10 bg-white/5 p-3" key={item.key}>
                  <Icon className="text-lime-200" name={item.icon} size={24} />
                  <p className="mt-2 text-[11px] font-semibold text-white/60">{item.label}</p>
                </div>
              ))}
            </div>
          </div>
        </aside>

        <section className="p-6 sm:p-9 lg:p-10">
          <div className="flex items-center justify-between gap-4">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-forest-700">Get set up</p>
            <p className="text-xs font-semibold text-ink-muted">{stepIndex + 1} of 3</p>
          </div>
          <div className="mt-3 flex gap-1.5" aria-label={`Step ${stepIndex + 1} of 3`}>
            {steps.map((item, index) => (
              <span className={`h-1.5 flex-1 rounded-full ${index <= stepIndex ? "bg-forest-800" : "bg-line"}`} key={item.key} />
            ))}
          </div>

          {error ? <p className="mt-5 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{error}</p> : null}

          {step === "welcome" ? (
            <div className="mt-8">
              <span className="inline-flex items-center gap-2 rounded-full bg-surface-muted px-3 py-1 text-[11px] font-bold text-forest-800"><Icon name="leaf" size={16} /> Welcome to NABTA</span>
              <h2 className="mt-4 text-3xl font-extrabold tracking-[-0.04em]">Let&apos;s make this space yours.</h2>
              <p className="mt-3 text-sm leading-6 text-ink-muted">A few quick steps will connect you to your classroom and unlock your learning path. You can pause and return at any time.</p>
              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                {[
                  { icon: "profile" as IconName, title: "Your profile", text: "Pick a name and growth marker." },
                  { icon: "school" as IconName, title: "Your classroom", text: "Join with your teacher’s code." },
                  { icon: "growth" as IconName, title: "Your path", text: "Start learning and growing." },
                ].map((item) => (
                  <div className="rounded-2xl border border-line bg-surface-muted p-3" key={item.title}>
                    <Icon className="text-forest-700" name={item.icon} size={20} />
                    <p className="mt-2 text-sm font-bold">{item.title}</p>
                    <p className="mt-1 text-[11px] leading-5 text-ink-muted">{item.text}</p>
                  </div>
                ))}
              </div>
              <button className="mt-7 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-forest-800 px-5 text-sm font-bold text-white" onClick={() => setStep("profile")} type="button">
                Get started <Icon name="arrow-right" size={16} />
              </button>
            </div>
          ) : null}

          {step === "profile" ? (
            <form action={saveOnboardingProfile} className="mt-8">
              <span className="inline-flex items-center gap-2 rounded-full bg-lime-soft px-3 py-1 text-[11px] font-bold text-forest-800"><Icon name="sprout" size={16} /> Your profile</span>
              <h2 className="mt-4 text-3xl font-extrabold tracking-[-0.04em]">How should we know you?</h2>
              <p className="mt-2 text-sm leading-6 text-ink-muted">Choose the name your teacher will see and a small marker for your learning space.</p>
              <label className="mt-6 block text-sm font-semibold">Display name
                <input className="nb-input mt-2 font-normal" defaultValue={initialName} maxLength={80} name="displayName" required />
              </label>
              <fieldset className="mt-5">
                <legend className="text-sm font-semibold">Your growth marker</legend>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {markers.map((item) => (
                    <label className={`flex cursor-pointer flex-col items-center gap-2 rounded-2xl border p-3 text-xs font-bold ${marker === item.key ? "border-forest-700 bg-lime-soft" : "border-line bg-white"}`} key={item.key}>
                      <input checked={marker === item.key} className="sr-only" name="avatarKey" onChange={() => setMarker(item.key)} type="radio" value={item.key} />
                      <span className={`grid size-10 place-items-center rounded-full ${item.tone}`}><Icon name={item.icon} size={24} /></span>
                      {item.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="mt-7 flex items-center justify-between gap-3">
                <button className="min-h-11 px-2 text-sm font-semibold text-ink-muted" onClick={() => setStep("welcome")} type="button">Back</button>
                <button className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-forest-800 px-5 text-sm font-bold text-white" type="submit">Continue <Icon name="arrow-right" size={16} /></button>
              </div>
            </form>
          ) : null}

          {step === "class" ? (
            <form action={completeStudentRegistration} className="mt-8">
              <input name="avatarKey" type="hidden" value={marker} />
              <input name="displayName" type="hidden" value={initialName} />
              <span className="inline-flex items-center gap-2 rounded-full bg-lime-soft px-3 py-1 text-[11px] font-bold text-forest-800"><Icon name="school" size={16} /> Your classroom</span>
              <h2 className="mt-4 text-3xl font-extrabold tracking-[-0.04em]">Join your class.</h2>
              <p className="mt-2 text-sm leading-6 text-ink-muted">Enter the six-character code from your teacher. Your NABTA lessons stay locked until you belong to an authorized classroom.</p>
              <label className="mt-6 block text-sm font-semibold">Classroom code
                <input autoCapitalize="characters" autoComplete="off" className="nb-input mt-2 font-mono text-lg uppercase tracking-[0.22em]" maxLength={6} minLength={6} name="code" placeholder="ABC123" required />
              </label>
              <div className="mt-4 flex items-start gap-2 rounded-xl bg-surface-muted p-3 text-[11px] leading-5 text-ink-muted"><Icon className="mt-0.5 shrink-0" name="lock" size={16} /> This code is checked securely on NABTA’s server. It cannot unlock another classroom.</div>
              <div className="mt-7 flex items-center justify-between gap-3">
                <button className="min-h-11 px-2 text-sm font-semibold text-ink-muted" onClick={() => setStep("profile")} type="button">Back</button>
                <button className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-forest-800 px-5 text-sm font-bold text-white" type="submit">Join classroom <Icon name="arrow-right" size={16} /></button>
              </div>
            </form>
          ) : null}

          <div className="mt-6 flex items-center justify-center gap-2 text-[11px] font-semibold text-ink-muted"><Icon name={current.icon} size={16} /> Safe, simple, and just for your class.</div>
        </section>
      </div>
    </div>
  );
}
