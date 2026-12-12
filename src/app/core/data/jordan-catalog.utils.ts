import { JORDAN_ENTRIES, JordanEntry } from './jordan-catalog';

export function filterJordanEntries(
  kind: string,
  query = '',
  offer = '',
  company = '',
): readonly JordanEntry[] {
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u064B-\u065F]/g, '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ى/g, 'ي');
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  return JORDAN_ENTRIES.filter(
    (e) =>
      (!kind || kind === 'all' || e.kind === kind) &&
      (!offer || offer === 'all' || e.offer === offer) &&
      (!company || e.companyId === company) &&
      words.every((word) =>
        normalize(
          [
            e.name.ar,
            e.name.en,
            e.description.ar,
            e.description.en,
            ...e.tags,
            e.city.ar,
            e.city.en,
            JORDAN_ENTRIES.find((c) => c.id === e.companyId)?.name.ar ?? '',
            JORDAN_ENTRIES.find((c) => c.id === e.companyId)?.name.en ?? '',
          ].join(' '),
        ).includes(word),
      ),
  );
}
