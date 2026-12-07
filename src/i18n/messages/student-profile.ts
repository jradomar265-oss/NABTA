import { defineMessages } from "../define";

/** The student's profile page: level card, achievements, classes and the edit form. */
export const studentProfile = defineMessages({
  en: {
    title: "Profile",
    updated: "Profile updated.",
    level: "Level {level}",
    stats: {
      xp: "XP",
      challenges: "Challenges",
      lessons: "Lessons",
    },
    progressLabel: "XP in this level",
    toNext: "{xp} XP to level {level}",
    achievementsTitle: "Achievements",
    achievements: {
      first_quest: { title: "First Quest", description: "Submitted your first challenge." },
      perfect_score: { title: "Perfect Score", description: "Every answer correct on a challenge." },
      steady_learner: { title: "Steady Learner", description: "Completed three different challenges." },
    },
    earned: ", earned",
    notEarned: ", not earned yet",
    classesTitle: "My classes",
    fallbackClass: "Class",
    noClasses: "You have not joined a class yet. Enter your class code on Home.",
    editTitle: "Edit profile",
    displayName: "Display name",
    marker: "Learner marker",
    markers: {
      sprout: "Sprout",
      sun: "Sun",
      leaf: "Leaf",
    },
    save: "Save profile",
  },
  ar: {
    title: "الملف الشخصي",
    updated: "حُدّث ملفك الشخصي.",
    level: "المستوى {level}",
    stats: {
      xp: "XP",
      challenges: "التحديات",
      lessons: "الدروس",
    },
    progressLabel: "XP في هذا المستوى",
    toNext: "باقي {xp} XP للوصول إلى المستوى {level}",
    achievementsTitle: "الإنجازات",
    achievements: {
      first_quest: { title: "المهمة الأولى", description: "سلّمت أول تحدٍّ لك." },
      perfect_score: { title: "العلامة الكاملة", description: "أجبت عن كل أسئلة تحدٍّ إجابة صحيحة." },
      steady_learner: { title: "متعلّم مثابر", description: "أكملت ثلاثة تحديات مختلفة." },
    },
    earned: "، حصلت عليه",
    notEarned: "، لم تحصل عليه بعد",
    classesTitle: "فصولي",
    fallbackClass: "الفصل",
    noClasses: "لم تنضم إلى أي فصل بعد. أدخل رمز فصلك في الصفحة الرئيسية.",
    editTitle: "تعديل الملف الشخصي",
    displayName: "الاسم الظاهر",
    marker: "رمزك",
    markers: {
      sprout: "برعم",
      sun: "شمس",
      leaf: "ورقة",
    },
    save: "احفظ الملف الشخصي",
  },
});
