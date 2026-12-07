"use client";

import Image from "next/image";
import Link from "next/link";

import { useMessages } from "@/i18n/client";
import { common } from "@/i18n/messages/common";
import { siteUi } from "@/i18n/messages/site-ui";

type BrandMarkProps = {
  size?: number;
  className?: string;
};

/**
 * Approved NABTA symbol. The source artwork is never recolored; it sits on the
 * brand's warm paper tile so the same asset remains legible on light and dark
 * surfaces.
 */
export function BrandMark({ size = 40, className = "" }: BrandMarkProps) {
  return (
    <span
      aria-hidden="true"
      className={`inline-grid shrink-0 place-items-center overflow-hidden rounded-[24%] bg-[#f4f4ea] ring-1 ring-black/[0.06] ${className}`}
      style={{ width: size, height: size }}
    >
      <Image
        alt=""
        className="block h-full w-full object-contain"
        height={size}
        src="/brand/nabta-mark-v2.png"
        width={size}
      />
    </span>
  );
}

type BrandLockupProps = {
  size?: number;
  href?: string;
  className?: string;
  wordmarkClassName?: string;
  subtitle?: string;
};

/** Central NABTA lockup: approved symbol + the wordmark (NABTA in English, نَبْتَة in Arabic). */
export function BrandLockup({
  size = 40,
  href = "/",
  className = "",
  wordmarkClassName = "",
  subtitle,
}: BrandLockupProps) {
  const { brandHome } = useMessages(siteUi);
  const { brandName } = useMessages(common);
  return (
    <Link aria-label={brandHome} className={`inline-flex min-h-11 items-center gap-2.5 ${className}`} href={href}>
      <BrandMark size={size} />
      <span className="min-w-0">
        <span className={`block text-lg font-semibold leading-tight text-ink ${wordmarkClassName}`}>
          {brandName}
        </span>
        {subtitle ? <span className="mt-0.5 block truncate text-xs font-semibold text-ink-muted">{subtitle}</span> : null}
      </span>
    </Link>
  );
}
