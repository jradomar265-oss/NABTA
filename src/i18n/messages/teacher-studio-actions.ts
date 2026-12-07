import { defineMessages } from "../define";

/** Error text the learning actions (src/app/actions/learning.ts) put in the redirect URL. */
export const teacherStudioActions = defineMessages({
  en: {
    teacher: {
      classInvalid: "Enter a class name of up to 80 characters, and a grade between 1 and 12 if you set one.",
      classFailed: "We could not create that class. Please try again.",
      lessonInvalid: "Add a title and at least 40 characters of meaningful lesson text. The objective note is optional.",
      lessonFailed: "We could not save that lesson. Please try again.",
      assignInvalid: "Choose both a class and a lesson.",
      assignOverLimit: "This class's school is above its plan, so new lessons cannot be assigned there for now. A school owner or admin can fix this.",
      assignFailed: "We could not assign that lesson. Please try again.",
    },
    student: {
      codeInvalid: "Enter the six-character class code from your teacher.",
      codeFailed: "That class code could not be joined. Check it with your teacher and try again.",
      profileInvalidGrowth: "Choose a name and one of the available growth markers.",
      profileFailed: "We could not save your profile. Please try again.",
      registrationInvalid: "Enter your name, choose a marker, and use the six-character class code from your teacher.",
      registrationCodeFailed: "That class code could not be joined. Check it with your teacher.",
      registrationProfileFailed: "Your class was joined, but your profile could not be saved. Please try again.",
      profileInvalidCharacter: "Choose a name and one of the available character markers.",
      learningProfileFailed: "We could not save your learning profile. Please try again.",
      profileUpdateFailed: "We could not update your profile. Please try again.",
      questNotFound: "That quest could not be found.",
      studyFailed: "We could not save your study progress. Please try again.",
    },
  },
  ar: {
    teacher: {
      classInvalid: "أدخل اسمًا للفصل لا يتجاوز 80 حرفًا، وصفًا بين 1 و12 إن أردت تحديده.",
      classFailed: "لم نتمكن من إنشاء هذا الفصل. حاول مرة أخرى.",
      lessonInvalid: "أضف عنوانًا ونصًّا للدرس لا يقل عن 40 حرفًا ذا معنى. ملاحظة الهدف اختيارية.",
      lessonFailed: "لم نتمكن من حفظ هذا الدرس. حاول مرة أخرى.",
      assignInvalid: "اختر فصلًا ودرسًا معًا.",
      assignOverLimit: "تجاوزت مدرسة هذا الفصل حدود باقتها، فلا يمكن إسناد دروس جديدة إليه حاليًا. يستطيع مالك المدرسة أو مديرها معالجة ذلك.",
      assignFailed: "لم نتمكن من إسناد هذا الدرس. حاول مرة أخرى.",
    },
    student: {
      codeInvalid: "أدخل رمز الانضمام المكوّن من ستة أحرف الذي أعطاك إياه معلمك.",
      codeFailed: "تعذّر الانضمام بهذا الرمز. تحقق منه مع معلمك ثم حاول مرة أخرى.",
      profileInvalidGrowth: "اختر اسمًا وإحدى علامات النمو المتاحة.",
      profileFailed: "لم نتمكن من حفظ ملفك الشخصي. حاول مرة أخرى.",
      registrationInvalid: "اكتب اسمك، واختر علامة، واستخدم رمز الانضمام المكوّن من ستة أحرف الذي أعطاك إياه معلمك.",
      registrationCodeFailed: "تعذّر الانضمام بهذا الرمز. تحقق منه مع معلمك.",
      registrationProfileFailed: "انضممتَ إلى فصلك، لكن تعذّر حفظ ملفك الشخصي. حاول مرة أخرى.",
      profileInvalidCharacter: "اختر اسمًا وإحدى علامات الشخصية المتاحة.",
      learningProfileFailed: "لم نتمكن من حفظ ملف تعلّمك. حاول مرة أخرى.",
      profileUpdateFailed: "لم نتمكن من تحديث ملفك الشخصي. حاول مرة أخرى.",
      questNotFound: "لم نجد هذه المهمة.",
      studyFailed: "لم نتمكن من حفظ تقدّمك في المذاكرة. حاول مرة أخرى.",
    },
  },
});
