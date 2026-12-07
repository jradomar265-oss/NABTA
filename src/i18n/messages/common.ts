import { defineMessages } from "../define";

/** Words used across every area: actions, states, roles, the language switcher. */
export const common = defineMessages({
  en: {
    brandName: "NABTA",
    brandTagline: "Plant (learn) · Grow (understand) · Bear fruit (excel)",
    metaDescription: "A student-first learning platform.",
    language: {
      label: "Language",
      /** aria-label of the switcher, in the current language, naming the other one. */
      switchTo: "Change the language to Arabic",
    },
    actions: {
      signIn: "Sign in",
      signOut: "Sign out",
      save: "Save",
      cancel: "Cancel",
      close: "Close",
      back: "Back",
      next: "Next",
      continue: "Continue",
      confirm: "Confirm",
      delete: "Delete",
      edit: "Edit",
      open: "Open",
      retry: "Try again",
      copy: "Copy",
      copied: "Copied",
      menu: "Menu",
      more: "More",
      seeAll: "See all",
    },
    states: {
      loading: "Loading NABTA",
      saving: "Saving…",
      working: "Working…",
      noData: "No data yet",
      none: "None",
      optional: "optional",
    },
    roles: {
      owner: "Owner",
      admin: "Admin",
      teacher: "Teacher",
      student: "Student",
    },
    errors: {
      generic: "Something went wrong. Please try again.",
      notFound: "This page does not exist.",
    },
    /** Display words for the stored true/false options; the stored values stay "True"/"False". */
    answers: {
      true: "True",
      false: "False",
    },
  },
  ar: {
    brandName: "نَبْتَة",
    brandTagline: "اِغْرِسْ (تَعَلَّمْ) · اُنْمُ (افْهَمْ) · أَثْمِرْ (تَفَوَّقْ)",
    metaDescription: "منصة تعلّم تضع الطالب أولًا.",
    language: {
      label: "اللغة",
      switchTo: "تغيير اللغة إلى الإنجليزية",
    },
    actions: {
      signIn: "تسجيل الدخول",
      signOut: "تسجيل الخروج",
      save: "حفظ",
      cancel: "إلغاء",
      close: "إغلاق",
      back: "رجوع",
      next: "التالي",
      continue: "متابعة",
      confirm: "تأكيد",
      delete: "حذف",
      edit: "تعديل",
      open: "فتح",
      retry: "حاول مرة أخرى",
      copy: "نسخ",
      copied: "نُسخ",
      menu: "القائمة",
      more: "المزيد",
      seeAll: "عرض الكل",
    },
    states: {
      loading: "جارٍ تحميل NABTA",
      saving: "جارٍ الحفظ…",
      working: "جارٍ العمل…",
      noData: "لا بيانات بعد",
      none: "لا شيء",
      optional: "اختياري",
    },
    roles: {
      owner: "المالك",
      admin: "المدير",
      teacher: "المعلم",
      student: "الطالب",
    },
    errors: {
      generic: "حدث خطأ ما. حاول مرة أخرى.",
      notFound: "هذه الصفحة غير موجودة.",
    },
    answers: {
      true: "صح",
      false: "خطأ",
    },
  },
});
