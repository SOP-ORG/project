import { ServiceItem } from '../models';

/** Authored illustration for the DJ listing; never presented as the provider's portfolio. */
export function serviceIllustration(service: Pick<ServiceItem, 'name' | 'type'>): string {
  const name = service.name.trim().replace(/\s+/g, ' ');
  return service.type === 'service' && name === 'دي جي مع نظام صوت'
    ? 'images/jordan/dj-reception.webp'
    : '';
}

export function serviceImage(
  service: Pick<ServiceItem, 'name' | 'type' | 'images'>,
  index = 0,
): string {
  return serviceIllustration(service) || service.images[index] || '';
}
