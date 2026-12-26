/**
 * MOB-008 — Public Guest Services Catalog & Safe Quote Handoff Core.
 *
 * Mirrors the exact published services on the NileLink Logistics website
 * (`components/public-brand/services-data.ts`, `lib/requests/portal-request-services.ts`,
 * `messages/ar.json`, and `messages/en.json`):
 * - Maps every public card to a canonical backend `serviceKey`.
 * - Strictly excludes admin/portal endpoints from Guest flows.
 * - Preserves selected service context across Home <-> Services <-> Detail navigation.
 * - Rejects unavailable or stale/legacy service IDs before handing off to Quick Quote.
 */

export const PORTAL_REQUEST_SERVICE_KEYS = [
  "sea_freight",
  "air_freight",
  "land_freight",
  "customs_clearance",
  "warehousing",
  "inland_transportation",
  "general_inquiry",
] as const

export type PortalRequestServiceKey = (typeof PORTAL_REQUEST_SERVICE_KEYS)[number]

export type GuestServiceCategory = "freight" | "clearance" | "storage_special"

export interface LocalizedServiceCopy {
  title: string
  shortDescription: string
  detailedDescription: string
  features: readonly [string, string, string, string]
  requiredDocuments: readonly string[]
  transitNote: string
  bestFor: string
}

export interface PublishedServiceItem {
  serviceKey: PortalRequestServiceKey
  publicSlug: string
  codeBadge: string
  category: GuestServiceCategory
  available: boolean
  featured: boolean
  ar: LocalizedServiceCopy
  en: LocalizedServiceCopy
}

export const NILELINK_PUBLIC_CONTACT = {
  companyNameAr: "نايل لينك للخدمات اللوجستية",
  companyNameEn: "Nile Link Logistics Services",
  hqAr: "دمياط — مصر",
  hqEn: "Damietta, Egypt",
  phone: "+20100018549",
  email: "info@nilelinklogistics.com",
} as const

