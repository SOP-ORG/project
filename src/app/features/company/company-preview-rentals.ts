import { toLocalDateString } from '../../core/utils/date.utils';

export function companyPreviewRentals(now = new Date()) {
  const date = (day: number) => toLocalDateString(new Date(now.getFullYear(), now.getMonth(), day));
  return [
    { id: 'preview-audio', title: 'Event PA Speakers', start: date(4), end: date(6), quantity: 2, total: 120, status: 'Confirmed' },
    { id: 'preview-seating', title: 'Gold Tiffany Chairs', start: date(11), end: date(13), quantity: 30, total: 180, status: 'Pending' },
    { id: 'preview-lighting', title: 'Color LED Light Kit', start: date(18), end: date(20), quantity: 4, total: 96, status: 'Confirmed' },
    { id: 'preview-case', title: 'Event Equipment Case', start: date(23), end: date(24), quantity: 3, total: 60, status: 'Confirmed' },
  ] as const;
}
