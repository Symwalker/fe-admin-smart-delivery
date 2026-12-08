const shared = {
  // ایرر باونڈری کمپوننٹ
  errorBoundary: {
    title: "کچھ غلط ہو گیا",
    subtitle: "اس صفحے کو لوڈ کرتے وقت ایک خرابی پیش آئی",
    retryButton: "دوبارہ کوشش کریں",
    homeButton: "ہوم پر جائیں",
    reportButton: "مسئلہ رپورٹ کریں",
  },

  // لوڈنگ اسٹیٹس
  loading: {
    default: "لوڈ ہو رہا ہے...",
    saving: "محفوظ کیا جا رہا ہے...",
    deleting: "حذف کیا جا رہا ہے...",
    uploading: "اپ لوڈ ہو رہا ہے...",
    processing: "پروسیسنگ ہو رہی ہے...",
    searching: "تلاش کی جا رہی ہے...",
    validating: "تصدیق ہو رہی ہے...",
    submitting: "جمع کیا جا رہا ہے...",
  },

  // ماڈل کمپوننٹس
  modal: {
    close: "بند کریں",
    cancel: "منسوخ کریں",
    confirm: "تصدیق کریں",
    save: "محفوظ کریں",
    delete: "حذف کریں",
    yes: "جی ہاں",
    no: "نہیں",
    ok: "ٹھیک ہے",
  },

  // عام اعمال
  actions: {
    edit: "ترمیم کریں",
    delete: "حذف کریں",
    view: "دیکھیں",
    create: "بنائیں",
    save: "محفوظ کریں",
    cancel: "منسوخ کریں",
    submit: "جمع کریں",
    reset: "ری سیٹ کریں",
    clear: "صاف کریں",
    copy: "کاپی کریں",
    paste: "پیسٹ کریں",
    cut: "کٹ کریں",
    undo: "واپس لائیں",
    redo: "دوبارہ کریں",
    refresh: "ریفریش کریں",
    reload: "ری لوڈ کریں",
    export: "ایکسپورٹ کریں",
    import: "امپورٹ کریں",
    download: "ڈاؤن لوڈ کریں",
    upload: "اپ لوڈ کریں",
    share: "شیئر کریں",
    print: "پرنٹ کریں",
    search: "تلاش کریں",
    filter: "فلٹر کریں",
    sort: "ترتیب دیں",
    back: "واپس",
    forward: "آگے",
    close: "بند کریں",
    open: "کھولیں",
    expand: "پھیلائیں",
    collapse: "سکیڑیں",
    minimize: "چھوٹا کریں",
    maximize: "بڑا کریں",
  },

  // الرٹ ماڈل
  alertModal: {
    warning: "انتباہ",
    error: "خرابی",
    success: "کامیابی",
    info: "معلومات",
    deleteTitle: "آئٹم حذف کریں",
    deleteMessage: "کیا آپ واقعی اس آئٹم کو حذف کرنا چاہتے ہیں؟ یہ عمل واپس نہیں لیا جا سکتا۔",
    unsavedChanges: "آپ کے پاس غیر محفوظ تبدیلیاں ہیں۔ کیا آپ واقعی جانا چاہتے ہیں؟",
  },

  // ڈیٹا ٹیبل کمپوننٹ
  dataTable: {
    noResults: "کوئی نتائج نہیں ملے",
    noData: "کوئی ڈیٹا دستیاب نہیں",
    loading: "ڈیٹا لوڈ ہو رہا ہے...",
    error: "ڈیٹا لوڈ کرنے میں ناکام",
    retry: "دوبارہ کوشش کریں",
    search: "تلاش...",
    filter: "فلٹر",
    sort: "ترتیب دیں",
    export: "ایکسپورٹ",
    rowsPerPage: "فی صفحہ قطاریں",
    showing: "دکھا رہا ہے",
    of: "میں سے",
    results: "نتائج",
    selectAll: "سب منتخب کریں",
    selected: "منتخب شدہ",
    actions: "اعمال",
    edit: "ترمیم کریں",
    view: "دیکھیں",
    delete: "حذف کریں",
  },

  // پیجینیشن کمپوننٹ
  // "Load more" footer for paged lists (components/shared/load-more.tsx).
  loadMore: {
    button: "مزید لوڈ کریں",
    loading: "لوڈ ہو رہا ہے…",
    progress: "{total} میں سے {shown} دکھائے جا رہے ہیں",
  },

  pagination: {
    previous: "پچھلا",
    next: "اگلا",
    first: "پہلا",
    last: "آخری",
    page: "صفحہ",
    of: "میں سے",
    goToPage: "صفحے پر جائیں",
    itemsPerPage: "فی صفحہ آئٹمز",
  },

  // فائل اپ لوڈ کمپوننٹ
  fileUpload: {
    dropzone: "فائلیں یہاں چھوڑیں یا براؤز کرنے کے لیے کلک کریں",
    dragActive: "فائلیں یہاں چھوڑیں",
    browse: "فائلیں براؤز کریں",
    maxSize: "زیادہ سے زیادہ فائل سائز",
    allowedTypes: "اجازت شدہ فائل کی اقسام",
    uploading: "اپ لوڈ ہو رہا ہے...",
    uploadSuccess: "اپ لوڈ کامیاب رہا",
    uploadError: "اپ لوڈ ناکام ہوا",
    removeFile: "فائل ہٹا دیں",
    previewFile: "فائل کا پیش نظارہ",
  },

  // سرچ کمپوننٹ
  search: {
    placeholder: "تلاش...",
    clear: "تلاش صاف کریں",
    noResults: "کوئی نتائج نہیں ملے",
    searching: "تلاش کی جا رہی ہے...",
    suggestions: "تجاویز",
    recentSearches: "حالیہ تلاشیں",
    clearHistory: "تاریخ صاف کریں",
  },

  // فلٹر کمپوننٹ
  filter: {
    apply: "فلٹرز لگائیں",
    clear: "فلٹرز صاف کریں",
    reset: "ری سیٹ کریں",
    showMore: "مزید دکھائیں",
    showLess: "کم دکھائیں",
    selectAll: "سب منتخب کریں",
    deselectAll: "سب کو غیر منتخب کریں",
    activeFilters: "فعال فلٹرز",
    noFilters: "کوئی فلٹر لاگو نہیں کیا گیا",
  },

  // بریڈکرمز کمپوننٹ
  breadcrumbs: {
    home: "ہوم",
    dashboard: "ڈیش بورڈ",
    separator: "/",
    current: "موجودہ صفحہ",
  },

  // نیٹ ورک ایرر کمپوننٹ
  networkError: {
    title: "کنکشن کی خرابی",
    subtitle: "براہ کرم اپنا انٹرنیٹ کنکشن چیک کریں اور دوبارہ کوشش کریں",
    retryButton: "دوبارہ کوشش کریں",
    offlineMessage: "آپ اس وقت آف لائن ہیں",
    reconnecting: "دوبارہ کنیکٹ کیا جا رہا ہے...",
    connected: "کنکشن بحال ہو گیا",
  },

  // فارم ویلیڈیشن پیغامات
  validation: {
    required: "یہ فیلڈ ضروری ہے",
    email: "براہ کرم ایک درست ای میل ایڈریس درج کریں",
    minLength: "کم از کم لمبائی {min} حروف ہے",
    maxLength: "زیادہ سے زیادہ لمبائی {max} حروف ہے",
    pattern: "براہ کرم درست فارمیٹ درج کریں",
    numeric: "براہ کرم ایک درست نمبر درج کریں",
    phoneNumber: "براہ کرم ایک درست فون نمبر درج کریں",
    url: "براہ کرم ایک درست URL درج کریں",
    date: "براہ کرم ایک درست تاریخ درج کریں",
    time: "براہ کرم ایک درست وقت درج کریں",
    file: "براہ کرم ایک درست فائل منتخب کریں",
    fileSize: "فائل کا سائز {size} سے کم ہونا چاہیے",
    fileType: "براہ کرم ایک درست فائل کی قسم منتخب کریں",
  },

  // آرڈر ڈسپلے کنٹریکٹ (VB#4 / VB#7) — دونوں پورٹلز کے لیے واحد لیبل ٹیبل
  order: {
    status: {
      pending: "زیر التوا",
      assigned: "تفویض شدہ",
      // دو الگ "پہنچ گئے" لیبل — وینڈر اور گاہک کے لیے کارروائی مختلف ہے۔
      // ترجمہ admin.orderDetail.tripEvents.eventType سے ہو بہو لیا گیا ہے۔
      arrived_at_vendor: "وینڈر پر پہنچ گئے",
      on_the_way: "راستے میں",
      arrived_at_customer: "گاہک تک پہنچ گئے",
      delivered: "ڈیلیور ہو گیا",
      completed: "مکمل",
      // متروک آرڈر اسٹیٹس — پرانے ڈیٹا کے لیے "مکمل" ہی دکھائیں
      settled: "مکمل",
      cancelled: "منسوخ",
      returned: "واپس",
      failed: "ناکام",
      conflicted: "متنازع",
      resolved: "حل شدہ",
    },
    payment: {
      online: "آن لائن",
      cod: "کیش آن ڈیلیوری",
    },
    settlementSource: {
      vendor: "وینڈر سے تصفیہ",
      admin: "ایڈمن سے تصفیہ",
      pickup: "پک اپ پر ادائیگی",
    },
  },

  // ─── COD سب فلو کے الفاظ (Axis B) ────────────────────────────────────────────
  // A/B/C حروف کے لیے واحد لیبل ٹیبل — useSubflowLabels() /
  // PaymentSubflowBadge (components/shared/order-badges.tsx) اسے پڑھتے ہیں۔
  // لاطینی حرف wire ویلیو ہے، اس لیے ہر لیبل میں برقرار رہتا ہے۔
  subflow: {
    A: {
      label: "A — ڈیلیوری کے بعد ادائیگی",
      description:
        "رائیڈر گاہک سے نقدی وصول کرتا ہے اور ڈیلیوری کے بعد وینڈر یا ایڈمن سے تصفیہ کرتا ہے۔",
    },
    B: {
      label: "B — پک اینڈ پے",
      description:
        "رائیڈر پک اپ پر وینڈر کو پیشگی نقد ادائیگی کرتا ہے؛ پھر گاہک ڈیلیوری پر رائیڈر کو ادائیگی کرتا ہے۔",
    },
    C: {
      label: "C — دن کے اختتام پر تصفیہ",
      description:
        "رائیڈر دن بھر گاہکوں سے نقدی وصول کرتا ہے اور شفٹ کے اختتام پر ہر وینڈر سے ایک بار تصفیہ کرتا ہے۔",
    },
  },

  // ─── وینڈر والٹ ٹائپ کی اصطلاحات (محور D) ───────────────────────────────────
  // اوپر والے `subflow` جیسا ہی واحد ذخیرۂ الفاظ — `vendors.walletType` کی وائر
  // ویلیوز کے لیے واحد لیبل ٹیبل، جسے components/shared/order-badges.tsx میں
  // useWalletTypeLabels() / VendorWalletTypeBadge پڑھتے ہیں۔
  vendorWallet: {
    label: "والٹ کی قسم",
    hint: "صرف نئے آرڈرز پر لاگو ہوتا ہے — پہلے سے بنے آرڈرز اُنہی تصفیہ قواعد پر رہتے ہیں جن پر وہ بنائے گئے تھے۔",
    notAvailable: "ابھی دستیاب نہیں",
    types: {
      cash_wallet: {
        label: "کیش والٹ",
        description:
          "پہلے سے طے شدہ۔ رائیڈر وینڈر یا ایڈمن کسی سے بھی تصفیہ کر سکتا ہے اور ڈیلیوری فیس نقد اپنے پاس رکھتا ہے۔",
      },
      wallet_billing: {
        label: "والٹ بلنگ",
        description:
          "صرف ایڈمن سے تصفیہ۔ رائیڈر پورا آرڈر ٹوٹل حوالے کرتا ہے؛ ڈیلیوری فیس وینڈر کے ماہانہ انوائس میں شامل ہو جاتی ہے۔",
      },
      normal_wallet: {
        label: "نارمل والٹ",
        description:
          "صرف ایڈمن سے تصفیہ۔ رائیڈر پورا آرڈر ٹوٹل حوالے کرتا ہے؛ ڈیلیوری فیس وینڈر کے والٹ کریڈٹ سے کاٹ لی جاتی ہے۔ آن لائن آرڈر پر رائیڈر کا کرایہ خود بخود وینڈر کے بیلنس سے ادا ہوتا ہے، اور بیلنس اپنی حد سے گزر جانے پر نئے آرڈر رک جاتے ہیں۔",
      },
      normal_wallet_cash: {
        label: "نارمل والٹ + کیش",
        description:
          "رائیڈر وینڈر یا ایڈمن کسی سے بھی تصفیہ کر سکتا ہے۔ برانچ والٹ میں رقم ہو تو ڈیلیوری فیس وہاں سے جاتی ہے، ورنہ نقد میں ایڈجسٹ ہو جاتی ہے۔",
      },
    },
  },

  // ─── برانچ کوآرڈینیٹ پکر (components/shared/coordinate-picker-map.tsx) ──────
  coordinatePicker: {
    hint: "برانچ کا پن لگانے کے لیے نقشے پر کلک کریں",
    hintSet: "مقام درست کرنے کے لیے پن گھسیٹیں یا نقشے پر کلک کریں",
  },
} as const;

export default shared;
export type SharedMessages = typeof shared;