export const PUBLISHED_SERVICES_CATALOG: readonly PublishedServiceItem[] = [
  {
    serviceKey: "sea_freight",
    publicSlug: "sea-freight",
    codeBadge: "SEA · FCL/LCL",
    category: "freight",
    available: true,
    featured: true,
    ar: {
      title: "الشحن البحري",
      shortDescription: "حاويات كاملة FCL ومجمّع LCL من دمياط إلى الموانئ العالمية.",
      detailedDescription:
        "حلول شحن بحري متكاملة للحاويات الكاملة FCL والشحنات المجمّعة LCL انطلاقًا من ميناء دمياط والموانئ المصرية، مع مراجعة دقيقة للمسار والمواعيد وبنود العرض قبل التنفيذ.",
      features: [
        "حاويات كاملة FCL وتجميع LCL",
        "تحديد نقطة الشحن والوصول بدقة",
        "مراجعة المواعيد والإبحار حسب المسار",
        "تحديثات مرحلية مستمرة للشحنة",
      ],
      requiredDocuments: [
        "الفاتورة التجارية (Commercial Invoice)",
        "قائمة التعبئة (Packing List)",
        "بوليصة الشحن البحري (Bill of Lading)",
      ],
      transitNote: "حسب المسار ومواعيد الخطوط الملاحية",
      bestFor: "الشحنات الكبيرة والتجارية غير العاجلة",
    },
    en: {
      title: "Sea Freight",
      shortDescription: "Full containers (FCL) and shared loads (LCL) from Damietta.",
      detailedDescription:
        "End-to-end ocean freight solutions for full container loads (FCL) and consolidated cargo (LCL) from Damietta and Egyptian ports, with transparent line-by-line quotation review before booking.",
      features: [
        "FCL containers and LCL consolidated loads",
        "Origin and destination port coordination",
        "Sailing schedules reviewed for your route",
        "Milestone shipment updates",
      ],
      requiredDocuments: [
        "Commercial Invoice",
        "Packing List",
        "Bill of Lading (B/L)",
      ],
      transitNote: "Reviewed by shipping line & route schedule",
      bestFor: "High-volume commercial cargo and bulk orders",
    },
  },
  {
    serviceKey: "customs_clearance",
    publicSlug: "customs-clearance",
    codeBadge: "ACD · NAFEZA",
    category: "clearance",
    available: true,
    featured: true,
    ar: {
      title: "التخليص الجمركي",
      shortDescription: "تصدير واستيراد، ومراجعة المستندات جاهزة أولًا قبل الوصول.",
      detailedDescription:
        "تخليص جمركي كامل لعمليات الاستيراد والتصدير والترانزيت عبر منظومة نافذة وACID، مع فحص مسبق للمستندات لتفادي أي تأخير أو أرضيات بالميناء.",
      features: [
        "استيراد وتصدير وترانزيت",
        "مراجعة مسبقة للمستندات المطلوبة",
        "متابعة إجراءات الإفراج الجمركي خطوة بخطوة",
        "تحديثات فورية حسب حالة الشحنة",
      ],
      requiredDocuments: [
        "السجل التجاري والبطاقة الضريبية",
        "رقم ACID / مستندات الشحنة",
        "شهادة المنشأ والتفويض الجمركي",
      ],
      transitNote: "تخليص سريع عند اكتمال المستندات",
      bestFor: "الشركات المستوردة والمصدّرة الباحثة عن دقة الامتثال",
    },
    en: {
      title: "Customs Clearance",
      shortDescription: "Export and import clearance. Documents verified ready first.",
      detailedDescription:
        "Complete customs clearance for import, export, and transit operations with pre-arrival document review and NAFEZA / ACID coordination to minimize port delays and demurrage.",
      features: [
        "Import, export, and transit clearance",
        "Pre-arrival required-document review",
        "Step-by-step customs release follow-up",
        "Live milestone updates for your shipment",
      ],
      requiredDocuments: [
        "Commercial Register & Tax Card",
        "ACID / Shipment Invoice & Packing List",
        "Certificate of Origin & Customs Authorization",
      ],
      transitNote: "Expedited release once documents are verified",
      bestFor: "Importers and exporters needing compliant port clearance",
    },
  },
  {
    serviceKey: "air_freight",
    publicSlug: "air-freight",
    codeBadge: "AIR · EXPRESS",
    category: "freight",
    available: true,
    featured: true,
    ar: {
      title: "الشحن الجوي",
      shortDescription: "للشحنات المستعجلة والعينات التجارية الحساسة للوقت.",
      detailedDescription:
        "نقل جوي سريع ومنظّم للشحنات العاجلة، قطع الغيار، والعينات التجارية مع مراجعة الأوزان والأبعاد والمسار الجوي الأنسب لكل شحنة.",
      features: [
        "الشحنات المستعجلة والعينات التجارية",
        "تقدير دقيق لنوع البضاعة والأبعاد والوزن الحجمي",
        "مراجعة المسار الجوي والمواعيد",
        "متابعة وتحديثات حتى التسليم",
      ],
      requiredDocuments: [
        "بوليصة الشحن الجوي (AWB)",
        "الفاتورة التجارية وقائمة التعبئة",
        "بيان الأبعاد والوزن الحجمي",
      ],
      transitNote: "الأسرع للشحنات الحساسة للوقت",
      bestFor: "الشحنات العاجلة وعالية القيمة والعينات",
    },
    en: {
      title: "Air Freight",
      shortDescription: "For urgent shipments, spare parts, and commercial samples.",
      detailedDescription:
        "Fast, coordinated air cargo handling for time-critical freight, spare parts, and commercial samples with route, weight, and dimensional verification.",
      features: [
        "Urgent shipments and commercial samples",
        "Cargo type, weight, and dimensional review",
        "Air route and flight schedule coordination",
        "Continuous shipment milestone updates",
      ],
      requiredDocuments: [
        "Air Waybill (AWB)",
        "Commercial Invoice & Packing List",
        "Weight & Volumetric Dimensions Sheet",
      ],
      transitNote: "Fastest transit for time-critical cargo",
      bestFor: "Time-sensitive, high-value cargo and samples",
    },
  },
  {
    serviceKey: "land_freight",
    publicSlug: "road-freight",
    codeBadge: "LAND · ROAD",
    category: "freight",
    available: true,
    featured: true,
    ar: {
      title: "الشحن البري",
      shortDescription: "من المصنع للميناء، ومن الميناء للمخزن بأمان وتنسيق كامل.",
      detailedDescription:
        "خدمات نقل بري موثوقة لنقل الحاويات والبضائع بين المصانع والموانئ والمخازن وفق نقاط الاستلام والتسليم ومواصفات الوزن والأبعاد.",
      features: [
        "ربط مباشر بين المصنع والميناء والمخزن",
        "تحديد دقيق لنقاط الاستلام والتسليم",
        "مطابقة الكمية والوزن والأبعاد",
        "تنسيق كامل لحركة النقل والتحميل",
      ],
      requiredDocuments: [
        "إذن التسليم أو أمر التحميل",
        "بيان الكمية والوزن وعنوان التسليم",
      ],
      transitNote: "جدولة مرنة حسب المسار والمحافظة",
      bestFor: "نقل الحاويات والبضائع بين الموانئ والمصانع",
    },
    en: {
      title: "Land Freight",
      shortDescription: "Factory to port, and port to warehouse coordination.",
      detailedDescription:
        "Reliable road transport connecting factories, ports, and warehouses with scheduled pickup, weight and dimension matching, and delivery tracking.",
      features: [
        "Factory, port, and warehouse connectivity",
        "Exact pickup and delivery point scheduling",
        "Quantity, weight, and dimensions verification",
        "End-to-end transport coordination",
      ],
      requiredDocuments: [
        "Delivery Order / Loading Release",
        "Quantity, Weight & Delivery Address Details",
      ],
      transitNote: "Flexible scheduling by route and governorate",
      bestFor: "Container haulage and regional overland freight",
    },
  },
  {
    serviceKey: "warehousing",
    publicSlug: "warehousing",
    codeBadge: "WHS · STORAGE",
    category: "storage_special",
    available: true,
    featured: false,
    ar: {
      title: "التخزين والمخازن",
      shortDescription: "مراجعة احتياجات التخزين والمناولة حسب نوع البضاعة والمدة.",
      detailedDescription:
        "توفير حلول تخزين ومناولة مدروسة بالقرب من الموانئ ومحاور الحركة، بناءً على نوع البضاعة والكمية ومدة التخزين المطلوبة.",
      features: [
        "تصنيف دقيق لنوع البضاعة ومتطلبات حفظها",
        "تنظيم الكميات والأبعاد والمساحات",
        "مرونة في مدة التخزين المطلوبة",
        "تنسيق الموقع واحتياجات المناولة والتحميل",
      ],
      requiredDocuments: [
        "بيان نوع البضاعة والأبعاد",
        "المدة التقديرية للتخزين ومتطلبات المناولة",
      ],
      transitNote: "تجهيز حسب التوافر وطبيعة البضاعة",
      bestFor: "البضائع التجارية قبل التوزيع أو بعد الإفراج",
    },
    en: {
      title: "Warehousing",
      shortDescription: "Storage and handling reviewed by cargo type, volume, and duration.",
      detailedDescription:
        "Structured warehousing and handling solutions tailored to your cargo type, volume, storage duration, and proximity to Egyptian ports.",
      features: [
        "Cargo classification and storage requirements",
        "Quantity, dimensions, and space planning",
        "Flexible storage duration",
        "Location and handling coordination",
      ],
      requiredDocuments: [
        "Cargo Specification & Dimensions",
        "Estimated Storage Duration & Handling Needs",
      ],
      transitNote: "Allocated based on cargo type and duration",
      bestFor: "Post-clearance staging and inventory distribution",
    },
  },
  {
    serviceKey: "inland_transportation",
    publicSlug: "inland-transportation",
    codeBadge: "TRK · INLAND",
    category: "freight",
    available: true,
    featured: false,
    ar: {
      title: "النقل الداخلي والتوزيع",
      shortDescription: "توصيل داخلي من الميناء حتى باب المصنع أو المخزن.",
      detailedDescription:
        "تشغيل وتنسيق رحلات النقل الداخلي للحاويات والبضائع المفرج عنها مع متابعة وصول الشاحنات ومواعيد التفريغ وإعادة الحاويات الفارغة.",
      features: [
        "نقل مباشر من الموانئ لمقار العملاء",
        "متابعة مواعيد التحميل والتفريغ",
        "تنسيق إعادة الحاويات الفارغة للميناء",
        "تحديثات لحظية لمسار التسليم الداخلي",
      ],
      requiredDocuments: [
        "إذن الإفراج الجمركي",
        "بيانات موقع التفريغ ومسؤول الاستلام",
      ],
      transitNote: "تسليم داخلي منسق وفق جدول التفريغ",
      bestFor: "نقل الحاويات بعد الإفراج الجمركي مباشرة",
    },
    en: {
      title: "Inland Transportation",
      shortDescription: "Domestic haulage from port gate straight to your facility.",
      detailedDescription:
        "Dedicated domestic trucking for cleared containers and breakbulk cargo, coordinating gate-out, unloading windows, and empty container return.",
      features: [
        "Direct port-to-facility domestic haulage",
        "Loading and unloading slot coordination",
        "Empty container return management",
        "Real-time domestic delivery updates",
      ],
      requiredDocuments: [
        "Customs Release Permit",
        "Unloading Address & Consignee Contact",
      ],
      transitNote: "Coordinated immediately upon customs release",
      bestFor: "Door delivery of cleared import containers",
    },
  },
  {
    serviceKey: "general_inquiry",
    publicSlug: "cargo-insurance",
    codeBadge: "INS · SPECIAL",
    category: "storage_special",
    available: true,
    featured: false,
    ar: {
      title: "تأمين الشحنات والخدمات المتخصصة",
      shortDescription: "تأمين مناسب للشحنة ومراجعة المتطلبات اللوجستية الخاصة.",
      detailedDescription:
        "استفسر عن التأمين المناسب لقيمة شحنتك أو أرسل تفاصيل الشحنات ذات المتطلبات الخاصة لنراجع إمكانية التنفيذ والبنود المطلوبة قبل الاتفاق.",
      features: [
        "مراجعة خيارات تأمين البضائع حسب القيمة والمسار",
        "دراسة نوع البضاعة ومتطلباتها الخاصة",
        "تقييم الوزن والأبعاد والمناولة الخاصة",
        "مراجعة إمكانية التنفيذ قبل التعاقد",
      ],
      requiredDocuments: [
        "قيمة البضاعة ونوعها ومسار الرحلة",
        "أي اشتراطات فنية أو مستندات إضافية",
      ],
      transitNote: "دراسة فنية ومالية قبل الاعتماد",
      bestFor: "الشحنات عالية القيمة أو ذات الاشتراطات الخاصة",
    },
    en: {
      title: "Cargo Insurance & Specialized",
      shortDescription: "Shipment insurance guidance and special-handling feasibility review.",
      detailedDescription:
        "Ask about cargo insurance aligned with your shipment value and route, or submit special cargo requirements for feasibility review before agreeing terms.",
      features: [
        "Cargo insurance guidance by value and route",
        "Special cargo type and requirement review",
        "Weight, dimensions, and handling assessment",
        "Feasibility review prior to service commitment",
      ],
      requiredDocuments: [
        "Cargo Value, Type & Planned Route",
        "Any Technical Specifications or Permits",
      ],
      transitNote: "Technical and commercial review before booking",
      bestFor: "High-value shipments and project or special cargo",
    },
  },
]

