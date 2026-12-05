import type { Metadata } from "next";

import { SiteFooter } from "@/features/landing/components/site-footer";
import { SiteHeader } from "@/features/landing/components/site-header";

import { PricingExperience } from "./pricing-experience";

export const metadata: Metadata = {
  title: "Pricing | NABTA",
  description: "NABTA plans for schools: Core, Growth and Scale, billed monthly or annually in US dollars.",
};

export default function PricingPage() {
  return (
    <div className="bg-canvas text-ink" data-surface="pricing">
      <SiteHeader />
      <PricingExperience />
      <SiteFooter />
    </div>
  );
}
