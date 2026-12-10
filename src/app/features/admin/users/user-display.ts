import { Role } from '../../../core/models';

/** الحرفان الأولان من الاسم للأفاتار. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : name.trim().slice(0, 2);
  return letters.toUpperCase();
}

export const ROLE_ICONS: Record<Role, string> = {
  Customer: 'person',
  Company: 'business',
  ServiceProvider: 'design_services',
  DeliveryCompany: 'local_shipping',
  DeliveryWorker: 'two_wheeler',
  Admin: 'admin_panel_settings',
};

export const ROLE_TONES: Record<Role, string> = {
  Customer: 'kit-t-accent',
  Company: 'kit-t-warn',
  ServiceProvider: 'kit-t-info',
  DeliveryCompany: 'kit-t-success',
  DeliveryWorker: 'kit-t-success',
  Admin: 'kit-t-ink',
};
