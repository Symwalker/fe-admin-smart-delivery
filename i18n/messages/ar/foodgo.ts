// FoodGo operations dashboard — Arabic (RTL). Stub copy; primary launch is EN/UR.
const foodgo = {
  title: "عمليات فودجو",
  description: "الطلبات والسائقون والمحفظة المباشرة لـ {tenant}",

  counters: {
    pending: "قيد الانتظار",
    assigned: "مُسند",
    onRoute: "في الطريق",
    deliveredToday: "تم التوصيل اليوم",
    failed: "فشل",
    conflicted: "متنازع عليه",
  },

  revenue: {
    title: "إيرادات المنصة",
    description: "صافي الإيرادات ودخل الغرامات — تحديث كل 30 ثانية",
    revenue: "الإيرادات",
    penalty: "دخل الغرامات",
    currency: "العملة",
  },

  fleet: {
    title: "الأسطول",
    vendorsActive: "البائعون النشطون",
    ridersOnline: "السائقون المتصلون",
    vendorsCount: "{count, plural, =0 {لا يوجد بائعون} one {# بائع} other {# بائعون}}",
    ridersCount: "{count, plural, =0 {لا يوجد سائقون} one {# سائق} other {# سائقون}}",
  },

  orders: {
    title: "الطلبات الأخيرة",
    description: "استطلاع كل 10 ثوانٍ — المرحلة 1.5 تستخدم أحداث المقابس المباشرة",
    columns: {
      number: "رقم الطلب",
      status: "الحالة",
      subflow: "التدفق الفرعي",
      payment: "الدفع",
      total: "الإجمالي",
      customer: "العميل",
      placed: "الوقت",
    },
    empty: "لا توجد طلبات بعد — ستظهر هنا فور استلامها.",
    allStatuses: "كل الحالات",
    searchPlaceholder: "ابحث في الطلبات…",
    noMatch: "لا توجد طلبات مطابقة لهذا الفلتر.",
    addNew: "إضافة طلب",
    heading: "الطلبات",
  },

  audit: {
    title: "سجل التدقيق",
    description: "كل تغيير حالة في المنصة — مقسم، غير قابل للتغيير.",
    columns: {
      when: "متى",
      actor: "الفاعل",
      action: "الإجراء",
      target: "الهدف",
    },
    empty: "لا توجد أحداث تدقيق بعد.",
  },

  status: {
    pending_assignment: "قيد الانتظار",
    assigned: "مُسند",
    on_route_to_pickup: "إلى الاستلام",
    arrived_at_vendor: "في البائع",
    payment_confirmed_at_pickup: "مدفوع (ب)",
    order_picked_up: "تم الاستلام",
    on_the_way: "في الطريق",
    arrived_at_customer: "عند العميل",
    delivered: "تم التوصيل",
    // خيار تصفية — يبقى مميّزًا عن "تم التوصيل"
    cod_settled: "مكتمل (تمت التسوية)",
    failed_delivery: "فشل",
    cancelled: "ملغى",
    returned: "مُعاد",
    conflicted: "متنازع عليه",
    resolved: "تم الحل",
  },

  errors: {
    loadFailed: "فشل التحميل — تحقق من توفر الخادم الخلفي.",
  },
} as const;

export default foodgo;
export type FoodgoMessages = typeof foodgo;
