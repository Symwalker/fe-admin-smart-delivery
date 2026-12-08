// AR translations — reviewed for RTL correctness
const tracking = {
  defaultBrand: "فود جو",
  headerSub: "تتبع الطلب المباشر",
  support: "تحتاج مساعدة؟ اتصل:",

  pin: {
    title: "رمز التسليم الخاص بك",
    instruction: "عند وصول السائق إلى بابك، اقرأ له هذا الرمز المكون من 5 أرقام لتأكيد التسليم.",
    expiresIn: "ينتهي خلال {minutes} دقيقة",
    copied: "تم نسخ الرمز",
    copyAriaLabel: "نسخ رمز التسليم",
  },

  order: {
    label: "الطلب",
    pickup: "الاستلام",
    dropoff: "التوصيل",
    rider: "السائق الخاص بك",
  },

  status: {
    pending_assignment: "جاري تحضير طلبك",
    assigned: "تم تعيين السائق",
    on_route_to_pickup: "السائق في الطريق إلى المطعم",
    arrived_at_vendor: "السائق في المطعم",
    order_picked_up: "تم استلام الطلب",
    on_the_way: "في الطريق إليك",
    arrived_at_customer: "وصل السائق",
    delivered: "تم التسليم",
    cod_settled: "مكتمل",
    failed_delivery: "فشلت محاولة التوصيل",
    conflicted: "تم الإبلاغ عن مشكلة",
    returned: "تم إرجاع الطلب",
    resolved: "تم حل المشكلة",
  },

  expired: {
    title: "انتهت صلاحية رابط التتبع",
    message: "هذا الرابط لم يعد صالحًا. ربما تم تسليم طلبك بالفعل.",
  },

  notFound: {
    title: "رابط التتبع غير موجود",
    message: "لم نتمكن من العثور على طلب لهذا الرابط. يرجى التحقق من الرابط والمحاولة مجددًا.",
  },

  error: {
    title: "تعذر تحميل التتبع",
    message: "حدث خطأ أثناء تحميل طلبك. يرجى تحديث الصفحة.",
  },
} as const;

export default tracking;
export type TrackingMessages = typeof tracking;
