import { AppNotification, NotificationType } from '../models';
import { addDays, toLocalDateString, todayLocal } from './date.utils';

/** أيقونة لكل نوع إشعار، يستخدمها الجرس وصفحة الإشعارات. */
export const NOTIFICATION_ICONS: Record<NotificationType, string> = {
  RequestReceived: 'inbox',
  RequestApproved: 'check_circle',
  RequestRejected: 'cancel',
  RequestCancelled: 'cancel',
  PaymentDue: 'payments',
  PaymentReceived: 'paid',
  Expired: 'timer_off',
  Delivered: 'local_shipping',
  DeliveryDue: 'local_shipping',
  ReturnDue: 'event_busy',
  ReturnRequested: 'assignment_return',
  Returned: 'assignment_returned',
  Completed: 'task_alt',
  RefundIssued: 'currency_exchange',
  NewMessage: 'chat',
  NewQuote: 'request_quote',
  QuoteAccepted: 'thumb_up',
  QuoteRejected: 'thumb_down',
  ChangeProposed: 'edit_calendar',
  ChangeApplied: 'event_available',
  AccountApproved: 'verified_user',
  AccountSuspended: 'block',
  AccountRejected: 'cancel',
  NewBusinessPending: 'store',
  EventReminder: 'event',
  ScheduleChanged: 'schedule',
  TeamMessage: 'forum',
  DeliveryRequested: 'local_shipping',
  DeliveryAccepted: 'check_circle',
  DeliveryRejected: 'block',
  DeliveryAssigned: 'badge',
  DeliveryPickedUp: 'inventory',
  DeliveryCancelled: 'cancel',
  DeliveryAvailable: 'local_shipping',
  MissingDemand: 'production_quantity_limits',
  RfqSent: 'outgoing_mail',
  SharedCartUpdated: 'group',
  MarketSignal: 'insights',
};

export function notificationIcon(type: NotificationType): string {
  return NOTIFICATION_ICONS[type] ?? 'notifications';
}

export type NotificationFilter = 'all' | 'unread';

export function filterNotifications(
  list: AppNotification[],
  filter: NotificationFilter,
): AppNotification[] {
  return filter === 'unread' ? list.filter((n) => !n.read) : list;
}

export type NotificationDay = 'today' | 'yesterday' | 'earlier';

export interface NotificationGroup {
  day: NotificationDay;
  items: AppNotification[];
}

/**
 * تجميع الإشعارات حسب يومها المحلي (اليوم، أمس، أقدم) مع الحفاظ على ترتيبها.
 * createdAt بصيغة ISO كاملة، فيُحوَّل إلى اليوم المحلي لا يوم UTC.
 */
export function groupNotificationsByDay(
  list: AppNotification[],
  today: string = todayLocal(),
): NotificationGroup[] {
  const yesterday = addDays(today, -1);
  const groups: Record<NotificationDay, AppNotification[]> = {
    today: [],
    yesterday: [],
    earlier: [],
  };
  for (const n of list) {
    const day = toLocalDateString(new Date(n.createdAt));
    groups[day === today ? 'today' : day === yesterday ? 'yesterday' : 'earlier'].push(n);
  }
  return (['today', 'yesterday', 'earlier'] as const)
    .filter((day) => groups[day].length)
    .map((day) => ({ day, items: groups[day] }));
}
