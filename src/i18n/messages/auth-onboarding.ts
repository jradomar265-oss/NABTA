import { defineMessages } from "../define";

/** Student onboarding (/onboarding) and its completion page (/onboarding/complete). */
export const authOnboarding = defineMessages({
  en: {
    schoolJoined: "You joined the school. Your lessons will open when the school adds you to a class.",
    stepOf: "Step {n} of {total}",
    markers: { sprout: "Sprout", sun: "Sun", leaf: "Leaf" },
    welcome: {
      title: "Let's make this space yours",
      body: "Choose your name, then join your class with the code from your teacher. You can stop and come back at any time.",
      start: "Get started",
    },
    profile: {
      title: "What should we call you?",
      displayName: "Display name",
      teacherSees: "Your teacher sees this name.",
      marker: "Pick your marker",
    },
    joinClass: {
      title: "Join your class",
      body: "Your lessons open as soon as you join.",
      code: "Class code",
      codeHint: "Six letters and numbers. Ask your teacher if you do not have it.",
      joining: "Joining…",
      join: "Join class",
    },
    complete: {
      title: "You're in, {name}!",
      bodyWithClass: "You joined {classroom}. Your lessons are on your home screen.",
      body: "Your lessons are on your home screen.",
      openHome: "Open my home",
    },
  },
  ar: {
    schoolJoined: "انضممت إلى المدرسة. ستُفتح دروسك عندما تضيفك المدرسة إلى فصل.",
    stepOf: "الخطوة {n} من {total}",
    markers: { sprout: "برعم", sun: "شمس", leaf: "ورقة" },
    welcome: {
      title: "لنجعل هذه المساحة مساحتك",
      body: "اختر اسمك، ثم انضم إلى فصلك بالرمز الذي يعطيك إياه معلمك. يمكنك التوقف والعودة في أي وقت.",
      start: "لنبدأ",
    },
    profile: {
      title: "بماذا نناديك؟",
      displayName: "الاسم المعروض",
      teacherSees: "يرى معلمك هذا الاسم.",
      marker: "اختر رمزك",
    },
    joinClass: {
      title: "انضم إلى فصلك",
      body: "تُفتح دروسك فور انضمامك.",
      code: "رمز الفصل",
      codeHint: "ستة أحرف وأرقام. اسأل معلمك إن لم يكن الرمز معك.",
      joining: "جارٍ الانضمام…",
      join: "انضم إلى الفصل",
    },
    complete: {
      title: "أهلًا بك معنا يا {name}!",
      bodyWithClass: "انضممت إلى {classroom}. دروسك في صفحتك الرئيسية.",
      body: "دروسك في صفحتك الرئيسية.",
      openHome: "افتح صفحتي الرئيسية",
    },
  },
});
