import { BrandMark } from "@/components/brand/nabta-logo";

export default function Loading() {
  return (
    <div aria-busy="true" aria-live="polite" className="grid min-h-screen place-items-center bg-canvas px-6 text-center">
      <div>
        <BrandMark className="mx-auto" size={56} />
        <p className="mt-4 text-[13px] font-bold tracking-[0.16em] text-ink-muted">NABTA</p>
        <span className="sr-only">Loading NABTA</span>
      </div>
    </div>
  );
}
