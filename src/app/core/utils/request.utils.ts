import { Booking, Order, Rental, RequestKind, RequestStatus } from '../models';
import { bookingStartMoment, combineDateTime, rentalStartMoment } from './date.utils';

export type AnyRequest = Order | Rental | Booking;

/** أخطاء دورة الطلب. الصفحات تعرض errors.flow.<code>. */
export type FlowErrorCode =
  | 'INVALID_TRANSITION'
  | 'NOT_AVAILABLE'
  | 'NOT_ENOUGH_TIME'
  | 'PAYMENT_EXPIRED'
  | 'NOT_PAID'
  | 'METHOD_NOT_ALLOWED'
  | 'TOO_EARLY'
  | 'NOT_SIGNED'
  | 'INVALID_DATE'
  | 'DAMAGE_DETAILS_REQUIRED'
  | 'QR_MISMATCH'
  | 'INVALID_RATING'
  | 'NOT_ALLOWED'
  | 'ALREADY_REVIEWED'
  | 'QUANTITY_BELOW_SOLD'
  | 'HAS_OPEN_REQUESTS'
  | 'INVALID_PACKAGE'
  | 'PACKAGE_PRICE_TOO_HIGH'
  | 'INVALID_GUESTS'
  | 'OUTSIDE_HOURS'
  | 'INVALID_SPLIT'
  | 'INVITE_SELF'
  | 'INVITE_NO_ACCOUNT'
  | 'INVITE_NOT_CUSTOMER'
  | 'INVITE_EXISTS'
  | 'LINKED_ELSEWHERE'
  | 'RFQ_CLOSED'
  | 'QUOTE_EXPIRED'
  | 'NOT_APPROVED'
  | 'ALREADY_CONVERTED'
  | 'INVALID_RFQ'
  | 'INVALID_QUOTE'
  | 'NO_DELIVERY_COMPANY'
  | 'ALREADY_TAKEN'
  | 'PROOF_REQUIRED'
  | 'VEHICLE_TOO_SMALL'
  | 'DELIVERY_NOT_ALLOWED'
  | 'INVALID_DELIVERY'
  | 'INVALID_WORKER'
  | 'SETUP_REQUIRED'
  | 'RESELECT_EXPIRED'
  | 'INVALID_ACCOUNT'
  | 'ADMIN_PROTECTED';

export class FlowError extends Error {
  constructor(readonly code: FlowErrorCode) {
    super(code);
    this.name = 'FlowError';
  }
}

/** مفتاح الترجمة المناسب لأي خطأ من دورة الطلب. */
export function flowErrorKey(err: unknown): string {
  return err instanceof FlowError ? `errors.flow.${err.code}` : 'errors.generic';
}

/**
 * مصفوفة الانتقالات المسموحة. [ملحق §2]
 * RequestFlowService يرفض أي انتقال غير موجود هنا.
 */
export const TRANSITIONS: Record<RequestKind, Partial<Record<RequestStatus, RequestStatus[]>>> = {
  order: {
    Pending: ['AwaitingPayment', 'Rejected', 'Expired', 'Cancelled'],
    AwaitingPayment: ['Confirmed', 'Expired', 'Cancelled'],
    Confirmed: ['Delivered', 'Cancelled'],
    Delivered: ['Completed'],
  },
  rental: {
    Pending: ['AwaitingPayment', 'Rejected', 'Expired', 'Cancelled'],
    AwaitingPayment: ['Confirmed', 'Expired', 'Cancelled'],
    Confirmed: ['Delivered', 'Cancelled'],
    Delivered: ['Returned'],
    // طلبات إرجاع مبكر قديمة فقط (الميزة أُلغيت): تُستلم كإرجاع عادي.
    EarlyReturnRequested: ['Returned'],
    Returned: ['Completed'],
  },
  booking: {
    Pending: ['AwaitingPayment', 'Rejected', 'Expired', 'Cancelled'],
    AwaitingPayment: ['Confirmed', 'Expired', 'Cancelled'],
    Confirmed: ['Completed', 'Cancelled'],
  },
};

export function canTransition(kind: RequestKind, from: RequestStatus, to: RequestStatus): boolean {
  return TRANSITIONS[kind][from]?.includes(to) ?? false;
}

export function assertTransition(kind: RequestKind, from: RequestStatus, to: RequestStatus): void {
  if (!canTransition(kind, from, to)) throw new FlowError('INVALID_TRANSITION');
}

/** المالك: الشركة للشراء والتأجير، والمزوّد للحجز. */
export function ownerIdOf(kind: RequestKind, r: AnyRequest): string {
  return kind === 'booking' ? (r as Booking).providerId : (r as Order | Rental).companyId;
}

/** لحظة البداية: للحجز date + startTime، وللتأجير بداية يوم startDate، والشراء بلا لحظة بداية. [ملحق §2] */
export function startMomentOf(kind: RequestKind, r: AnyRequest): Date | null {
  if (kind === 'booking') return bookingStartMoment(r as Booking);
  if (kind === 'rental') return rentalStartMoment(r as Rental);
  return null;
}

/** لحظة نهاية الحجز. */
export function bookingEndMoment(b: Pick<Booking, 'date' | 'endTime'>): Date {
  return combineDateTime(b.date, b.endTime);
}

const PLURAL: Record<RequestKind, string> = {
  order: 'orders',
  rental: 'rentals',
  booking: 'bookings',
};

/** رابط صفحة العميل للطلب. */
export function customerLink(kind: RequestKind): string {
  return `/me/${PLURAL[kind]}`;
}

/** رابط صفحة المالك للطلب. */
export function ownerLink(kind: RequestKind): string {
  return kind === 'booking' ? '/provider/bookings' : `/company/${PLURAL[kind]}`;
}

export function kindPlural(kind: RequestKind): string {
  return PLURAL[kind];
}
