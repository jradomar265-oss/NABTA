"use client";

import Link from "next/link";
import { useState } from "react";

const PLANS = [
	{
		name: "Classroom",
		audience: "For one classroom",
		summary: "A structured learning experience for a teacher and their students.",
		features: [
			"One classroom",
			"Lesson and challenge workflow",
			"Student learning paths",
			"Teacher evidence and analytics",
		],
	},
	{
		name: "School",
		audience: "For a growing school",
		summary: "Coordinate teachers and learning across a school community.",
		features: [
			"Multiple classrooms",
			"Teacher account management",
			"School-wide overview",
			"Centralized school administration",
		],
		featured: true,
	},
	{
		name: "District",
		audience: "For districts and networks",
		summary: "A scalable operating model for coordinated educational delivery.",
		features: [
			"Multiple schools",
			"Portfolio-level reporting",
			"Dedicated rollout planning",
			"Implementation support",
		],
	},
] as const;

const COMPARISON = [
	["Student learning paths", "Included", "Included", "Included"],
	["Teacher lesson and evidence tools", "Included", "Included", "Included"],
	["Teacher account management", "—", "Included", "Included"],
	["School administration", "—", "Included", "Included"],
	["Multiple-school reporting", "—", "—", "Included"],
	["Implementation support", "Self-service", "Guided", "Dedicated"],
] as const;

