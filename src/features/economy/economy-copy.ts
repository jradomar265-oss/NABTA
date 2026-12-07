/** Same values as Locale in src/i18n/config.ts; kept local so scripts/phase8 can import this file directly. */
export type EconomyLocale = "en" | "ar";

export type EconomyCopy = {
  eyebrow: string;
  title: string;
  intro: string;
  walletLabel: string;
  walletHint: string;
  learningLabel: string;
  learningHint: string;
  walletUnavailableTitle: string;
  walletUnavailableBody: string;
  learningUnavailable: string;
  catalogueTitle: string;
  catalogueDescription: string;
  catalogueEmptyTitle: string;
  catalogueEmptyBody: string;
  shopDisabledTitle: string;
  shopDisabledBody: string;
  shopUnavailableTitle: string;
  shopUnavailableBody: string;
  retryLabel: string;
  retryAriaLabel: (section: string) => string;
  catalogueUnavailableTitle: string;
  catalogueUnavailableBody: string;
  purchasesDeferred: string;
  inventoryTitle: string;
  inventoryDescription: string;
  inventoryEmptyTitle: string;
  inventoryEmptyBody: string;
  inventoryUnavailableTitle: string;
  inventoryUnavailableBody: string;
  inventoryDeferred: string;
  ownedCount: (count: number) => string;
  kindLabel: (kind: string) => string;
  historyTitle: string;
  historyDescription: string;
  historyEmptyTitle: string;
  historyEmptyBody: string;
  historyUnavailableTitle: string;
  historyUnavailableBody: string;
  historyCredit: string;
  historyDebit: string;
  historyOlder: string;
  historyNewer: string;
  historyPageLabel: (page: number) => string;
  sourceLabel: (source: string) => string;
  loadingLabel: string;
  priceLabel: string;
  unavailableValue: string;
};

