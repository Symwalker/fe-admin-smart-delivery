// UR translations — reviewed for RTL correctness
const tracking = {
  defaultBrand: "فوڈ گو",
  headerSub: "آرڈر کی لائیو ٹریکنگ",
  support: "مدد چاہیے؟ کال کریں:",

  pin: {
    title: "آپ کا ڈیلیوری پن",
    instruction:
      "جب رائیڈر آپ کے دروازے پر پہنچے تو ان کو یہ 5 ہندسوں کا کوڈ بتائیں تاکہ ڈیلیوری کی تصدیق ہو سکے۔",
    expiresIn: "{minutes} منٹ میں ختم",
    copied: "پن کاپی ہو گیا",
    copyAriaLabel: "ڈیلیوری پن کاپی کریں",
  },

  order: {
    label: "آرڈر",
    pickup: "پک اپ",
    dropoff: "ڈیلیوری",
    rider: "آپ کا رائیڈر",
  },

  status: {
    pending_assignment: "آرڈر تیار ہو رہا ہے",
    assigned: "رائیڈر تفویض ہوا",
    on_route_to_pickup: "رائیڈر ریستوران کی طرف",
    arrived_at_vendor: "رائیڈر ریستوران پر",
    order_picked_up: "آرڈر اٹھا لیا",
    on_the_way: "آپ کی طرف آ رہا ہے",
    arrived_at_customer: "رائیڈر پہنچ گیا",
    delivered: "ڈیلیور ہوا",
    cod_settled: "مکمل",
    failed_delivery: "ڈیلیوری ناکام",
    conflicted: "مسئلہ رپورٹ ہوا",
    returned: "آرڈر واپس",
    resolved: "مسئلہ حل ہوا",
  },

  expired: {
    title: "ٹریکنگ لنک ختم ہو گیا",
    message: "یہ ٹریکنگ لنک اب درست نہیں۔ آپ کا آرڈر شاید پہلے ہی ڈیلیور ہو چکا ہے۔",
  },

  notFound: {
    title: "ٹریکنگ لنک نہیں ملا",
    message: "اس لنک سے کوئی آرڈر نہیں ملا۔ لنک چیک کر کے دوبارہ کوشش کریں۔",
  },

  error: {
    title: "ٹریکنگ لوڈ نہیں ہو سکی",
    message: "آپ کا آرڈر لوڈ کرنے میں خرابی ہوئی۔ صفحہ دوبارہ تازہ کریں۔",
  },
} as const;

export default tracking;
export type TrackingMessages = typeof tracking;
