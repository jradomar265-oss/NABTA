import Link from "next/link";

export function ClosingCta() {
  return (
    <section aria-labelledby="closing-title" className="py-8 sm:py-12">
      <div className="mx-auto w-full max-w-[75rem] px-5 sm:px-10">
        <div className="relative overflow-hidden rounded-[2rem] border border-line bg-[radial-gradient(120%_140%_at_88%_10%,var(--color-lime-50)_0%,transparent_55%),linear-gradient(120deg,var(--color-plant-50)_0%,var(--color-canvas)_60%)] px-6 py-10 sm:px-10 sm:py-14">
          <div className="relative">
            <p className="t-micro text-plant-600">Start here</p>
            <h2 className="mt-3 max-w-[20ch] text-[30px] font-extrabold leading-[1.08] tracking-[-0.03em] sm:text-[38px]" id="closing-title">
              Ready to see where learning can grow?
            </h2>
            <p className="mt-4 max-w-[46ch] text-[15px] leading-7 text-ink-soft">
              Enter NABTA as a student or a teacher. Your account decides where you land.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link className="press inline-flex min-h-12 items-center justify-center rounded-xl bg-plant-600 px-6 text-[14px] font-extrabold text-white hover:bg-plant-700" href="/login">
                Enter NABTA
              </Link>
              <Link className="press inline-flex min-h-12 items-center justify-center rounded-xl border border-line-strong px-6 text-[14px] font-extrabold text-ink-soft hover:bg-mint-50 hover:text-ink" href="/login">
                Sign in to an existing account
              </Link>
            </div>
          </div>
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 -right-14 size-[220px] rounded-full bg-[radial-gradient(circle_at_35%_30%,#f2ffd0_0%,var(--color-lime-400)_38%,var(--color-lime-500)_62%,rgba(199,240,74,0)_74%)] opacity-75 sm:size-[340px] sm:opacity-90" />
        </div>
      </div>
    </section>
  );
}
