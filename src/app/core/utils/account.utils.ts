import { Address, WishlistItem } from '../models';

/** هل العنصر في المفضلة؟ */
export function inWishlist(list: WishlistItem[] | undefined, item: WishlistItem): boolean {
  return (list ?? []).some((w) => w.itemType === item.itemType && w.itemId === item.itemId);
}

/** يضيف العنصر إن لم يكن موجوداً، ويحذفه إن كان. لا يعدّل القائمة الأصلية. */
export function toggleWishlistItem(
  list: WishlistItem[] | undefined,
  item: WishlistItem,
): WishlistItem[] {
  const current = list ?? [];
  return inWishlist(current, item)
    ? current.filter((w) => !(w.itemType === item.itemType && w.itemId === item.itemId))
    : [...current, { itemType: item.itemType, itemId: item.itemId }];
}

/** يضيف عنواناً جديداً أو يستبدل الموجود بالمعرّف نفسه. */
export function upsertAddress(list: Address[] | undefined, address: Address): Address[] {
  const current = list ?? [];
  return current.some((a) => a.id === address.id)
    ? current.map((a) => (a.id === address.id ? address : a))
    : [...current, address];
}

export function removeAddress(list: Address[] | undefined, id: string): Address[] {
  return (list ?? []).filter((a) => a.id !== id);
}

/** رقم هاتف أردني أو دولي بسيط: أرقام مع + اختيارية، 7 إلى 15 رقماً. */
export const PHONE_PATTERN = /^\+?[0-9\s-]{7,20}$/;
