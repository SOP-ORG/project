// =====================================================================
// الـ Models المشتركة لكل الفريق (ملف واحد متفق عليه).
// المصدر: «دليل تنفيذ منصة تخطيط الفعاليات الذكية» + «ملحق حل التعارضات والنواقص» (الإصدار 2).
// الحقول المعلّمة بـ [ملحق §x] إضافات اختيارية من الملحق، والرقم يشير إلى القسم.
// أي تغيير في حقل يُناقش مع الفريق أولاً، لأنه يكسر عمل الآخرين.
// =====================================================================

// ===== أنواع مشتركة =====
export type Role =
  'Customer' | 'Company' | 'ServiceProvider' | 'DeliveryCompany' | 'DeliveryWorker' | 'Admin';
export type AccountStatus = 'Pending' | 'Approved' | 'Suspended' | 'Rejected';

export type RequestStatus =
  | 'Pending'
  | 'AwaitingPayment'
  | 'Confirmed'
  | 'Delivered'
  // بقايا طلبات إرجاع مبكر قديمة: الميزة أُلغيت، وتُعامل كتأجير مُسلَّم يُستلم إرجاعه عادياً.
  | 'EarlyReturnRequested'
  | 'Returned'
  | 'Completed'
  | 'Rejected'
  | 'Expired'
  | 'Cancelled';

export type PaymentMethod = 'Card' | 'Wallet' | 'CashOnDelivery' | 'Stripe';

export interface StripePayment {
  orderId: string;
  captureId: string;
  currency: 'USD';
  amount: string;
  amountJod: string;
  usdRate: number;
  capturedAt: string;
}

/** نوع الطلب كما يظهر في المسارات والدردشة والتقييم. */
export type RequestKind = 'order' | 'rental' | 'booking';

export interface Address {
  id: string;
  label: string; // البيت، القاعة...
  city: string;
  street: string;
  details?: string;
  /** موقع العنوان على الخريطة (اختياري). */
  lat?: number;
  lng?: number;
}

export interface WishlistItem {
  itemType: 'product' | 'service' | 'package';
  itemId: string;
}

// ===== 1. users =====
export interface User {
  id: string;
  firebaseUid: string;
  email: string;
  password: string; // للدخول بالوجه فقط (مشروع تدريبي، غير آمن للإنتاج)
  fullName: string;
  phone: string;
  avatarUrl?: string;
  role: Role;
  status: AccountStatus;
  rejectReason?: string; // سبب رفض الأدمن لحساب الشركة أو المزوّد أو شركة التوصيل
  faceToken?: string; // من Face++
  addresses: Address[];
  wishlist: WishlistItem[];
  business?: BusinessProfile; // للشركة والمزوّد وشركة التوصيل
  worker?: WorkerProfile; // لعامل التوصيل فقط
  createdAt: string;
}

/** منطقة خدمة لشركة التوصيل: المدينة ورسم التوصيل إليها (JOD) لكل توصيلة. */
export interface DeliveryZone {
  city: string;
  fee: number;
}

/** بيانات عامل التوصيل. حسابه تنشئه شركته، ويدخل به بالإيميل وكلمة المرور. */
export interface WorkerProfile {
  deliveryCompanyId: string;
  nationalId: string;
  vehicleType: string;
  plateNumber?: string;
  active: boolean;
}

export interface BusinessProfile {
  name: string;
  logoUrl?: string;
  coverUrl?: string;
  description: string;
  city: string;
  location: string;
  website?: string;
  coveredAreas: string[];
  gallery: string[]; // صور الأعمال السابقة
  deliveryZones?: DeliveryZone[]; // لشركة التوصيل فقط
}

// ===== 2. categories =====
export interface Category {
  id: string;
  nameAr: string;
  nameEn: string;
  appliesTo: 'product' | 'service' | 'venue' | 'catering';
  icon?: string;
  parentId?: string;
}

