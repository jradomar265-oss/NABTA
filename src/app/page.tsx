import { ClosingCta } from "@/features/landing/components/closing-cta";
import { Hero } from "@/features/landing/components/hero";
import { HowItWorks } from "@/features/landing/components/how-it-works";
import { Pillars } from "@/features/landing/components/pillars";
import { SiteFooter } from "@/features/landing/components/site-footer";
import { SiteHeader } from "@/features/landing/components/site-header";
import { StudentsSection } from "@/features/landing/components/students-section";
import { TeachersSection } from "@/features/landing/components/teachers-section";

export default function Home() {
  return (
    <div className="min-h-screen bg-canvas text-ink surface-gradient" data-surface="landing">
      <a
        className="sr-only rounded-lg bg-surface px-4 text-sm font-bold shadow-[var(--shadow-soft)] focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center"
        href="#main"
      >
        Skip to content
      </a>

      <SiteHeader />

      <main id="main">
        <Hero />
        <Pillars />
        <StudentsSection />
        <TeachersSection />
        <HowItWorks />
        <ClosingCta />
      </main>

      <SiteFooter />
    </div>
  );
}
