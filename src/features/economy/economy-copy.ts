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
  intro: "A clear view of what you have earned and what is available. Nothing is spent here yet.",
  walletLabel: "Wallet XP",
  walletHint: "Separate from Learning XP",
  learningLabel: "Learning XP",
  learningHint: "Your learning progress score — not spendable",
  walletUnavailableTitle: "Wallet XP is unavailable",
  walletUnavailableBody: "We could not read your wallet. Nothing has been changed or spent.",
  learningUnavailable: "Learning XP could not be loaded.",
  catalogueTitle: "Available items",
  catalogueDescription: "Items approved for your classroom appear here.",
  catalogueEmptyTitle: "The shop is empty",
  catalogueEmptyBody: "No catalogue items or prices have been approved. Nothing can be purchased yet.",
  shopDisabledTitle: "The classroom shop is off",
  shopDisabledBody: "Your teacher has not enabled the shop for this classroom. You can still view your wallet and activity.",
  shopUnavailableTitle: "Shop availability could not be loaded",
  shopUnavailableBody: "We could not confirm whether the classroom shop is enabled. Your wallet and activity are still available.",
  retryLabel: "Try again",
  retryAriaLabel: (section) => `Try loading ${section} again`,
  catalogueUnavailableTitle: "Items could not be loaded",
  catalogueUnavailableBody: "The catalogue is temporarily unavailable. No purchase has been made.",
  purchasesDeferred: "Purchases are not available yet.",
  inventoryTitle: "Your inventory",
  inventoryDescription: "Items you own, once purchases are available.",
  inventoryEmptyTitle: "No items owned",
  inventoryEmptyBody: "Items you own will appear here after purchases are approved.",
  inventoryUnavailableTitle: "Inventory could not be loaded",
  inventoryUnavailableBody: "Your inventory is temporarily unavailable. Nothing has been changed.",
  inventoryDeferred: "Item details are not available yet.",
  ownedCount: (count) => `${count} owned item${count === 1 ? "" : "s"}`,
  kindLabel: (kind) => {
    switch (kind) {
      case "avatar_accessory": return "Avatar accessory";
      case "profile_theme": return "Profile theme";
      case "badge": return "Badge";
      case "title": return "Title";
      default: return "Item";
    }
  },
  historyTitle: "Wallet activity",
  historyDescription: "Credits and debits recorded in your wallet.",
  historyEmptyTitle: "No wallet activity yet",
  historyEmptyBody: "Credits and debits will appear here when the economy is active.",
  historyUnavailableTitle: "Wallet activity could not be loaded",
  historyUnavailableBody: "Your wallet history is temporarily unavailable. Nothing has been changed.",
  historyCredit: "Credit",
  historyDebit: "Debit",
  historyOlder: "Older activity",
  historyNewer: "Newer activity",
  historyPageLabel: (page) => `Page ${page}`,
  sourceLabel: (source) => {
    switch (source) {
      case "assessment_award_event": return "Assessment award";
      case "shop_purchase": return "Shop purchase";
      case "admin_adjustment": return "Adjustment";
      default: return "Wallet entry";
    }
  },
  loadingLabel: "Loading shop",
  priceLabel: "Price",
  unavailableValue: "—",
};

const ar: EconomyCopy = {
  eyebrow: "الاقتصاد",
  title: "المتجر",
  intro: "عرض واضح لما كسبته وما هو متاح. لا يتم إنفاق أي شيء هنا بعد.",
  walletLabel: "نقاط المحفظة",
  walletHint: "منفصلة عن نقاط التعلّم",
  learningLabel: "نقاط التعلّم",
  learningHint: "درجة تقدّمك في التعلّم — غير قابلة للإنفاق",
  walletUnavailableTitle: "نقاط المحفظة غير متاحة",
  walletUnavailableBody: "تعذّرت قراءة محفظتك. لم يتم تغيير أو إنفاق أي شيء.",
  learningUnavailable: "تعذّر تحميل نقاط التعلّم.",
  catalogueTitle: "العناصر المتاحة",
  catalogueDescription: "تظهر هنا العناصر المعتمدة لصفّك.",
  catalogueEmptyTitle: "المتجر فارغ",
  catalogueEmptyBody: "لم تتم الموافقة على أي عناصر أو أسعار. لا يمكن الشراء بعد.",
  shopDisabledTitle: "متجر الصف غير مفعّل",
  shopDisabledBody: "لم يفعّل معلمك المتجر لهذا الصف. يمكنك عرض محفظتك ونشاطك.",
  shopUnavailableTitle: "تعذّر تحميل حالة المتجر",
  shopUnavailableBody: "تعذّر التأكد من تفعيل متجر الصف. محفظتك ونشاطك ما زالا متاحين.",
  retryLabel: "إعادة المحاولة",
  retryAriaLabel: (section) => `إعادة محاولة تحميل ${section}`,
  catalogueUnavailableTitle: "تعذّر تحميل العناصر",
  catalogueUnavailableBody: "الكتالوج غير متاح مؤقتاً. لم تتم أي عملية شراء.",
  purchasesDeferred: "الشراء غير متاح بعد.",
  inventoryTitle: "مخزونك",
  inventoryDescription: "العناصر التي تملكها، بعد توفّر الشراء.",
  inventoryEmptyTitle: "لا توجد عناصر مملوكة",
  inventoryEmptyBody: "ستظهر العناصر التي تملكها هنا بعد اعتماد الشراء.",
  inventoryUnavailableTitle: "تعذّر تحميل المخزون",
  inventoryUnavailableBody: "مخزونك غير متاح مؤقتاً. لم يتم تغيير أي شيء.",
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
      case "avatar_accessory": return "إكسسوار الصورة الرمزية";
      case "profile_theme": return "سمة الملف الشخصي";
      case "badge": return "شارة";
      case "title": return "لقب";
      default: return "عنصر";
    }
  },
  historyTitle: "نشاط المحفظة",
  historyDescription: "القيود الدائنة والمدينة المسجّلة في محفظتك.",
  historyEmptyTitle: "لا يوجد نشاط بعد",
  historyEmptyBody: "ستظهر عمليات الإضافة والخصم هنا عند تفعيل الاقتصاد.",
  historyUnavailableTitle: "تعذّر تحميل نشاط المحفظة",
  historyUnavailableBody: "سجل محفظتك غير متاح مؤقتاً. لم يتم تغيير أي شيء.",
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

export function formatEconomyNumber(value: number, locale: EconomyLocale): string {
  return new Intl.NumberFormat(locale === "ar" ? "ar" : "en").format(value);
}
