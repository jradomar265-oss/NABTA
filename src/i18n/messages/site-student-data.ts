import { defineMessages } from "../define";

/**
 * The public student data page (src/app/student-data). Every line describes what the code does
 * today; both languages say exactly the same thing. Change both when the code changes.
 */
export const siteStudentData = defineMessages({
  en: {
    metaTitle: "Student data | NABTA",
    metaDescription: "What NABTA stores about students, who can see it, and what is sent to an AI provider.",
    title: "Student data",
    lead: "NABTA is used by students in grades 6 to 12, so most of them are minors. This page says what is stored, who sees it, and what AI receives.",
    stored: {
      title: "What is stored",
      account: "Account: email address, display name and role.",
      work: "School work: classes, lessons opened, answers, scores, points and rewards.",
      questions: "Questions asked to the study assistant, with its answers.",
    },
    access: {
      title: "Who can see it",
      student: "A student sees their own work.",
      teacher: "A teacher sees the students in their own classes, including questions asked to the study assistant.",
      school: "School owners and admins see the students and classes of their own school, including each student's lessons and challenge scores. They do not see questions asked to the study assistant.",
    },
    services: {
      title: "Other services",
      payments: "Payments: the school owner's email and the school name go to Paddle, which takes the payment. No student data goes to Paddle.",
      google: "Sign-in with Google: Google confirms the account. NABTA receives the email address and name.",
    },
    ai: {
      title: "What goes to an AI provider",
      assistant: "When live AI is on, the study assistant sends the lesson text, the question and the last few questions and answers. It does not add the student's name or email. Students should not write personal details in a question.",
      agent: "The follow-up agent sends class totals and common mistakes, and the lesson text when it prepares questions. It does not add student names.",
      speech: "If a student speaks a question, the browser turns speech into text, and some browsers use their maker's service for that.",
    },
    limits: {
      title: "What AI may not do",
      grades: "It does not give grades, points or rewards.",
      approval: "Practice prepared by the follow-up agent reaches students only after a teacher approves it.",
      daily: "Each student can ask the study assistant up to 30 questions a day.",
    },
    retention: {
      title: "How long it is kept",
      body: "Data stays until it is deleted on request. There is no automatic deletion yet.",
    },
    rights: {
      title: "Ask, correct or delete",
      body: "Parents and students can ask their school to see, correct or delete this data.",
      contact: " You can also <link>write to NABTA</link>.",
    },
  },
  ar: {
    metaTitle: "بيانات الطلاب | نَبْتَة",
    metaDescription: "ما تخزّنه نَبْتَة عن الطلاب، ومن يستطيع رؤيته، وما يُرسَل إلى مزوّد الذكاء الاصطناعي.",
    title: "بيانات الطلاب",
    lead: "يستخدم نَبْتَة طلابُ الصفوف من السادس إلى الثاني عشر، ولذلك فإن معظمهم قاصرون. تبيّن هذه الصفحة ما يُخزَّن، ومن يراه، وما يتلقّاه الذكاء الاصطناعي.",
    stored: {
      title: "ما يُخزَّن",
      account: "الحساب: عنوان البريد الإلكتروني، والاسم المعروض، والدور.",
      work: "العمل المدرسي: الفصول، والدروس التي فُتحت، والإجابات، والدرجات، والنقاط، والمكافآت.",
      questions: "الأسئلة المطروحة على مساعد المذاكرة، مع إجاباته عنها.",
    },
    access: {
      title: "من يستطيع رؤيتها",
      student: "يرى الطالب عمله هو.",
      teacher: "يرى المعلم الطلاب في فصوله، بما في ذلك الأسئلة التي طرحوها على مساعد المذاكرة.",
      school: "يرى مالكو المدرسة ومديروها طلاب مدرستهم وفصولها، بما في ذلك دروس كل طالب ودرجاته في التحديات. ولا يرون الأسئلة المطروحة على مساعد المذاكرة.",
    },
    services: {
      title: "خدمات أخرى",
      payments: "المدفوعات: يُرسَل بريد مالك المدرسة واسم المدرسة إلى Paddle، وهي الجهة التي تستلم الدفعة. ولا تُرسَل أي بيانات للطلاب إلى Paddle.",
      google: "تسجيل الدخول عبر Google: تؤكد Google الحساب، وتتلقى نَبْتَة عنوان البريد الإلكتروني والاسم.",
    },
    ai: {
      title: "ما يُرسَل إلى مزوّد الذكاء الاصطناعي",
      assistant: "عندما يكون الذكاء الاصطناعي المباشر مفعّلًا، يرسل مساعد المذاكرة نص الدرس، والسؤال، وآخر بضعة أسئلة وإجابات. ولا يضيف اسم الطالب ولا بريده الإلكتروني. وينبغي ألا يكتب الطلاب بيانات شخصية في أسئلتهم.",
      agent: "يرسل وكيل المتابعة إجماليات الفصل والأخطاء الشائعة، ونص الدرس عندما يُعدّ الأسئلة. ولا يضيف أسماء الطلاب.",
      speech: "إذا نطق الطالب سؤاله بصوته، يحوّل المتصفح الكلام إلى نص، وبعض المتصفحات تستخدم لذلك خدمة الشركة المصنّعة لها.",
    },
    limits: {
      title: "ما لا يُسمح للذكاء الاصطناعي بفعله",
      grades: "لا يمنح الدرجات ولا النقاط ولا المكافآت.",
      approval: "لا يصل التدريب الذي يُعدّه وكيل المتابعة إلى الطلاب إلا بعد أن يعتمده معلم.",
      daily: "يستطيع كل طالب أن يطرح على مساعد المذاكرة حتى 30 سؤالًا في اليوم.",
    },
    retention: {
      title: "مدة الاحتفاظ بها",
      body: "تبقى البيانات إلى أن تُحذف بناءً على طلب. ولا يوجد حذف تلقائي بعد.",
    },
    rights: {
      title: "الاطلاع أو التصحيح أو الحذف",
      body: "يستطيع أولياء الأمور والطلاب أن يطلبوا من مدرستهم الاطلاع على هذه البيانات أو تصحيحها أو حذفها.",
      contact: " ويمكنك أيضًا <link>مراسلة نَبْتَة</link>.",
    },
  },
});
