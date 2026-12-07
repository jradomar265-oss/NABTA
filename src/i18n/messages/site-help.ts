import { defineMessages } from "../define";

/**
 * The public help page (src/app/help). Every step names a page and a button that exist today:
 * the Arabic quotes the Arabic button labels. Change both languages when the app changes.
 * <path>…</path> marks an address that stays left to right.
 */
export const siteHelp = defineMessages({
  en: {
    metaTitle: "Help | NABTA",
    metaDescription: "How teachers, school leaders and students get started with NABTA.",
    title: "Help",
    lead: "How to get started, for each kind of account.",
    guidesLabel: "Guides",
    schools: {
      title: "For school leaders",
      intro: "The school owner and admins run the school workspace at <path>/school</path>. The NABTA team creates the school account first.",
      steps: {
        subscription: "Subscription: choose a plan. Only the owner can pay. Payments go through Paddle; NABTA never sees card details.",
        teachers: "Teachers: fill in the name and work email, then press \"Create account and send email\". The teacher gets an email to choose their own password.",
        classes: "Classes: press \"Create class\", then add a teacher to each class. A class with no active teacher shows on the overview.",
        students: "Students: add a student account to a class, or use Invitations to invite many at once by pasting addresses or importing a CSV file. The file is checked on screen before anything is sent.",
        assignments: "Assignments: pick a lesson and a class, then press \"Assign lesson\".",
        reports: "Reports: download class, student and summary files as CSV, ready for Excel or another system.",
        checklist: "The overview shows a setup checklist until every step is done.",
      },
    },
    teachers: {
      title: "For teachers",
      intro: "The teacher home at <path>/teacher</path> shows a getting-started checklist until your first class is working.",
      steps: {
        newClass: "New class: give it a name. Grade and subject set the level of explanations. Students outside a school join with the class code.",
        newLesson: "New lesson: paste the lesson text (at least 40 characters). Explanations and questions are based on this text only.",
        objectives: "Learning objectives: create them with AI or write your own, then approve them. Students see approved objectives only.",
        challenge: "Challenge: generate questions as a draft, check every question and its answer key, approve, then publish.",
        assign: "Assign the lesson to a class. Results appear on the class page as students work.",
        plans: "Individual plans: the class's Plans page lists the objectives where students need help. For each one, press \"Open the practice bank\", then \"Write the practice bank\" (this needs the live AI model), read it, add your own note or link (a video, a worksheet) if you want, and press \"Approve the bank\". Then press \"Build the plans\": every student gets their own plan. When a student cannot master a step after two checks, it waits for you on the home page.",
      },
    },
    axis: {
      title: "NABTA Axis",
      intro: "Axis is the follow-up agent. It works on one class at a time, and a teacher approves every step that reaches students.",
      steps: {
        core: "Core plan: Axis reads the class results and names the weak point.",
        growth: "Growth and Scale: it also prepares practice for that point. The practice reaches students only after the teacher approves it.",
        compare: "After the practice, Axis compares the earlier answers with the new ones. It says when there are too few answers to compare, and it never claims the practice caused the change.",
        scale: "Scale: owners and admins see every class in one view, with totals and no student names.",
      },
    },
    students: {
      title: "For students",
      intro: "Students start at <path>/student</path>.",
      steps: {
        code: "Have a class code? Add it on the home page. School students are added by their school.",
        lesson: "Open a lesson, study it, then take its challenge.",
        plan: "Your plan: after the challenge, your teacher can give you a plan for each objective you have not mastered yet. It has another explanation, a worked example, practice at your level and a check of three new questions.",
        buddy: "Stuck? The study buddy explains and gives hints, never the answers. Your teacher can see what you ask. Up to 30 questions a day.",
      },
    },
    limits: {
      title: "What NABTA does not do yet",
      csv: "NABTA connects to other school systems through CSV files only: invitations in, reports out. There is no direct link to an LMS such as Google Classroom, Microsoft Teams or Moodle.",
      emails: "NABTA does not send invitation emails. People see an invitation when they sign in with the invited address. Teacher accounts created by the school do get an email to set a password.",
      roles: "Custom roles are not built yet. The roles are owner, admin, teacher and student.",
    },
    more: {
      title: "More",
      studentData: "What is stored about students and what AI receives: <link>Student data</link>.",
      contact: " Something not covered here? <link>Write to NABTA</link>.",
    },
  },
  ar: {
    metaTitle: "المساعدة | نَبْتَة",
    metaDescription: "كيف يبدأ المعلمون وقادة المدارس والطلاب العمل على نَبْتَة.",
    title: "المساعدة",
    lead: "كيف تبدأ، لكل نوع من الحسابات.",
    guidesLabel: "الأدلة",
    schools: {
      title: "لقادة المدارس",
      intro: "يدير مالك المدرسة ومديروها مساحة المدرسة على <path>/school</path>. ويُنشئ فريق نَبْتَة حساب المدرسة أولًا.",
      steps: {
        subscription: "الاشتراك: اختر باقة. المالك وحده يستطيع الدفع. تمر المدفوعات عبر Paddle، ولا ترى نَبْتَة بيانات البطاقة أبدًا.",
        teachers: "المعلمون: أدخل الاسم وبريد العمل، ثم اضغط «إنشاء الحساب وإرسال البريد». يصل إلى المعلم بريد ليختار كلمة مروره بنفسه.",
        classes: "الفصول: اضغط «إنشاء فصل»، ثم أضف معلمًا إلى كل فصل. والفصل الذي ليس فيه معلم نشط يظهر في النظرة العامة.",
        students: "الطلاب: أضف حساب طالب إلى فصل، أو استخدم «الدعوات» لدعوة عدد كبير دفعة واحدة بلصق العناوين أو باستيراد ملف CSV. يُفحص الملف على الشاشة قبل إرسال أي شيء.",
        assignments: "الدروس المسندة: اختر درسًا وفصلًا، ثم اضغط «إسناد الدرس».",
        reports: "التقارير: نزّل ملفات الفصول والطلاب والملخص بصيغة CSV، جاهزةً لـ Excel أو لأي نظام آخر.",
        checklist: "تعرض النظرة العامة قائمة خطوات الإعداد إلى أن تكتمل كلها.",
      },
    },
    teachers: {
      title: "للمعلمين",
      intro: "تعرض صفحة المعلم الرئيسية على <path>/teacher</path> قائمة خطوات البدء إلى أن يعمل فصلك الأول.",
      steps: {
        newClass: "فصل جديد: أعطه اسمًا. يحدد الصف والمادة مستوى الشروح. والطلاب من خارج المدارس ينضمون برمز الفصل.",
        newLesson: "درس جديد: الصق نص الدرس (40 حرفًا على الأقل). تُبنى الشروح والأسئلة على هذا النص وحده.",
        objectives: "أهداف التعلّم: أنشئها بالذكاء الاصطناعي أو اكتبها بنفسك، ثم اعتمدها. لا يرى الطلاب إلا الأهداف المعتمدة.",
        challenge: "التحدي: أنشئ الأسئلة مسودةً، وراجع كل سؤال ومفتاح إجابته، ثم اعتمدها وانشرها.",
        assign: "أسند الدرس إلى فصل. تظهر النتائج في صفحة الفصل بينما يعمل الطلاب.",
        plans: "الخطط الفردية: تعرض صفحة «الخطط الفردية» في الفصل الأهداف التي يحتاج فيها الطلاب إلى مساعدة. لكل هدف منها اضغط «فتح بنك التدريب»، ثم «اكتب بنك التدريب» (يحتاج نموذج الذكاء الاصطناعي الحي)، واقرأه، وأضف ملاحظتك أو رابطك (فيديو أو ورقة عمل) إن شئت، ثم اضغط «اعتماد البنك». بعدها اضغط «بناء الخطط»، فيحصل كل طالب على خطته. وإذا لم يتقن الطالب خطوةً بعد تحقّقَين، تنتظرك هذه الخطوة في الصفحة الرئيسية.",
      },
    },
    axis: {
      title: "NABTA Axis",
      intro: "Axis هو وكيل المتابعة. يعمل على فصل واحد في كل مرة، ويعتمد المعلم كل خطوة تصل إلى الطلاب.",
      steps: {
        core: "باقة Core: يقرأ Axis نتائج الفصل ويحدد نقطة الضعف.",
        growth: "باقتا Growth وScale: يُعدّ Axis أيضًا تدريبًا على تلك النقطة. ولا يصل التدريب إلى الطلاب إلا بعد أن يعتمده المعلم.",
        compare: "بعد التدريب، يقارن Axis الإجابات السابقة بالجديدة. ويقول ذلك صراحةً حين تكون الإجابات أقل من أن تُقارن، ولا يدّعي أبدًا أن التدريب هو سبب التغيّر.",
        scale: "باقة Scale: يرى المالكون والمديرون كل الفصول في عرض واحد، بالإجماليات ومن دون أسماء الطلاب.",
      },
    },
    students: {
      title: "للطلاب",
      intro: "يبدأ الطلاب من <path>/student</path>.",
      steps: {
        code: "لديك رمز فصل؟ أضفه في الصفحة الرئيسية. أما طلاب المدارس فتضيفهم مدارسهم.",
        lesson: "افتح درسًا، وذاكره، ثم خُض تحدّيه.",
        plan: "خطتك: بعد التحدي، يستطيع معلمك أن يعطيك خطة لكل هدف لم تتقنه بعد. فيها شرح آخر، ومثال محلول، وتدريب على مستواك، وفحص من ثلاثة أسئلة جديدة.",
        buddy: "تعثّرت؟ رفيق المذاكرة يشرح ويعطي تلميحات، ولا يعطيك الإجابات أبدًا. يستطيع معلمك رؤية ما تسأل عنه. حتى 30 سؤالًا في اليوم.",
      },
    },
    limits: {
      title: "ما لا تقدّمه نَبْتَة بعد",
      csv: "تتصل نَبْتَة بأنظمة المدرسة الأخرى عبر ملفات CSV فقط: الدعوات تدخل، والتقارير تخرج. لا يوجد ربط مباشر بأي نظام لإدارة التعلّم (LMS) مثل Google Classroom أو Microsoft Teams أو Moodle.",
      emails: "لا ترسل نَبْتَة الدعوات بالبريد الإلكتروني. يرى المدعوّ دعوته عندما يسجّل الدخول بالعنوان الذي دُعي به. أما حسابات المعلمين التي تنشئها المدرسة فيصل إلى أصحابها بريد لتعيين كلمة المرور.",
      roles: "الأدوار المخصّصة غير متاحة بعد. الأدوار هي: المالك، والمدير، والمعلم، والطالب.",
    },
    more: {
      title: "المزيد",
      studentData: "ما يُخزَّن عن الطلاب وما يتلقّاه الذكاء الاصطناعي: <link>بيانات الطلاب</link>.",
      contact: " لم تجد ما تبحث عنه هنا؟ <link>راسل نَبْتَة</link>.",
    },
  },
});
