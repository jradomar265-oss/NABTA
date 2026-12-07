import type { Metadata } from "next";

import { SiteFooter } from "@/features/landing/components/site-footer";
import { SiteHeader } from "@/features/landing/components/site-header";
import { pricing } from "@/i18n/messages/pricing";
import { getMessages } from "@/i18n/server";

import { PricingExperience } from "./pricing-experience";

export async function generateMetadata(): Promise<Metadata> {
  const { meta } = await getMessages(pricing);
  return { title: meta.title, description: meta.description };
}

export default function PricingPage() {
  return (
    <div className="bg-canvas text-ink" data-surface="pricing">
      <SiteHeader />
      <PricingExperience />
      <SiteFooter />
    </div>
  );
}
