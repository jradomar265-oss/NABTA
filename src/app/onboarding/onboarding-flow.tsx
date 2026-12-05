"use client";

import { useRef, useState } from "react";

import { completeStudentRegistration, saveOnboardingProfile } from "@/app/actions/learning";
import { PendingSubmitButton } from "@/components/ui/pending-submit-button";
import { Icon, type IconName } from "@/components/ui/icon";

type Step = "welcome" | "profile" | "class";

const markers: { key: "sprout" | "sun" | "leaf"; icon: IconName; label: string }[] = [
  { key: "sprout", icon: "sprout", label: "Sprout" },
  { key: "sun", icon: "sun", label: "Sun" },
  { key: "leaf", icon: "leaf", label: "Leaf" },
];

const steps: { key: Step; icon: IconName }[] = [
  { key: "welcome", icon: "star" },
  { key: "profile", icon: "profile" },
  { key: "class", icon: "school" },
];

const LEAF = "M2 56C8 18 48 0 108 8C104 50 56 72 2 56Z";
const BACK = "min-h-12 rounded-full px-4 text-sm font-medium text-ink-soft";

/** Three short steps. Each one grows a leaf on the plant the student meets again on their home screen. */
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
  const heading = useRef<HTMLHeadingElement>(null);
  const stepIndex = steps.findIndex((item) => item.key === step);
  const current = markers.find((item) => item.key === marker) ?? markers[0];
  const leafTone = (index: number) => (index < stepIndex ? "fill-lime-500" : index === stepIndex ? "fill-gold-300" : "fill-plant-700");

  function go(next: Step) {
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  }

  return (
    <div className="grid w-full overflow-hidden rounded-xl border border-line bg-surface lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div aria-hidden="true" className="bg-forest-700 px-5 py-4 text-white lg:grid lg:place-items-center lg:p-8">
        <div className="flex items-center justify-center gap-3 lg:hidden">
          {steps.map((item, index) => (
            <span className="relative grid h-12 w-20 place-items-center text-charcoal" key={item.key}>
              <svg className="absolute inset-0 size-full" viewBox="0 0 112 68"><path className={leafTone(index)} d={LEAF} /></svg>
              <Icon className={index > stepIndex ? "relative text-lime-100" : "relative"} name={index < stepIndex ? "check" : item.icon} size={20} />
            </span>
          ))}
        </div>
        <div className="max-lg:hidden">
          <div className="plant" style={{ "--leaves": 3 } as React.CSSProperties}>
            <svg className="plant-stem" fill="none" viewBox="0 0 320 328">
              <ellipse className="fill-forest-900" cx="160" cy="312" rx="120" ry="14" />
              <path className="stroke-lime-500" d="M160 310V111" pathLength={1} strokeLinecap="round" strokeWidth="7" />
            </svg>
            <span className="plant-tip text-gold-300" style={{ "--i": 3 } as React.CSSProperties}><Icon name={current.icon} size={28} /></span>
            {steps.map((item, index) => (
              <span className="plant-leaf" data-side={index % 2 === 0 ? "right" : "left"} key={item.key} style={{ "--i": index } as React.CSSProperties}>
                <svg className="leaf" viewBox="0 0 112 68"><path className={`transition-colors duration-300 ${leafTone(index)}`} d={LEAF} /></svg>
                <span className={index > stepIndex ? "text-lime-100" : "text-charcoal"}><Icon name={index < stepIndex ? "check" : item.icon} size={24} /></span>
              </span>
            ))}
          </div>
        </div>
      </div>

      <section className="p-5 sm:p-8 lg:min-h-112">
        <p className="text-sm text-ink-muted">Step {stepIndex + 1} of 3</p>
        {error ? <p className="mt-3 rounded-lg bg-danger-50 px-4 py-3 text-sm text-danger-700" role="alert">{error}</p> : null}

        {step === "welcome" ? (
          <div>
            <h1 className="s-title mt-2 outline-none" ref={heading} tabIndex={-1}>Let&apos;s make this space yours</h1>
            <p className="mt-3 max-w-prose text-base leading-7 text-ink-soft">Choose your name, then join your class with the code from your teacher. You can stop and come back at any time.</p>
            <button className="pop mt-7" onClick={() => go("profile")} type="button">Get started</button>
          </div>
        ) : null}

        {step === "profile" ? (
          <form action={saveOnboardingProfile}>
            <h1 className="s-title mt-2 outline-none" ref={heading} tabIndex={-1}>What should we call you?</h1>
            <label className="mt-6 block text-sm font-semibold text-ink">Display name
              <input autoComplete="name" className="nb-input mt-2 font-normal" defaultValue={initialName} maxLength={80} name="displayName" required />
            </label>
            <p className="mt-2 text-sm text-ink-muted">Your teacher sees this name.</p>
            <fieldset className="mt-5">
              <legend className="text-sm font-semibold text-ink">Pick your marker</legend>
              <div className="mt-2 grid grid-cols-3 gap-3">
                {markers.map((item) => (
                  <label className="answer flex-col justify-center text-center" key={item.key}>
                    <input checked={marker === item.key} className="sr-only" name="avatarKey" onChange={() => setMarker(item.key)} type="radio" value={item.key} />
                    <Icon name={item.icon} size={28} />
                    {item.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="mt-7 flex items-center justify-between gap-3">
              <button className={BACK} onClick={() => go("welcome")} type="button">Back</button>
              <PendingSubmitButton className="pop" pendingLabel="Saving…">Continue</PendingSubmitButton>
            </div>
          </form>
        ) : null}

        {step === "class" ? (
          <form action={completeStudentRegistration}>
            <input name="avatarKey" type="hidden" value={marker} />
            <input name="displayName" type="hidden" value={initialName} />
            <h1 className="s-title mt-2 outline-none" ref={heading} tabIndex={-1}>Join your class</h1>
            <p className="mt-3 text-base leading-7 text-ink-soft">Your lessons open as soon as you join.</p>
            <label className="mt-6 block text-sm font-semibold text-ink">Class code
              <input autoCapitalize="characters" autoComplete="off" className="nb-input mt-2 uppercase" maxLength={6} minLength={6} name="code" required />
            </label>
            <p className="mt-2 text-sm text-ink-muted">Six letters and numbers. Ask your teacher if you do not have it.</p>
            <div className="mt-7 flex items-center justify-between gap-3">
              <button className={BACK} onClick={() => go("profile")} type="button">Back</button>
              <PendingSubmitButton className="pop" pendingLabel="Joining…">Join class</PendingSubmitButton>
            </div>
          </form>
        ) : null}
      </section>
    </div>
  );
}