const en: EconomyCopy = {
  eyebrow: "Economy",
  title: "Shop",
  intro: "A clear view of what you have earned and what is available. Nothing is spent here yet.", // i18n-ignore (English half of a bilingual table)
  walletLabel: "Wallet XP", // i18n-ignore (English half of a bilingual table)
  walletHint: "Separate from Learning XP", // i18n-ignore (English half of a bilingual table)
  learningLabel: "Learning XP", // i18n-ignore (English half of a bilingual table)
  learningHint: "Your learning progress score — not spendable", // i18n-ignore (English half of a bilingual table)
  walletUnavailableTitle: "Wallet XP is unavailable", // i18n-ignore (English half of a bilingual table)
  walletUnavailableBody: "We could not read your wallet. Nothing has been changed or spent.", // i18n-ignore (English half of a bilingual table)
  learningUnavailable: "Learning XP could not be loaded.", // i18n-ignore (English half of a bilingual table)
  catalogueTitle: "Available items", // i18n-ignore (English half of a bilingual table)
  catalogueDescription: "Items approved for your classroom appear here.", // i18n-ignore (English half of a bilingual table)
  catalogueEmptyTitle: "The shop is empty", // i18n-ignore (English half of a bilingual table)
  catalogueEmptyBody: "No catalogue items or prices have been approved. Nothing can be purchased yet.", // i18n-ignore (English half of a bilingual table)
  shopDisabledTitle: "The classroom shop is off", // i18n-ignore (English half of a bilingual table)
  shopDisabledBody: "Your teacher has not enabled the shop for this classroom. You can still view your wallet and activity.", // i18n-ignore (English half of a bilingual table)
  shopUnavailableTitle: "Shop availability could not be loaded", // i18n-ignore (English half of a bilingual table)
  shopUnavailableBody: "We could not confirm whether the classroom shop is enabled. Your wallet and activity are still available.", // i18n-ignore (English half of a bilingual table)
  retryLabel: "Try again", // i18n-ignore (English half of a bilingual table)
  retryAriaLabel: (section) => `Try loading ${section} again`, // i18n-ignore (English half of a bilingual table)
  catalogueUnavailableTitle: "Items could not be loaded", // i18n-ignore (English half of a bilingual table)
  catalogueUnavailableBody: "The catalogue is temporarily unavailable. No purchase has been made.", // i18n-ignore (English half of a bilingual table)
  purchasesDeferred: "Purchases are not available yet.", // i18n-ignore (English half of a bilingual table)
  inventoryTitle: "Your inventory", // i18n-ignore (English half of a bilingual table)
  inventoryDescription: "Items you own, once purchases are available.", // i18n-ignore (English half of a bilingual table)
  inventoryEmptyTitle: "No items owned", // i18n-ignore (English half of a bilingual table)
  inventoryEmptyBody: "Items you own will appear here after purchases are approved.", // i18n-ignore (English half of a bilingual table)
  inventoryUnavailableTitle: "Inventory could not be loaded", // i18n-ignore (English half of a bilingual table)
  inventoryUnavailableBody: "Your inventory is temporarily unavailable. Nothing has been changed.", // i18n-ignore (English half of a bilingual table)
  inventoryDeferred: "Item details are not available yet.", // i18n-ignore (English half of a bilingual table)
  ownedCount: (count) => `${count} owned item${count === 1 ? "" : "s"}`,
  kindLabel: (kind) => {
    switch (kind) {
      case "avatar_accessory": return "Avatar accessory"; // i18n-ignore (English half of a bilingual table)
      case "profile_theme": return "Profile theme"; // i18n-ignore (English half of a bilingual table)
      case "badge": return "Badge";
      case "title": return "Title";
      default: return "Item";
    }
  },
  historyTitle: "Wallet activity", // i18n-ignore (English half of a bilingual table)
  historyDescription: "Credits and debits recorded in your wallet.", // i18n-ignore (English half of a bilingual table)
  historyEmptyTitle: "No wallet activity yet", // i18n-ignore (English half of a bilingual table)
  historyEmptyBody: "Credits and debits will appear here when the economy is active.", // i18n-ignore (English half of a bilingual table)
  historyUnavailableTitle: "Wallet activity could not be loaded", // i18n-ignore (English half of a bilingual table)
  historyUnavailableBody: "Your wallet history is temporarily unavailable. Nothing has been changed.", // i18n-ignore (English half of a bilingual table)
  historyCredit: "Credit",
  historyDebit: "Debit",
  historyOlder: "Older activity", // i18n-ignore (English half of a bilingual table)
  historyNewer: "Newer activity", // i18n-ignore (English half of a bilingual table)
  historyPageLabel: (page) => `Page ${page}`,
  sourceLabel: (source) => {
    switch (source) {
      case "assessment_award_event": return "Assessment award"; // i18n-ignore (English half of a bilingual table)
      case "shop_purchase": return "Shop purchase"; // i18n-ignore (English half of a bilingual table)
      case "admin_adjustment": return "Adjustment";
      default: return "Wallet entry"; // i18n-ignore (English half of a bilingual table)
    }
  },
  loadingLabel: "Loading shop", // i18n-ignore (English half of a bilingual table)
  priceLabel: "Price",
  unavailableValue: "—",
};

