// English display names for known demo listings. Saved titles are retained.
const sampleTitles = new Map([
  ["speakers", "Event PA Speakers"],
  ["test", "Event Equipment Case"],
  ["نظام صوت مع ميكروفونين", "PA System with Two Microphones"],
  ["كرسي تيفاني ذهبي", "Gold Tiffany Chair"],
  ["طاولة دائرية 10 أشخاص", "Round Banquet Table (Seats 10)"],
  ["سماعة jbl احترافية", "Professional JBL Speaker"],
  ["إضاءة led ملونة (طقم 4)", "Color LED Lights (Set of 4)"],
  ["خيمة 6×12 متر", "Event Tent (6 × 12 m)"],
  ["قوس ورد صناعي", "Artificial Floral Arch"],
]);

export function productDisplayName(name: string): string {
  return sampleTitles.get(name.trim().toLowerCase()) ?? name;
}

export function sampleProductImage(name: string): string | undefined {
  switch (name.trim().toLowerCase()) {
    case 'speakers':
      return 'images/sample-pa-speakers.png';
    case 'test':
      return 'images/sample-equipment-case.png';
    case 'نظام صوت مع ميكروفونين':
      return 'images/sample-event-audio.png';
    default:
      return undefined;
  }
}