// ===== 3. products =====
export interface Product {
  id: string;
  companyId: string;
  categoryId: string;
  name: string;
  description: string;
  images: string[];
  offerType: 'sale' | 'rent' | 'both';
  salePrice?: number;
  dailyPrice?: number;
  weeklyPrice?: number;
  /** سعر 30 يوماً. للتأجير يكفي سعر واحد على الأقل من اليومي أو الأسبوعي أو الشهري. */
  monthlyPrice?: number;
  /** غرامة كل يوم تأخير للوحدة. غيابها = السعر اليومي (أو ما يعادله). */
  lateFeePerDay?: number;
  deposit: number;
  /** شركات التوصيل المسموحة لهذا المنتج (واحدة على الأقل). التوصيل الذاتي غير مسموح. */
  deliveryCompanyIds: string[];
  /** رسم تركيب الوحدة الواحدة. 0 أو غيابه = لا يحتاج تركيب. إجباري في التأجير واختياري في الشراء. */
  setupFee?: number;
  /** حجم المنتج للتوصيل: يحدد أصغر مركبة تصلح له. غائب = medium. */
  deliverySize?: DeliverySize;
  totalQuantity: number;
  soldQuantity: number;
  condition: 'New' | 'Excellent' | 'Good' | 'Fair';
  specifications: { key: string; value: string }[];
  rentalTerms?: string;
  availableFrom?: string;
  availableTo?: string;
  qrCode: string; // نص فريد يُولَّد منه رمز QR
  keywords: string[];
  ratingAvg: number;
  ratingCount: number;
  createdAt: string;
}

// ===== 4. services (خدمات + قاعات + تموين) =====
export type ServiceType = 'service' | 'venue' | 'catering';

export interface ServiceItem {
  id: string;
  providerId: string;
  categoryId: string;
  type: ServiceType;
  name: string;
  description: string;
  images: string[];
  pricingModel: 'perHour' | 'perBooking' | 'perPerson';
  basePrice: number;
  capacity: number; // عدد الحجوزات المتزامنة (القاعة = 1)
  maxGuests?: number; // سعة القاعة
  minOrder?: number; // الحد الأدنى للتموين بالأشخاص
  amenities?: string[]; // مرافق القاعة
  /** أنواع الفعاليات المناسبة للقاعة. غيابه = مناسبة لكل الأنواع. */
  eventTypes?: EventType[];
  menu?: { name: string; pricePerPerson: number; items: string[] }[];
  tiers: { name: string; price: number; features: string[] }[]; // باقات داخلية
  coveredAreas: string[];
  workingDays: number[]; // 0 = الأحد
  openTime: string; // 'HH:mm'
  closeTime: string;
  paymentDeadlineHours: number; // القيمة الافتراضية في نافذة الموافقة [ملحق §6.2]
  bookingTerms?: string;
  ratingAvg: number;
  ratingCount: number;
  createdAt: string;
}

/** حقول الربط المشتركة بين الطلبات الثلاثة. [ملحق §6.4، §9، §10] */
export interface RequestLinks {
  stripePayment?: StripePayment;
  stripeDuePayment?: StripePayment;
  packageId?: string; // [ملحق §9] الباقة التي جاء منها الطلب
  bundleId?: string; // [ملحق §9، §10] نص مشترك بين طلبات الكتلة الواحدة
  rfqId?: string; // [ملحق §10]
  quoteId?: string; // [ملحق §10]
  cancelReason?: string; // [ملحق §6.4]
}

// ===== 5. orders (شراء) =====
export interface OrderItem {
  productId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  /** رسم تركيب الوحدة وقت الطلب إن اختار العميل التركيب لهذا البند. */
  setupFee?: number;
}

export interface Order extends RequestLinks {
  id: string;
  customerId: string;
  companyId: string;
  eventId?: string;
  items: OrderItem[];
  addressId: string;
  /** شركة التوصيل التي قبلت المهمة (تُعرف بعد قبولها، ولا تظهر للعميل). */
  deliveryCompanyId?: string;
  /** شركات التوصيل المناسبة وقت الطلب: تصلها المهمة بعد الدفع. */
  deliveryCandidateIds: string[];
  deliveryCity: string; // مدينة العنوان وقت الطلب (تحدد رسم الشركة)
  deliveryFee: number; // رسم شركة التوصيل لمدينة العنوان
  setupFee: number; // مجموع التركيب المختار (0 إن لم يُختر)
  totalCost: number;
  status: RequestStatus;
  paymentDeadline?: string;
  paymentMethod?: PaymentMethod;
  paidAt?: string;
  rejectReason?: string;
  refundAmount?: number; // [ملحق §6.4]
  createdAt: string;
}