export function getPublishedServicesCatalog(
  catalog: readonly PublishedServiceItem[] = PUBLISHED_SERVICES_CATALOG,
): PublishedServiceItem[] {
  return catalog.filter((item) => item.available)
}

export function getServiceByKey(
  serviceKey: string | null | undefined,
  catalog: readonly PublishedServiceItem[] = PUBLISHED_SERVICES_CATALOG,
): PublishedServiceItem | null {
  if (!serviceKey) return null
  const normalized = serviceKey.trim().toLowerCase()
  return (
    catalog.find(
      (item) => item.serviceKey === normalized || item.publicSlug === normalized,
    ) ?? null
  )
}

export function filterPublishedServices(params: {
  catalog?: readonly PublishedServiceItem[]
  category?: GuestServiceCategory | "all"
  query?: string
}): PublishedServiceItem[] {
  const activeCatalog = getPublishedServicesCatalog(params.catalog)
  const category = params.category ?? "all"
  const q = (params.query ?? "").trim().toLowerCase()

  return activeCatalog.filter((item) => {
    if (category !== "all" && item.category !== category) return false
    if (!q) return true
    return (
      item.serviceKey.includes(q) ||
      item.publicSlug.includes(q) ||
      item.codeBadge.toLowerCase().includes(q) ||
      item.ar.title.toLowerCase().includes(q) ||
      item.ar.shortDescription.toLowerCase().includes(q) ||
      item.en.title.toLowerCase().includes(q) ||
      item.en.shortDescription.toLowerCase().includes(q)
    )
  })
}

