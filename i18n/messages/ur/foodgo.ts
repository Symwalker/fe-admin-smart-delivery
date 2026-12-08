// FoodGo operations dashboard — Urdu (RTL).
const foodgo = {
  title: "فوڈ گو آپریشنز",
  description: "{tenant} کے لیے لائیو آرڈرز، رائیڈرز، اور والیٹ",

  counters: {
    pending: "زیر التواء",
    assigned: "تفویض شدہ",
    onRoute: "راستے میں",
    deliveredToday: "آج ڈیلیور شدہ",
    failed: "ناکام",
    conflicted: "متنازعہ",
  },

  revenue: {
    title: "پلیٹ فارم آمدنی",
    description: "خالص آمدنی اور جرمانے کی آمدنی — ہر 30 سیکنڈ بعد تازہ",
    revenue: "آمدنی",
    penalty: "جرمانے کی آمدنی",
    currency: "کرنسی",
  },

  fleet: {
    title: "فلیٹ",
    vendorsActive: "فعال وینڈرز",
    ridersOnline: "آن لائن رائیڈرز",
    vendorsCount: "{count, plural, =0 {کوئی وینڈر نہیں} one {# وینڈر} other {# وینڈرز}}",
    ridersCount: "{count, plural, =0 {کوئی رائیڈر نہیں} one {# رائیڈر} other {# رائیڈرز}}",
  },

  orders: {
    title: "حالیہ آرڈرز",
    description: "ہر 10 سیکنڈ پولنگ — فیز 1.5 میں لائیو ساکٹ ایونٹس",
    columns: {
      number: "آرڈر #",
      status: "حیثیت",
      subflow: "ذیلی بہاؤ",
      payment: "ادائیگی",
      total: "کل",
      customer: "گاہک",
      placed: "وقت",
    },
    empty: "ابھی کوئی آرڈر نہیں — جیسے ہی بیک اینڈ کو موصول ہوں گے یہاں ظاہر ہوں گے۔",
    allStatuses: "تمام حالتیں",
    searchPlaceholder: "آرڈرز تلاش کریں…",
    noMatch: "اس فلٹر سے کوئی آرڈر مماثل نہیں۔",
    addNew: "آرڈر شامل کریں",
    heading: "آرڈرز",
  },

  audit: {
    title: "آڈٹ فیڈ",
    description: "پلیٹ فارم میں ہر تبدیلی — تقسیم شدہ، غیر متغیر۔",
    columns: {
      when: "کب",
      actor: "اداکار",
      action: "عمل",
      target: "ہدف",
    },
    empty: "ابھی کوئی آڈٹ ایونٹ نہیں۔",
  },

  status: {
    pending_assignment: "زیر التواء",
    assigned: "تفویض",
    on_route_to_pickup: "پک اپ کی طرف",
    arrived_at_vendor: "وینڈر پر",
    payment_confirmed_at_pickup: "ادا شدہ (B)",
    order_picked_up: "اٹھا لیا",
    on_the_way: "راستے میں",
    arrived_at_customer: "گاہک پر",
    delivered: "ڈیلیور شدہ",
    // فلٹر آپشن — "ڈیلیور شدہ" سے الگ پہچان کے لیے تصفیہ کی وضاحت برقرار
    cod_settled: "مکمل (تصفیہ شدہ)",
    failed_delivery: "ناکام",
    cancelled: "منسوخ",
    returned: "واپس",
    conflicted: "متنازعہ",
    resolved: "حل شدہ",
  },

  errors: {
    loadFailed: "لوڈ ناکام — یقینی بنائیں کہ فوڈ گو بیک اینڈ دستیاب ہے۔",
  },
} as const;

export default foodgo;
export type FoodgoMessages = typeof foodgo;