// ===== 6. rentals =====
/** نسخة ثابتة من أسعار المنتج وقت الطلب. [ملحق §4.1] */
export interface RentalPricingSnapshot {
  /** 0 = لا يؤجَّر باليوم (تُقرَّب المدة لأصغر وحدة متاحة). */
  dailyPrice: number;
  /** 0 = لا يوجد سعر أسبوعي. */
  weeklyPrice: number;
  monthlyPrice?: number;
  lateFeePerDay?: number;
  deposit: number; // للوحدة
}

export interface ConditionCheck {
  notes: string;
  images: string[];
}

export interface Rental extends RequestLinks {
  id: string;
  customerId: string;
  companyId: string;
  productId: string;
  eventId?: string;
  startDate: string;
  endDate: string;
  quantity: number;
  rentalCost: number;
  deposit: number;
  deliveryCompanyId?: string;
  deliveryCandidateIds: string[];
  deliveryCity: string;
  deliveryFee: number;
  setupFee: number; // التركيب إجباري ومشمول في الإجمالي إن كان للمنتج رسم تركيب
  totalCost: number;
  addressId: string;
  status: RequestStatus;
  paymentDeadline?: string;
  paymentMethod?: PaymentMethod;
  paidAt?: string;
  contract?: {
    terms: string;
    customerSignature?: string;
    companySignature?: string;
    signedAt?: string;
  };
  conditionCheckOut?: ConditionCheck; // عند التسليم
  conditionCheckIn?: ConditionCheck; // عند الإرجاع
  actualReturnDate?: string;
  refundAmount?: number;
  depositRefunded?: number;
  rejectReason?: string;
  pricing?: RentalPricingSnapshot; // [ملحق §4.1]
  lateFee?: number; // [ملحق §7.3]
  damageDeduction?: number; // [ملحق §7.4]
  damageReason?: string; // [ملحق §7.4]
  damageGrade?: 'none' | 'minor' | 'moderate' | 'severe'; // [ملحق §7.4]
  amountDue?: number; // ما يتجاوز التأمين بعد الإرجاع [ملحق §7.3]
  duePaidAt?: string; // وقت دفع amountDue
  createdAt: string;
}

// ===== 7. bookings =====
export type BookingChangeType = 'ExtendDuration' | 'ChangeGuests' | 'ChangeDate';

export interface BookingChange {
  type: BookingChangeType;
  oldValue: string;
  newValue: string;
  extraCost: number; // سالب = استرداد [ملحق §8]
  paid: boolean;
  at: string;
  dueBy?: string; // [ملحق §8] آخر موعد لدفع الفرق (ISO)
  reverted?: boolean; // [ملحق §8] تراجع لعدم الدفع
}

export interface Booking extends RequestLinks {
  id: string;
  customerId: string;
  providerId: string;
  serviceId: string;
  serviceType: ServiceType;
  eventId?: string;
  date: string;
  startTime: string;
  endTime: string;
  guests: number;
  tierName?: string;
  menuName?: string; // [ملحق §4.2]
  unitPrice?: number; // [ملحق §4.1] سعر الوحدة وقت الحجز
  location?: string;
  notes?: string;
  totalCost: number; // يزيد فقط عند دفع فرق التعديل [ملحق §8]
  status: RequestStatus;
  paymentDeadline?: string;
  paymentMethod?: PaymentMethod;
  paidAt?: string;
  changes: BookingChange[];
  rejectReason?: string;
  refundAmount?: number; // [ملحق §6.4]
  createdAt: string;
}

// ===== 8. events =====
export type EventType =
  'Wedding' | 'Conference' | 'Exhibition' | 'Birthday' | 'Graduation' | 'Other';

export interface EventRequirement {
  id: string;
  title: string;
  categoryId: string;
  quantity: number;
  status: 'Needed' | 'Linked' | 'Done';
  /** العنصر الحقيقي من الموقع الذي اقترحه الذكاء الاصطناعي لهذا الاحتياج (قبل الطلب والربط). */
  item?: { type: 'product' | 'service' | 'venue' | 'catering'; id: string; name: string; image?: string };
  linkedType?: RequestKind;
  linkedId?: string;
}

