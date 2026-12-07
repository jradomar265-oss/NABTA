import { defineMessages } from "../define";

/** The Study Buddy page and its composer (mentions, voice input). */
export const studentBuddy = defineMessages({
  en: {
    title: "What shall we figure out?",
    intro: "I explain and give hints, never challenge answers. Your teacher can see what you ask.",
    fallbackLesson: "Lesson",
    fallbackClass: "Class lesson",
    outsideLesson: "{lesson}, outside this lesson",
    noLessons: "You have no lessons yet. Once your teacher assigns one, you can ask about it here.",
    askInside: "Or ask inside a lesson",
    composer: {
      lessons: "Lessons",
      noMatch: "No lessons match that search.",
      label: "Ask Study Buddy",
      placeholder: "Ask anything about your lessons… type @ to mention a lesson",
      send: "Send question",
      sending: "Sending question",
      voiceStart: "Ask with voice",
      voiceStop: "Stop voice input",
      voiceUnsupported: "Voice input is not supported in this browser. You can type your question instead.",
      voiceDenied: "Microphone permission was not granted. Allow microphone access and try again.",
      voiceFailed: "Voice input could not start. You can type your question instead.",
      hint: "Type <b>@</b> to mention a lesson. Study Buddy gives hints, never challenge answers.",
      /** Speech recognition language for voice questions. */
      speechLang: "en-US",
    },
  },
  ar: {
    title: "ما الذي نريد أن نفهمه؟",
    intro: "أشرح لك وأعطيك تلميحات، لكني لا أعطيك إجابات التحديات. معلمك يرى ما تسأل عنه.",
    fallbackLesson: "درس",
    fallbackClass: "درس الفصل",
    outsideLesson: "{lesson}، خارج هذا الدرس",
    noLessons: "ليس لديك دروس بعد. حين يكلّفك معلمك بدرس، يمكنك أن تسأل عنه هنا.",
    askInside: "أو اسأل من داخل درس",
    composer: {
      lessons: "الدروس",
      noMatch: "لا دروس تطابق هذا البحث.",
      label: "اسأل رفيق المذاكرة",
      placeholder: "اسأل أي شيء عن دروسك… اكتب @ لتشير إلى درس",
      send: "أرسل السؤال",
      sending: "جارٍ إرسال السؤال",
      voiceStart: "اسأل بصوتك",
      voiceStop: "أوقف الإدخال الصوتي",
      voiceUnsupported: "الإدخال الصوتي غير مدعوم في هذا المتصفح. يمكنك كتابة سؤالك بدلًا من ذلك.",
      voiceDenied: "لم يُسمح باستخدام الميكروفون. اسمح بالوصول إليه ثم حاول مرة أخرى.",
      voiceFailed: "تعذّر بدء الإدخال الصوتي. يمكنك كتابة سؤالك بدلًا من ذلك.",
      hint: "اكتب <b>@</b> لتشير إلى درس. رفيق المذاكرة يعطيك تلميحات، ولا يعطيك إجابات التحديات.",
      speechLang: "ar-SA",
    },
  },
});
