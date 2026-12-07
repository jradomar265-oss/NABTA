import { defineMessages } from "../define";

/**
 * The teacher's classroom shop switch (src/features/economy/components/classroom-shop-settings-panel.tsx)
 * and the notices of its server action. The student shop's own words live in
 * src/features/economy/economy-copy.ts, which scripts/phase8 imports directly.
 */
export const studentEconomy = defineMessages({
  en: {
    panel: {
      title: "Classroom shop",
      body: "Control whether students in this classroom can open the shop. The setting is off by default. Turning it on does not add items, prices, purchases or Wallet XP.",
      on: "Shop on",
      off: "Shop off",
      unavailableTitle: "Shop setting could not be loaded",
      unavailableBody: "The classroom setting is temporarily unavailable. Nothing has been changed.",
      retryLabel: "Try loading the classroom shop setting again",
      retry: "Try again",
      confirm: "I understand this changes the classroom shop setting only. It does not fund wallets, create a catalogue, make a purchase or award XP.",
      saving: "Saving…",
      disable: "Disable shop",
      enable: "Enable shop",
      willDisable: "The classroom setting will be saved as disabled.",
      willEnable: "The classroom setting will be saved as enabled.",
    },
    action: {
      confirmFirst: "Confirm the shop setting change before continuing.",
      notFound: "That classroom could not be found.",
      failed: "The shop setting could not be updated. Nothing was changed.",
      saved: "Classroom shop setting saved.",
    },
  },
  ar: {
    panel: {
      title: "متجر الفصل",
      body: "تحكّم في إمكانية فتح طلاب هذا الفصل للمتجر. الإعداد مُطفأ افتراضيًا. تشغيله لا يضيف عناصر أو أسعارًا أو عمليات شراء أو XP للمحفظة.",
      on: "المتجر مفعّل",
      off: "المتجر مُطفأ",
      unavailableTitle: "تعذّر تحميل إعداد المتجر",
      unavailableBody: "إعداد الفصل غير متاح مؤقتًا. لم يتغيّر أي شيء.",
      retryLabel: "حاول تحميل إعداد متجر الفصل مرة أخرى",
      retry: "حاول مرة أخرى",
      confirm: "أفهم أن هذا يغيّر إعداد متجر الفصل فقط. لا يضيف رصيدًا إلى المحافظ، ولا ينشئ قائمة عناصر، ولا يُجري عملية شراء، ولا يمنح XP.",
      saving: "جارٍ الحفظ…",
      disable: "أطفئ المتجر",
      enable: "فعّل المتجر",
      willDisable: "سيُحفظ إعداد الفصل على أنه مُطفأ.",
      willEnable: "سيُحفظ إعداد الفصل على أنه مفعّل.",
    },
    action: {
      confirmFirst: "أكّد تغيير إعداد المتجر قبل المتابعة.",
      notFound: "تعذّر العثور على هذا الفصل.",
      failed: "تعذّر تحديث إعداد المتجر. لم يتغيّر أي شيء.",
      saved: "حُفظ إعداد متجر الفصل.",
    },
  },
});
