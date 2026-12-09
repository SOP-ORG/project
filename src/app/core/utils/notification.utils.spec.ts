import { describe, expect, it } from 'vitest';
import ar from '../../../../public/i18n/ar.json';
import en from '../../../../public/i18n/en.json';
import { AppNotification, NotificationType } from '../models';
import {
  filterNotifications,
  groupNotificationsByDay,
  NOTIFICATION_ICONS,
  notificationIcon,
} from './notification.utils';

/** إشعار بتاريخ محلي (يوم + ساعة) حتى لا يتأثر الاختبار بالمنطقة الزمنية. */
function note(id: string, localDay: string, hour = 10, read = false): AppNotification {
  const [y, m, d] = localDay.split('-').map(Number);
  return {
    id,
    userId: 'u1',
    type: 'RequestApproved',
    title: 'notifications.RequestApproved.title',
    body: 'notifications.RequestApproved.body',
    link: '/me/orders',
    read,
    createdAt: new Date(y, m - 1, d, hour).toISOString(),
  };
}

describe('notification utils', () => {
  it('filters unread only', () => {
    const list = [note('1', '2026-12-09'), note('2', '2026-12-09', 9, true)];
    expect(filterNotifications(list, 'all').map((n) => n.id)).toEqual(['1', '2']);
    expect(filterNotifications(list, 'unread').map((n) => n.id)).toEqual(['1']);
  });

  it('groups by local day and keeps order', () => {
    const list = [
      note('a', '2026-12-09', 23),
      note('b', '2026-12-09', 0),
      note('c', '2026-12-08', 12),
      note('d', '2026-11-30'),
    ];
    const groups = groupNotificationsByDay(list, '2026-12-09');
    expect(groups.map((g) => g.day)).toEqual(['today', 'yesterday', 'earlier']);
    expect(groups[0].items.map((n) => n.id)).toEqual(['a', 'b']);
    expect(groups[1].items.map((n) => n.id)).toEqual(['c']);
    expect(groups[2].items.map((n) => n.id)).toEqual(['d']);
  });

  it('omits empty groups', () => {
    const groups = groupNotificationsByDay([note('x', '2026-01-01')], '2026-12-09');
    expect(groups).toEqual([{ day: 'earlier', items: [expect.objectContaining({ id: 'x' })] }]);
    expect(groupNotificationsByDay([], '2026-12-09')).toEqual([]);
  });

  it('has an icon and translations for every notification type', () => {
    const types = Object.keys(NOTIFICATION_ICONS) as NotificationType[];
    for (const type of types) {
      expect(notificationIcon(type)).toBeTruthy();
      for (const dict of [ar, en] as Record<string, any>[]) {
        expect(dict['notifications'][type]?.title, `${type}.title`).toBeTruthy();
        expect(dict['notifications'][type]?.body, `${type}.body`).toBeTruthy();
      }
    }
  });
});