/** بند في توزيع ميزانية الفعالية (من مخطط الميزانية بالذكاء الاصطناعي). */
export interface EventBudgetLine {
  itemType?: 'product' | 'service' | 'venue' | 'catering';
  item: string;
  quantity: number;
  amount: number;
  rent: boolean;
  note?: string;
}

export interface EventTask {
  id: string;
  title: string;
  assigneeEmail?: string;
  dueDate?: string;
  done: boolean;
}

export interface EventTeamMember {
  email: string;
  role: 'Editor' | 'Viewer';
}

export interface EventScheduleItem {
  start: string;
  end: string;
  title: string;
  speaker?: string;
}

export interface EventChatMessage {
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
}

export interface EventPlan {
  id: string;
  customerId: string;
  name: string;
  type: EventType;
  date: string;
  startTime?: string;
  endTime?: string;
  location: string;
  attendees: number;
  budget: number;
  description?: string;
  venueImageUrl?: string;
  /** توزيع الميزانية المحفوظ من «مخطط الميزانية» (اختياري؛ الفعاليات القديمة بدونه). */
  budgetPlan?: EventBudgetLine[];
  requirements: EventRequirement[];
  tasks: EventTask[];
  team: EventTeamMember[];
  schedule: EventScheduleItem[];
  /** الميزة 30: دروس مستفادة يكتبها فريق الفعالية. */
  lessons?: string;
  /** الميزة 26: محادثة فريق الفعالية. */
  chat?: EventChatMessage[];
  createdAt: string;
}

// ===== 9. reviews =====
export interface Review {
  id: string;
  customerId: string;
  targetType: 'product' | 'service' | 'package' | 'business';
  targetId: string;
  sourceType: RequestKind; // الطلب المكتمل الذي يسمح بالتقييم
  sourceId: string;
  rating: number; // 1 إلى 5
  comment: string;
  createdAt: string;
}

// ===== 10. comments =====
export interface Comment {
  id: string;
  userId: string;
  userName: string;
  targetType: 'product' | 'service';
  targetId: string;
  parentId?: string; // للرد على تعليق
  text: string;
  likes: string[]; // معرّفات المستخدمين
  createdAt: string;
}

// ===== 11. messages =====
export type ChatIntent = 'ExtendDuration' | 'ChangeGuests' | 'ChangeDate' | 'Cancel' | 'None';

export interface Message {
  id: string;
  threadType: RequestKind | 'rfq';
  /** لمحادثات RFQ: `${rfqId}_${businessId}` [ملحق §10]. وإلا معرّف الطلب. */
  threadId: string;
  senderId: string;
  receiverId: string;
  text: string;
  aiSuggestion?: { intent: ChatIntent; params: Record<string, unknown>; applied: boolean };
  read: boolean;
  createdAt: string;
}

// ===== 12. notifications =====
export type NotificationType =
  // من الدليل
  | 'RequestReceived'
  | 'RequestApproved'
  | 'RequestRejected'
  | 'PaymentDue'
  | 'PaymentReceived'
  | 'Expired'
  | 'DeliveryDue'
  | 'ReturnDue'
  | 'NewMessage'
  | 'NewQuote'
  | 'AccountApproved'
  | 'EventReminder'
  | 'ScheduleChanged'
  | 'TeamMessage'
  // [ملحق §12.2]
  | 'RequestCancelled'
  | 'Delivered'
  | 'ReturnRequested'
  | 'Returned'
  | 'Completed'
  | 'RefundIssued'
  | 'AccountSuspended'
  | 'AccountRejected'
  | 'NewBusinessPending'
  | 'QuoteAccepted'
  | 'QuoteRejected'
  | 'ChangeProposed'
  | 'ChangeApplied'
  // دورة التوصيل
  | 'DeliveryRequested'
  | 'DeliveryAccepted'
  | 'DeliveryRejected'
  | 'DeliveryAssigned'
  | 'DeliveryPickedUp'
  | 'DeliveryCancelled'
  | 'DeliveryAvailable'
  // طلب عميل لم يجد له مساعد التسوق مطابقاً أو كمية كافية (للأدمن)
  | 'MissingDemand'
  // للعميل: أرسل المساعد طلب عرض سعر باكيج نيابة عنه
  | 'RfqSent'
  // لصاحب السلة: اختار شخص شاركه الرابط منتجات لسلته
  | 'SharedCartUpdated'
  // سجل صامت (لا يراه أحد كإشعار): بحث أو طلب لم يجد نتيجة، لتحليل فرص السوق للمورّدين
  | 'MarketSignal';

