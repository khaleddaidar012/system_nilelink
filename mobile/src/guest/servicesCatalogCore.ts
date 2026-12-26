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

export type GuestServiceIconName =
  | "ship"
  | "plane"
  | "truck"
  | "shield-check"
  | "container"
  | "warehouse"

export interface LocalizedServiceCopy {
  title: string
  shortDescription: string
  detailHeadline: string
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
  iconName: GuestServiceIconName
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
    iconName: "ship",
    category: "freight",
    available: true,
    featured: true,
    ar: {
      title: "شحن بحري",
      shortDescription: "FCL وLCL لكل الموانئ الكبرى",
      detailHeadline: "FCL وLCL من كل الموانئ المصرية",
      detailedDescription:
        "حاوية كاملة أو مساحة مشتركة، بالحجز مع الخطوط الملاحية الكبرى، وكل تكلفة مفصّلة قبل الشحن.",
      features: [
        "عرض سعر مفصّل خلال 24 ساعة",
        "متابعة المراحل لحظيًا في التطبيق",
        "التخليص الجمركي في نفس الطلب",
        "20GP · 40GP · 40HC · مبرّدة · Flat rack",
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
      title: "Sea freight",
      shortDescription: "FCL & LCL to major global ports",
      detailHeadline: "FCL & LCL from all Egyptian ports",
      detailedDescription:
        "Full containers or shared space booked with major shipping lines, with every cost itemised before sailing.",
      features: [
        "Itemised quote within 24 hours",
        "Live milestone tracking in the app",
        "Customs clearance in the same request",
        "20GP · 40GP · 40HC · Reefer · Flat rack",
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
    serviceKey: "air_freight",
    publicSlug: "air-freight",
    codeBadge: "AIR · EXPRESS",
    iconName: "plane",
    category: "freight",
    available: true,
    featured: true,
    ar: {
      title: "شحن جوي",
      shortDescription: "للشحنات العاجلة وعالية القيمة",
      detailHeadline: "شحن جوي سريع للشحنات العاجلة",
      detailedDescription:
        "نقل جوي سريع ومنظّم للشحنات العاجلة، قطع الغيار، والعينات التجارية مع مراجعة الأوزان والأبعاد والمسار الأنسب.",
      features: [
        "عرض سعر مفصّل خلال 24 ساعة",
        "متابعة المراحل لحظيًا في التطبيق",
        "التخليص الجمركي في نفس الطلب",
        "الشحنات العاجلة والعينات والوزن الحجمي",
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
      title: "Air freight",
      shortDescription: "For urgent and high-value cargo",
      detailHeadline: "Fast air cargo for time-critical shipments",
      detailedDescription:
        "Fast, coordinated air cargo handling for urgent freight, spare parts, and samples with clear line-by-line pricing.",
      features: [
        "Itemised quote within 24 hours",
        "Live milestone tracking in the app",
        "Customs clearance in the same request",
        "Urgent cargo, samples & volumetric checks",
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
    iconName: "truck",
    category: "freight",
    available: true,
    featured: true,
    ar: {
      title: "نقل بري",
      shortDescription: "من وإلى الميناء وعبر الحدود",
      detailHeadline: "نقل بري من المصنع للميناء والمخزن",
      detailedDescription:
        "خدمات نقل بري موثوقة للحاويات والبضائع بين المصانع والموانئ والمخازن وعبر الحدود وفق جدول تسليم واضح.",
      features: [
        "عرض سعر مفصّل خلال 24 ساعة",
        "متابعة المراحل لحظيًا في التطبيق",
        "ربط المصنع والميناء والمخزن بدقة",
        "تنسيق التحميل والتفريغ وإعادة الحاويات",
      ],
      requiredDocuments: [
        "إذن التسليم أو أمر التحميل",
        "بيان الكمية والوزن وعنوان التسليم",
      ],
      transitNote: "جدولة مرنة حسب المسار والمحافظة",
      bestFor: "نقل الحاويات والبضائع بين الموانئ والمصانع",
    },
    en: {
      title: "Land transportation",
      shortDescription: "Port haulage and cross-border freight",
      detailHeadline: "Factory to port, and port to warehouse",
      detailedDescription:
        "Reliable overland transport connecting factories, ports, and warehouses with scheduled pickup and delivery tracking.",
      features: [
        "Itemised quote within 24 hours",
        "Live milestone tracking in the app",
        "Direct factory, port & warehouse links",
        "Loading, unloading & empty container return",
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
    serviceKey: "customs_clearance",
    publicSlug: "customs-clearance",
    codeBadge: "ACD · NAFEZA",
    iconName: "shield-check",
    category: "clearance",
    available: true,
    featured: true,
    ar: {
      title: "تخليص جمركي",
      shortDescription: "ACID ونموذج 46 والمعاينات",
      detailHeadline: "تخليص جمركي كامل قبل وصول الشحنة",
      detailedDescription:
        "استيراد وتصدير وترانزيت عبر منظومة نافذة وACID ونموذج 46، مع فحص مسبق للمستندات لتفادي أي تأخير أو أرضيات.",
      features: [
        "عرض سعر مفصّل خلال 24 ساعة",
        "متابعة المراحل لحظيًا في التطبيق",
        "مراجعة ACID ونموذج 46 والمستندات مسبقًا",
        "إدارة المعاينات والإفراج الجمركي السريع",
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
      title: "Customs clearance",
      shortDescription: "ACID, Form 46 & inspections",
      detailHeadline: "Compliant customs clearance, documents first",
      detailedDescription:
        "Import, export, and transit clearance via NAFEZA, ACID, and Form 46 with pre-arrival document review to avoid demurrage.",
      features: [
        "Itemised quote within 24 hours",
        "Live milestone tracking in the app",
        "Pre-arrival ACID & Form 46 document review",
        "Inspections and rapid customs release",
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
    serviceKey: "inland_transportation",
    publicSlug: "inland-transportation",
    codeBadge: "DOOR · D2D",
    iconName: "container",
    category: "freight",
    available: true,
    featured: false,
    ar: {
      title: "من الباب للباب",
      shortDescription: "جهة واحدة من المصنع للمشتري",
      detailHeadline: "شحن متكامل من المصنع حتى المشتري",
      detailedDescription:
        "تنسيق شامل لكل مراحل النقل الداخلي والدولي والتخليص الجمركي من نقطة واحدة وبفاتورة واضحة ومفصّلة.",
      features: [
        "عرض سعر مفصّل خلال 24 ساعة",
        "متابعة المراحل لحظيًا في التطبيق",
        "التخليص الجمركي والنقل الداخلي في نفس الطلب",
        "مسؤول عمليات واحد من المصنع حتى التسليم",
      ],
      requiredDocuments: [
        "إذن الإفراج الجمركي",
        "بيانات موقع التحميل والتفريغ ومسؤول الاستلام",
      ],
      transitNote: "تسليم منسق من الباب للباب",
      bestFor: "نقل الحاويات والشحنات المتكاملة من المصنع للمشتري",
    },
    en: {
      title: "Door-to-door",
      shortDescription: "One contact from factory to buyer",
      detailHeadline: "Single-contact freight from factory to buyer",
      detailedDescription:
        "End-to-end domestic pickup, international shipping, customs clearance, and final delivery managed by one team.",
      features: [
        "Itemised quote within 24 hours",
        "Live milestone tracking in the app",
        "Customs clearance & inland haulage combined",
        "Single point of contact until final delivery",
      ],
      requiredDocuments: [
        "Customs Release Permit",
        "Pickup, Unloading Address & Consignee Contact",
      ],
      transitNote: "Coordinated door-to-door delivery",
      bestFor: "Turnkey import/export deliveries with one operator",
    },
  },
  {
    serviceKey: "warehousing",
    publicSlug: "warehousing",
    codeBadge: "WHS · SPECIAL",
    iconName: "warehouse",
    category: "storage_special",
    available: true,
    featured: false,
    ar: {
      title: "التخزين والشحنات الخاصة",
      shortDescription: "تخزين وشحنات خاصة وخطرة",
      detailHeadline: "حلول تخزين ومناولة للشحنات الخاصة",
      detailedDescription:
        "توفير مساحات تخزين ومناولة مدروسة بالقرب من الموانئ، ودراسة متطلبات الشحنات الخاصة والخطرة قبل التنفيذ.",
      features: [
        "عرض سعر مفصّل خلال 24 ساعة",
        "متابعة المراحل لحظيًا في التطبيق",
        "مراجعة نوع البضاعة والأبعاد ومدة التخزين",
        "تجهيز الشحنات الخاصة والخطرة وفق الاشتراطات",
      ],
      requiredDocuments: [
        "بيان نوع البضاعة والأبعاد",
        "المدة التقديرية للتخزين ومتطلبات المناولة",
      ],
      transitNote: "تجهيز حسب التوافر وطبيعة البضاعة",
      bestFor: "البضائع التجارية والشحنات الخاصة قبل التوزيع",
    },
    en: {
      title: "Warehousing & special cargo",
      shortDescription: "Storage, project & hazardous cargo",
      detailHeadline: "Warehousing & special-cargo handling",
      detailedDescription:
        "Structured warehousing near Egyptian ports plus feasibility and compliance planning for special and hazardous cargo.",
      features: [
        "Itemised quote within 24 hours",
        "Live milestone tracking in the app",
        "Cargo type, dimensions & duration planning",
        "Special and hazardous cargo handling",
      ],
      requiredDocuments: [
        "Cargo Specification & Dimensions",
        "Estimated Storage Duration & Handling Needs",
      ],
      transitNote: "Allocated based on cargo type and duration",
      bestFor: "Post-clearance staging and special/hazardous cargo",
    },
  },
  {
    serviceKey: "general_inquiry",
    publicSlug: "cargo-insurance",
    codeBadge: "INS · CUSTOM",
    iconName: "shield-check",
    category: "storage_special",
    available: true,
    featured: false,
    ar: {
      title: "تأمين الشحنات واستفسار عام",
      shortDescription: "تغطية تأمينية واستشارات لوجستية",
      detailHeadline: "تأمين الشحنة والاستشارات اللوجستية",
      detailedDescription:
        "استفسر عن التأمين المناسب لقيمة شحنتك أو أرسل تفاصيل المتطلبات الخاصة لنراجع إمكانية التنفيذ قبل الاتفاق.",
      features: [
        "عرض سعر مفصّل خلال 24 ساعة",
        "مراجعة خيارات تأمين البضائع حسب القيمة",
        "دراسة المسار والبنود المطلوبة قبل الاتفاق",
        "دعم مباشر من فريق عمليات نايل لينك",
      ],
      requiredDocuments: [
        "قيمة البضاعة ونوعها ومسار الرحلة",
        "أي اشتراطات فنية أو مستندات إضافية",
      ],
      transitNote: "دراسة فنية ومالية قبل الاعتماد",
      bestFor: "الشحنات عالية القيمة والاستفسارات الخاصة",
    },
    en: {
      title: "Cargo insurance & inquiry",
      shortDescription: "Coverage guidance & custom requests",
      detailHeadline: "Cargo insurance & tailored logistics advice",
      detailedDescription:
        "Ask about shipment insurance aligned with your cargo value and route, or submit custom requirements for review.",
      features: [
        "Itemised quote within 24 hours",
        "Insurance options reviewed by cargo value",
        "Route and feasibility review before booking",
        "Direct guidance from NileLink operations",
      ],
      requiredDocuments: [
        "Cargo Value, Type & Planned Route",
        "Any Technical Specifications or Permits",
      ],
      transitNote: "Technical and commercial review before booking",
      bestFor: "High-value shipments and bespoke logistics inquiries",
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
  const qStem = q.startsWith("ال") && q.length > 3 ? q.slice(2) : q

  return activeCatalog.filter((item) => {
    if (category !== "all" && item.category !== category) return false
    if (!q) return true
    const haystack = [
      item.serviceKey,
      item.publicSlug,
      item.codeBadge,
      item.ar.title,
      item.ar.shortDescription,
      item.ar.detailHeadline,
      item.ar.detailedDescription,
      ...item.ar.requiredDocuments,
      item.en.title,
      item.en.shortDescription,
      item.en.detailHeadline,
      item.en.detailedDescription,
    ]
      .join(" ")
      .toLowerCase()
    return haystack.includes(q) || haystack.includes(qStem)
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
  trackQuery: string
}

/** Clean guest state after sign-out — guarantees zero leftover customer context. */
export function createCleanGuestNavigationContext(): GuestNavigationContext {
  return {
    selectedServiceKey: null,
    quoteHandoffServiceKey: null,
    detailReturnRoute: "guest_home",
    trackQuery: "",
  }
}