export interface QuoteServiceHandoffResult {
  allowed: boolean
  sanitizedServiceKey: PortalRequestServiceKey | null
  service: PublishedServiceItem | null
  reason?: "service_unavailable" | "invalid_service_key"
}

/**
 * MOB-008 Acceptance Guard:
 * Ensures only a currently available, canonical `serviceKey` can be passed to
 * the Quick Quote / Request form. Never forwards a stale, archived, or unavailable ID.
 */
export function resolveQuoteServiceHandoff(
  requestedKey: string | null | undefined,
  catalog: readonly PublishedServiceItem[] = PUBLISHED_SERVICES_CATALOG,
): QuoteServiceHandoffResult {
  if (!requestedKey || !requestedKey.trim()) {
    return { allowed: false, sanitizedServiceKey: null, service: null, reason: "invalid_service_key" }
  }
  const match = getServiceByKey(requestedKey, catalog)
  if (!match) {
    return { allowed: false, sanitizedServiceKey: null, service: null, reason: "invalid_service_key" }
  }
  if (!match.available) {
    return { allowed: false, sanitizedServiceKey: null, service: null, reason: "service_unavailable" }
  }
  const canonicalAllowed = (PORTAL_REQUEST_SERVICE_KEYS as readonly string[]).includes(match.serviceKey)
  if (!canonicalAllowed) {
    return { allowed: false, sanitizedServiceKey: null, service: null, reason: "invalid_service_key" }
  }
  return {
    allowed: true,
    sanitizedServiceKey: match.serviceKey,
    service: match,
  }
}

export interface GuestNavigationContext {
  selectedServiceKey: PortalRequestServiceKey | null
  quoteHandoffServiceKey: PortalRequestServiceKey | null
  detailReturnRoute: "guest_home" | "guest_services"
}

/** Clean guest state after sign-out — guarantees zero leftover customer context. */
export function createCleanGuestNavigationContext(): GuestNavigationContext {
  return {
    selectedServiceKey: null,
    quoteHandoffServiceKey: null,
    detailReturnRoute: "guest_home",
  }
}