export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string; // مسار الصفحة داخل التطبيق
  params?: Record<string, string>; // [ملحق §12.2] قيم تُدرج في نص الترجمة
  read: boolean;
  createdAt: string;
}

// ===== 12b. deliveries (دورة التوصيل) =====
export type DeliveryPurpose = 'delivery' | 'pickup';
export type DeliveryStatus =
  'Requested' | 'Accepted' | 'Assigned' | 'PickedUp' | 'OnTheWay' | 'Delivered' | 'Cancelled';

/**
 * مهمة توصيل واحدة لرحلة واحدة. الباقة (bundle) رحلة واحدة تشمل كل طلباتها.
 * delivery: من صاحب المنتج إلى العميل. pickup: استلام الإرجاع من العميل وتسليمه لصاحب المنتج.
 */
/** حجم المنتج عند التوصيل: small دراجة فما فوق، medium سيارة، large فان، xlarge شاحنة. */
export type DeliverySize = 'small' | 'medium' | 'large' | 'xlarge';

/** خطوة في سجل مهمة التوصيل: تغذي التتبع. */
export interface DeliveryEvent {
  status: DeliveryStatus;
  at: string;
}

export interface Delivery {
  id: string;
  purpose: DeliveryPurpose;
  kind: 'order' | 'rental';
  requestIds: string[];
  bundleId?: string;
  customerId: string;
  ownerId: string; // الشركة صاحبة المنتج
  /** شركات التوصيل التي وصلها الطلب. أول من يقبل تأخذه وتختفي عن الباقين. */
  candidateIds: string[];
  /** الشركة التي قبلت. */
  deliveryCompanyId?: string;
  workerId?: string;
  addressId: string;
  city: string; // نسخة من مدينة العنوان وقت الطلب
  fee: number;
  setupRequired: boolean;
  setupDone?: boolean;
  /** صورة ملتقطة مباشرة لحظة التسليم (رابط أو Data URL). */
  proofPhoto?: string;
  /** صورة التركيب بعد إنجازه، إن كانت المهمة تتطلب تركيباً. */
  setupPhoto?: string;
  /** أكبر حجم بين منتجات المهمة: يحدد العمال الذين تُبثّ لهم. */
  requiredSize?: DeliverySize;
  status: DeliveryStatus;
  /** سجل الحالات بأوقاتها لعرض التتبع. */
  history?: DeliveryEvent[];
  note?: string;
  /** فرق الرسم بعد تغيير الشركة: موجب دفعه العميل، سالب رُدّ إليه. */
  feeAdjustment?: number;
  deliveredAt?: string;
  createdAt: string;
}

// ===== 13. packages =====
export interface PackageItem {
  itemType: 'product' | 'service';
  itemId: string;
  name: string;
  quantity: number;
}

export interface Package {
  id: string;
  ownerId: string;
  ownerRole: 'Company' | 'ServiceProvider';
  /** [ملحق §9] إلزامي لباقات الشركات. sale: price سعر الباقة. rent: price سعرها اليومي. */
  offerType?: 'sale' | 'rent';
  name: string;
  description: string;
  images: string[];
  eventType: string;
  attendees: number;
  items: PackageItem[];
  price: number;
  active: boolean;
  createdAt: string;
}

// ===== 14. rfqs =====
export interface Quote {
  id: string;
  businessId: string;
  businessName: string;
  price: number;
  details: string;
  validUntil: string;
  status: 'Submitted' | 'Accepted' | 'Rejected';
  linkedType?: RequestKind; // [ملحق §10] الطلب الناتج عن العرض
  linkedId?: string; // [ملحق §10]
  createdAt: string;
}

export interface Rfq {
  id: string;
  customerId: string;
  eventId?: string;
  title: string;
  description: string;
  eventDate: string;
  budget?: number;
  deadline: string; // آخر موعد لاستقبال العروض
  status: 'Open' | 'Closed' | 'Awarded';
  quotes: Quote[];
  createdAt: string;
}
