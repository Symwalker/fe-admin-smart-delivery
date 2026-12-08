const shared = {
  // مكون خطأ الحدود
  errorBoundary: {
    title: "حدث خطأ ما",
    subtitle: "حدث خطأ أثناء تحميل هذه الصفحة",
    retryButton: "أعد المحاولة",
    homeButton: "اذهب إلى الرئيسية",
    reportButton: "الإبلاغ عن مشكلة",
  },

  // حالة التحميل
  loading: {
    default: "جارٍ التحميل...",
    saving: "جارٍ الحفظ...",
    deleting: "جارٍ الحذف...",
    uploading: "جارٍ التحميل...",
    processing: "جارٍ المعالجة...",
    searching: "جارٍ البحث...",
    validating: "جارٍ التحقق...",
    submitting: "جارٍ الإرسال...",
  },

  // مكونات النوافذ المنبثقة
  modal: {
    close: "إغلاق",
    cancel: "إلغاء",
    confirm: "تأكيد",
    save: "حفظ",
    delete: "حذف",
    yes: "نعم",
    no: "لا",
    ok: "حسنًا",
  },

  // الإجراءات العامة
  actions: {
    edit: "تعديل",
    delete: "حذف",
    view: "عرض",
    create: "إنشاء",
    save: "حفظ",
    cancel: "إلغاء",
    submit: "إرسال",
    reset: "إعادة تعيين",
    clear: "مسح",
    copy: "نسخ",
    paste: "لصق",
    cut: "قص",
    undo: "تراجع",
    redo: "إعادة",
    refresh: "تحديث",
    reload: "إعادة تحميل",
    export: "تصدير",
    import: "استيراد",
    download: "تنزيل",
    upload: "تحميل",
    share: "مشاركة",
    print: "طباعة",
    search: "بحث",
    filter: "تصفية",
    sort: "ترتيب",
    back: "رجوع",
    forward: "تقديم",
    close: "إغلاق",
    open: "فتح",
    expand: "توسيع",
    collapse: "طي",
    minimize: "تصغير",
    maximize: "تكبير",
  },

  // نافذة تحذير
  alertModal: {
    warning: "تحذير",
    error: "خطأ",
    success: "نجاح",
    info: "معلومات",
    deleteTitle: "حذف العنصر",
    deleteMessage: "هل تريد حقًا حذف هذا العنصر؟ لا يمكن التراجع عن هذا الإجراء.",
    unsavedChanges: "لديك تغييرات غير محفوظة. هل تريد المغادرة حقًا؟",
  },

  // مكون جدول البيانات
  dataTable: {
    noResults: "لا توجد نتائج",
    noData: "لا توجد بيانات متاحة",
    loading: "جارٍ تحميل البيانات...",
    error: "فشل تحميل البيانات",
    retry: "أعد المحاولة",
    search: "بحث...",
    filter: "تصفية",
    sort: "ترتيب",
    export: "تصدير",
    rowsPerPage: "عدد الصفوف لكل صفحة",
    showing: "عرض",
    of: "من",
    results: "نتائج",
    selectAll: "تحديد الكل",
    selected: "تم التحديد",
    actions: "إجراءات",
    edit: "تعديل",
    view: "عرض",
    delete: "حذف",
  },

  // مكون الترقيم
  // "Load more" footer for paged lists (components/shared/load-more.tsx).
  loadMore: {
    button: "تحميل المزيد",
    loading: "جارٍ التحميل…",
    progress: "عرض {shown} من {total}",
  },

  pagination: {
    previous: "السابق",
    next: "التالي",
    first: "الأول",
    last: "الأخير",
    page: "صفحة",
    of: "من",
    goToPage: "اذهب إلى الصفحة",
    itemsPerPage: "عدد العناصر لكل صفحة",
  },

  // مكون رفع الملفات
  fileUpload: {
    dropzone: "أسقط الملفات هنا أو انقر للتصفح",
    dragActive: "قم بإسقاط الملفات هنا",
    browse: "تصفح الملفات",
    maxSize: "أقصى حجم للملف",
    allowedTypes: "أنواع الملفات المسموح بها",
    uploading: "جارٍ التحميل...",
    uploadSuccess: "تم التحميل بنجاح",
    uploadError: "فشل التحميل",
    removeFile: "إزالة الملف",
    previewFile: "معاينة الملف",
  },

  // مكون البحث
  search: {
    placeholder: "بحث...",
    clear: "مسح البحث",
    noResults: "لا توجد نتائج",
    searching: "جارٍ البحث...",
    suggestions: "اقتراحات",
    recentSearches: "البحث الأخير",
    clearHistory: "مسح السجل",
  },

  // مكون الفلتر
  filter: {
    apply: "تطبيق الفلاتر",
    clear: "مسح الفلاتر",
    reset: "إعادة تعيين",
    showMore: "عرض المزيد",
    showLess: "عرض أقل",
    selectAll: "تحديد الكل",
    deselectAll: "إلغاء تحديد الكل",
    activeFilters: "الفلاتر النشطة",
    noFilters: "لا توجد فلاتر مطبقة",
  },

  // مكون شريط التنقل
  breadcrumbs: {
    home: "الرئيسية",
    dashboard: "لوحة التحكم",
    separator: "/",
    current: "الصفحة الحالية",
  },

  // مكون خطأ الشبكة
  networkError: {
    title: "خطأ في الاتصال",
    subtitle: "يرجى التحقق من اتصال الإنترنت الخاص بك وحاول مرة أخرى",
    retryButton: "أعد المحاولة",
    offlineMessage: "أنت غير متصل حاليًا",
    reconnecting: "جارٍ إعادة الاتصال...",
    connected: "تم استعادة الاتصال",
  },

  // رسائل التحقق من النموذج
  validation: {
    required: "هذا الحقل مطلوب",
    email: "يرجى إدخال بريد إلكتروني صحيح",
    minLength: "الحد الأدنى للطول هو {min} أحرف",
    maxLength: "الحد الأقصى للطول هو {max} أحرف",
    pattern: "يرجى إدخال صيغة صحيحة",
    numeric: "يرجى إدخال رقم صحيح",
    phoneNumber: "يرجى إدخال رقم هاتف صحيح",
    url: "يرجى إدخال رابط صحيح",
    date: "يرجى إدخال تاريخ صحيح",
    time: "يرجى إدخال وقت صحيح",
    file: "يرجى اختيار ملف صالح",
    fileSize: "يجب أن يكون حجم الملف أقل من {size}",
    fileType: "يرجى اختيار نوع ملف صالح",
  },

  // عقد عرض الطلب (VB#4 / VB#7) — جدول التسميات الوحيد لكلتا البوابتين
  order: {
    status: {
      pending: "قيد الانتظار",
      assigned: "تم التعيين",
      // حالتا وصول منفصلتان — إجراء المُرسِل يختلف بين البائع والعميل.
      // الترجمة منقولة حرفيًا من admin.orderDetail.tripEvents.eventType.
      arrived_at_vendor: "وصل إلى البائع",
      on_the_way: "في الطريق",
      arrived_at_customer: "وصل إلى العميل",
      delivered: "تم التسليم",
      completed: "مكتمل",
      // حالة طلب متقاعدة — البيانات القديمة تُعرض "مكتمل"
      settled: "مكتمل",
      cancelled: "ملغى",
      returned: "مُعاد",
      failed: "فشل",
      conflicted: "متنازع عليه",
      resolved: "تم الحل",
    },
    payment: {
      online: "عبر الإنترنت",
      cod: "الدفع عند الاستلام",
    },
    settlementSource: {
      vendor: "التسوية مع البائع",
      admin: "التسوية مع الإدارة",
      pickup: "مدفوع عند الاستلام",
    },
  },

  // ─── مفردات المسار الفرعي للدفع النقدي (Axis B) ──────────────────────────────
  // جدول التسميات الوحيد لأحرف A/B/C — تقرأه useSubflowLabels() /
  // PaymentSubflowBadge في components/shared/order-badges.tsx.
  // الحرف اللاتيني هو قيمة النظام، لذا يبقى في كل تسمية.
  subflow: {
    A: {
      label: "A — الدفع بعد التسليم",
      description: "يحصّل السائق النقد من العميل ويسوّي مع البائع أو الإدارة بعد التسليم.",
    },
    B: {
      label: "B — ادفع واستلم",
      description:
        "يدفع السائق للبائع نقدًا مقدمًا عند الاستلام؛ ثم يدفع العميل للسائق عند التسليم.",
    },
    C: {
      label: "C — تسوية نهاية اليوم",
      description:
        "يحصّل السائق النقد من العملاء طوال اليوم ويسوّي مع كل بائع مرة واحدة في نهاية الوردية.",
    },
  },

  // ─── مصطلحات نوع محفظة البائع (المحور D) ────────────────────────────────────
  // نفس بنية المفردات الواحدة المستخدمة في `subflow` أعلاه: جدول التسميات الوحيد
  // لقيم `vendors.walletType`، تقرأه useWalletTypeLabels() / VendorWalletTypeBadge
  // في components/shared/order-badges.tsx.
  vendorWallet: {
    label: "نوع المحفظة",
    hint: "ينطبق على الطلبات الجديدة فقط — تبقى الطلبات المنشأة سابقًا على قواعد التسوية التي أنشئت بها.",
    notAvailable: "غير متاح بعد",
    types: {
      cash_wallet: {
        label: "محفظة نقدية",
        description:
          "الوضع الافتراضي. يمكن للسائق التسوية مع البائع أو مع الإدارة، ويحتفظ برسوم التوصيل نقدًا.",
      },
      wallet_billing: {
        label: "فوترة المحفظة",
        description:
          "التسوية مع الإدارة فقط. يسلّم السائق إجمالي الطلب كاملًا؛ وتُضاف رسوم التوصيل إلى فاتورة البائع الشهرية.",
      },
      normal_wallet: {
        label: "محفظة عادية",
        description:
          "التسوية مع الإدارة فقط. يسلّم السائق إجمالي الطلب كاملًا؛ وتُخصم رسوم التوصيل من رصيد محفظة البائع. في الطلبات المدفوعة إلكترونيًا تُدفع أجرة السائق تلقائيًا من رصيد البائع، وتتوقف الطلبات الجديدة عند تجاوز الرصيد حدَّه.",
      },
      normal_wallet_cash: {
        label: "محفظة عادية + نقد",
        description:
          "يمكن للسائق التسوية مع البائع أو مع الإدارة. تُخصم رسوم التوصيل من محفظة الفرع عند توفر الرصيد، وإلا تُسوَّى نقدًا.",
      },
    },
  },

  // ─── منتقي إحداثيات الفرع (components/shared/coordinate-picker-map.tsx) ─────
  coordinatePicker: {
    hint: "انقر على الخريطة لتحديد موقع الفرع",
    hintSet: "اسحب الدبوس أو انقر على الخريطة لتعديل الموقع",
  },
} as const;

export default shared;
export type SharedMessages = typeof shared;
