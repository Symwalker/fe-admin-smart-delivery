const support = {
  title: "سپورٹ",
  inboxDescription: "پلیٹ فارم کے ساتھ آپ کی سپورٹ گفتگو۔",
  selectThread: "پیغامات پڑھنے کے لیے گفتگو منتخب کریں۔",
  noThreads: "ابھی تک کوئی سپورٹ تھریڈ نہیں۔",
  startChatHint: "مدد چاہیے؟ ہماری سپورٹ ٹیم سے گفتگو شروع کریں۔",
  startChat: "چیٹ شروع کریں",
  startingChat: "شروع ہو رہا ہے…",
  startChatError: "چیٹ شروع نہیں ہو سکی۔ دوبارہ کوشش کریں۔",
  replyPlaceholder: "پیغام ٹائپ کریں…",
  send: "بھیجیں",
  sending: "بھیجا جا رہا ہے…",
  unread: "غیر پڑھا",
  you: "آپ",
  loading: "گفتگو لوڈ ہو رہی ہے…",
  loadingMessages: "پیغامات لوڈ ہو رہے ہیں…",
  error: "لوڈ کرنے میں ناکامی۔ دوبارہ کوشش کریں۔",
  connected: "جڑا ہوا",
  disconnected: "دوبارہ جڑ رہا ہے…",
  noMessages: "ابھی تک کوئی پیغام نہیں۔ گفتگو شروع کریں۔",
} as const;

export default support;
export type SupportMessages = typeof support;