export function PricingExperience() {
	const [billing, setBilling] = useState<"monthly" | "annual">("annual");

	return (
		<main className="min-h-screen bg-canvas text-ink" data-surface="landing">
			<section className="border-b border-line bg-[linear-gradient(180deg,var(--color-mint-50)_0%,var(--color-canvas)_100%)]">
				<div className="mx-auto w-full max-w-[75rem] px-5 pb-14 pt-16 sm:px-10 sm:pb-18 sm:pt-20">
					<p className="t-micro text-plant-600">Plans for real classrooms</p>
					<h1 className="mt-4 max-w-[18ch] text-[40px] font-extrabold leading-[1.02] tracking-[-0.04em] sm:text-[56px]">
						Choose the scale that fits your school.
					</h1>
					<p className="mt-5 max-w-[55ch] text-[16px] leading-7 text-ink-soft">
						NABTA pricing is confirmed through a school conversation. No commercial
						prices are published here until they are approved.
					</p>

					<div
						className="mt-8 flex w-fit items-center rounded-full border border-line bg-surface p-1"
						aria-label="Billing period"
					>
						{(["monthly", "annual"] as const).map((period) => (
							<button
								aria-pressed={billing === period}
								className={`min-h-10 rounded-full px-4 text-[13px] font-extrabold transition-colors ${
									billing === period
										? "bg-plant-600 text-white"
										: "text-ink-muted hover:text-ink"
								}`}
								key={period}
								onClick={() => setBilling(period)}
								type="button"
							>
								{period === "monthly" ? "Monthly" : "Annual"}
							</button>
						))}
					</div>
					{billing === "annual" ? (
						<p className="mt-3 text-[12px] font-semibold text-ink-muted">
							Annual terms can be discussed during school onboarding.
						</p>
					) : (
						<p className="mt-3 text-[12px] font-semibold text-ink-muted">
							Monthly terms can be discussed during school onboarding.
						</p>
					)}
				</div>
			</section>

			<section className="py-12 sm:py-16">
				<div className="mx-auto w-full max-w-[75rem] px-5 sm:px-10">
					<div className="grid gap-5 lg:grid-cols-3">
						{PLANS.map((plan) => (
							<article
								className={`relative flex min-h-[380px] flex-col rounded-[1.5rem] border p-6 sm:p-7 ${
									"featured" in plan
										? "border-plant-300 bg-white shadow-[var(--shadow-lift)]"
										: "border-line bg-surface"
								}`}
								key={plan.name}
							>
								{"featured" in plan ? (
									<span className="absolute end-5 top-5 rounded-full bg-plant-50 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-plant-700">
										Most relevant for schools
									</span>
								) : null}
								<p className="t-micro text-plant-600">{plan.audience}</p>
								<h2 className="mt-3 text-[24px] font-extrabold tracking-[-0.02em]">
									{plan.name}
								</h2>
								<p className="mt-3 text-[14px] leading-6 text-ink-muted">
									{plan.summary}
								</p>
								<div className="mt-7 border-y border-line py-5">
									<p className="text-[12px] font-extrabold uppercase tracking-[0.12em] text-ink-muted">
										Commercial terms
									</p>
									<p className="mt-2 text-[22px] font-extrabold text-ink">
										Pricing on request
									</p>
									<p className="mt-1 text-[12px] leading-5 text-ink-muted">
										No billing is activated on this page.
									</p>
								</div>
								<ul className="mt-5 space-y-2.5">
									{plan.features.map((feature) => (
										<li
											className="flex items-start gap-2.5 text-[13px] leading-6 text-ink-soft"
											key={feature}
										>
											<span
												aria-hidden="true"
												className="mt-1 grid size-4 shrink-0 place-items-center rounded-full bg-leaf-100 text-[10px] font-black text-leaf-700"
											>
												✓
											</span>
											{feature}
										</li>
									))}
								</ul>
								<Link
									className="mt-auto flex min-h-12 items-center justify-center rounded-xl bg-plant-600 px-5 text-[14px] font-extrabold text-white hover:bg-plant-700"
									href="/login"
								>
									Discuss school terms
								</Link>
							</article>
						))}
					</div>
				</div>
			</section>

			<section className="border-y border-line bg-surface py-12 sm:py-16">
				<div className="mx-auto w-full max-w-[75rem] px-5 sm:px-10">
					<div className="max-w-[54ch]">
						<p className="t-micro text-plant-600">Feature comparison</p>
						<h2 className="mt-3 text-[30px] font-extrabold leading-[1.08] tracking-[-0.03em] sm:text-[38px]">
							What changes as you grow
						</h2>
					</div>
					<div className="mt-8 overflow-x-auto rounded-2xl border border-line">
						<table className="w-full min-w-[680px] border-collapse bg-white text-left text-[13px]">
							<thead>
								<tr className="border-b border-line bg-mint-50">
									<th className="px-5 py-4 font-extrabold">Capability</th>
									<th className="px-5 py-4 font-extrabold">Classroom</th>
									<th className="px-5 py-4 font-extrabold text-plant-700">School</th>
									<th className="px-5 py-4 font-extrabold">District</th>
								</tr>
							</thead>
							<tbody>
								{COMPARISON.map((row) => (
									<tr
										className="border-b border-line last:border-b-0"
										key={row[0]}
									>
										{row.map((cell, index) => (
											<td
												className={`px-5 py-4 ${
													index === 0
														? "font-bold text-ink"
														: "text-ink-muted"
												}`}
												key={`${row[0]}-${index}`}
											>
												{cell}
											</td>
										))}
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</div>
			</section>

			<section className="py-12 sm:py-16">
				<div className="mx-auto w-full max-w-[75rem] px-5 sm:px-10">
					<div className="rounded-[2rem] border border-line bg-[linear-gradient(120deg,var(--color-plant-50)_0%,var(--color-canvas)_60%,var(--color-lime-50)_100%)] px-6 py-10 sm:px-10 sm:py-12">
						<h2 className="max-w-[22ch] text-[30px] font-extrabold leading-[1.08] tracking-[-0.03em]">
							Planning a school rollout?
						</h2>
						<p className="mt-4 max-w-[52ch] text-[15px] leading-7 text-ink-soft">
							Discuss teacher access, school structure, implementation needs, and the
							right rollout scope.
						</p>
						<div className="mt-7 flex flex-wrap gap-3">
							<Link
								className="flex min-h-12 items-center justify-center rounded-xl bg-plant-600 px-6 text-[14px] font-extrabold text-white hover:bg-plant-700"
								href="/login"
							>
								Discuss school access
							</Link>
							<Link
								className="flex min-h-12 items-center justify-center rounded-xl border border-line-strong bg-white px-6 text-[14px] font-extrabold text-ink-soft hover:bg-mint-50"
								href="/login"
							>
								Sign in
							</Link>
						</div>
					</div>
				</div>
			</section>
		</main>
	);
}