const ar: EconomyCopy = {
  eyebrow: "الاقتصاد",
  title: "المتجر",
  intro: "هنا ترى بوضوح ما كسبته وما هو متاح. لا يُنفق أي شيء هنا بعد.",
  walletLabel: "XP المحفظة",
  walletHint: "منفصل عن XP التعلّم",
  learningLabel: "XP التعلّم",
  learningHint: "مقياس تقدّمك في التعلّم، ولا يمكن إنفاقه",
  walletUnavailableTitle: "XP المحفظة غير متاح",
  walletUnavailableBody: "تعذّرت قراءة محفظتك. لم يتغيّر أو يُنفق أي شيء.",
  learningUnavailable: "تعذّر تحميل XP التعلّم.",
  catalogueTitle: "العناصر المتاحة",
  catalogueDescription: "تظهر هنا العناصر المعتمدة لفصلك.",
  catalogueEmptyTitle: "المتجر فارغ",
  catalogueEmptyBody: "لم يُعتمد أي عنصر أو سعر بعد. لا يمكن شراء أي شيء الآن.",
  shopDisabledTitle: "متجر الفصل مغلق",
  shopDisabledBody: "لم يفعّل معلمك المتجر لهذا الفصل. ما زال بإمكانك رؤية محفظتك ونشاطك.",
  shopUnavailableTitle: "تعذّر تحميل حالة المتجر",
  shopUnavailableBody: "تعذّر التأكد من تفعيل متجر الفصل. محفظتك ونشاطك ما زالا متاحين.",
  retryLabel: "حاول مرة أخرى",
  retryAriaLabel: (section) => `حاول تحميل ${section} مرة أخرى`,
  catalogueUnavailableTitle: "تعذّر تحميل العناصر",
  catalogueUnavailableBody: "قائمة العناصر غير متاحة مؤقتًا. لم تجرِ أي عملية شراء.",
  purchasesDeferred: "الشراء غير متاح بعد.",
  inventoryTitle: "مقتنياتك",
  inventoryDescription: "العناصر التي تملكها، بعد أن يصبح الشراء متاحًا.",
  inventoryEmptyTitle: "لا تملك عناصر بعد",
  inventoryEmptyBody: "ستظهر العناصر التي تملكها هنا بعد اعتماد الشراء.",
  inventoryUnavailableTitle: "تعذّر تحميل مقتنياتك",
  inventoryUnavailableBody: "مقتنياتك غير متاحة مؤقتًا. لم يتغيّر أي شيء.",
  inventoryDeferred: "تفاصيل العناصر غير متاحة بعد.",
  ownedCount: (count) => {
    if (count === 0) return "لا توجد عناصر مملوكة";
    if (count === 1) return "عنصر واحد مملوك";
    if (count === 2) return "عنصران مملوكان";
    const remainder = count % 100;
    if (remainder >= 3 && remainder <= 10) return `${count} عناصر مملوكة`;
    if (remainder >= 11 && remainder <= 99) return `${count} عنصرًا مملوكًا`;
    return `${count} عنصر مملوك`;
  },
  kindLabel: (kind) => {
    switch (kind) {
      case "avatar_accessory": return "إكسسوار للصورة الرمزية";
      case "profile_theme": return "سمة للملف الشخصي";
      case "badge": return "شارة";
      case "title": return "لقب";
      default: return "عنصر";
    }
  },
  historyTitle: "نشاط المحفظة",
  historyDescription: "ما أُضيف إلى محفظتك وما خُصم منها.",
  historyEmptyTitle: "لا يوجد نشاط بعد",
  historyEmptyBody: "ستظهر عمليات الإضافة والخصم هنا حين يبدأ العمل بالمحفظة.",
  historyUnavailableTitle: "تعذّر تحميل نشاط المحفظة",
  historyUnavailableBody: "سجلّ محفظتك غير متاح مؤقتًا. لم يتغيّر أي شيء.",
  historyCredit: "إضافة",
  historyDebit: "خصم",
  historyOlder: "نشاط أقدم",
  historyNewer: "نشاط أحدث",
  historyPageLabel: (page) => `الصفحة ${page}`,
  sourceLabel: (source) => {
    switch (source) {
      case "assessment_award_event": return "مكافأة تقييم";
      case "shop_purchase": return "شراء من المتجر";
      case "admin_adjustment": return "تعديل إداري";
      default: return "حركة محفظة";
    }
  },
  loadingLabel: "جارٍ تحميل المتجر",
  priceLabel: "السعر",
  unavailableValue: "—",
};

export const economyCopy: Record<EconomyLocale, EconomyCopy> = { en, ar };

export function getEconomyCopy(locale: EconomyLocale = "en"): EconomyCopy {
  return economyCopy[locale];
}

/** Intl locale for economy numbers and dates. Arabic keeps Latin digits, like intlLocale() in src/i18n/config.ts. */
export function economyIntlLocale(locale: EconomyLocale): string {
  return locale === "ar" ? "ar-u-nu-latn" : "en";
}

export function formatEconomyNumber(value: number, locale: EconomyLocale): string {
  return new Intl.NumberFormat(economyIntlLocale(locale)).format(value);
}
