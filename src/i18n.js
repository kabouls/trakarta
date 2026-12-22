/** Minimal, dependency-free locale dictionary for the first bilingual prototype surface. */
export const SUPPORTED_LOCALES = ['id', 'en'];
export const DEFAULT_LOCALE = 'id';
export const MESSAGES = Object.freeze({
  id: Object.freeze({ mapHeading: 'Peta pergerakan kereta', fleetHeading: 'Armada lintas', trainDetailHeading: 'Detail kereta', networkHeading: 'Ringkasan jaringan', communityHeading: 'Kondisi komunitas', journeyHeading: 'Perjalanan aktif', journeySubheading: 'Check-in manual · Tanpa GPS', journeyStart: 'Mulai perjalanan', journeyBoard: 'Konfirmasi naik', journeyArrive: 'Konfirmasi tiba', journeyCancel: 'Batalkan', reportHeading: 'Laporan kondisi perjalanan', integrityHeading: 'Integritas data produk', reportSubmit: 'Kirim laporan lokal' }),
  en: Object.freeze({ mapHeading: 'Train movement map', fleetHeading: 'Line fleet', trainDetailHeading: 'Train details', networkHeading: 'Network overview', communityHeading: 'Community conditions', journeyHeading: 'Active journey', journeySubheading: 'Manual check-ins · No GPS required', journeyStart: 'Start journey', journeyBoard: 'Confirm boarding', journeyArrive: 'Confirm arrival', journeyCancel: 'Cancel', reportHeading: 'Journey condition reports', integrityHeading: 'Product data integrity', reportSubmit: 'Submit local report' }),
});
export function translate(locale, key) {
  const selected = SUPPORTED_LOCALES.includes(locale) ? locale : DEFAULT_LOCALE;
  return MESSAGES[selected][key] ?? MESSAGES[DEFAULT_LOCALE][key] ?? key;
}
