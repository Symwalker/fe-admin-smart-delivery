const support = {
  title: "الدعم",
  inboxDescription: "محادثات الدعم الخاصة بك مع المنصة.",
  selectThread: "اختر محادثة لقراءة الرسائل.",
  noThreads: "لا توجد محادثات دعم بعد.",
  startChatHint: "هل تحتاج إلى مساعدة؟ ابدأ محادثة مع فريق الدعم.",
  startChat: "ابدأ المحادثة",
  startingChat: "جارٍ البدء…",
  startChatError: "تعذّر بدء المحادثة. حاول مرة أخرى.",
  replyPlaceholder: "اكتب رسالة…",
  send: "إرسال",
  sending: "جارٍ الإرسال…",
  unread: "غير مقروء",
  you: "أنت",
  loading: "جارٍ تحميل المحادثات…",
  loadingMessages: "جارٍ تحميل الرسائل…",
  error: "فشل التحميل. يرجى المحاولة مجدداً.",
  connected: "متصل",
  disconnected: "جارٍ إعادة الاتصال…",
  noMessages: "لا توجد رسائل بعد. ابدأ المحادثة.",
} as const;

export default support;
export type SupportMessages = typeof support;
