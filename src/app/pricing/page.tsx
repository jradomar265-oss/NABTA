import type { Metadata } from "next";

import { PricingExperience } from "./pricing-experience";
import { SiteFooter } from "@/features/landing/components/site-footer";
import { SiteHeader } from "@/features/landing/components/site-header";

export const metadata: Metadata = {
  title: "Pricing | NABTA",
  description: "School-focused NABTA plans and pricing terms.",
};

export default function PricingPage() {
  return (
    <>
      <SiteHeader />
      <PricingExperience />
      <SiteFooter />
    </>
  );
}
