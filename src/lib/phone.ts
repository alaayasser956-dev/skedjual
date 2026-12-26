export const COUNTRY_CODES: { code: string; flag: string; name: string }[] = [
  { code: "+20", flag: "🇪🇬", name: "Egypt" },
  { code: "+1", flag: "🇺🇸", name: "USA / Canada" },
  { code: "+44", flag: "🇬🇧", name: "United Kingdom" },
  { code: "+61", flag: "🇦🇺", name: "Australia" },
  { code: "+91", flag: "🇮🇳", name: "India" },
  { code: "+971", flag: "🇦🇪", name: "UAE" },
  { code: "+966", flag: "🇸🇦", name: "Saudi Arabia" },
  { code: "+33", flag: "🇫🇷", name: "France" },
  { code: "+49", flag: "🇩🇪", name: "Germany" },
  { code: "+34", flag: "🇪🇸", name: "Spain" },
  { code: "+39", flag: "🇮🇹", name: "Italy" },
  { code: "+31", flag: "🇳🇱", name: "Netherlands" },
  { code: "+351", flag: "🇵🇹", name: "Portugal" },
  { code: "+353", flag: "🇮🇪", name: "Ireland" },
  { code: "+46", flag: "🇸🇪", name: "Sweden" },
  { code: "+47", flag: "🇳🇴", name: "Norway" },
  { code: "+45", flag: "🇩🇰", name: "Denmark" },
  { code: "+358", flag: "🇫🇮", name: "Finland" },
  { code: "+41", flag: "🇨🇭", name: "Switzerland" },
  { code: "+43", flag: "🇦🇹", name: "Austria" },
  { code: "+32", flag: "🇧🇪", name: "Belgium" },
  { code: "+30", flag: "🇬🇷", name: "Greece" },
  { code: "+90", flag: "🇹🇷", name: "Turkey" },
  { code: "+7", flag: "🇷🇺", name: "Russia" },
  { code: "+48", flag: "🇵🇱", name: "Poland" },
  { code: "+420", flag: "🇨🇿", name: "Czechia" },
  { code: "+972", flag: "🇮🇱", name: "Israel" },
  { code: "+962", flag: "🇯🇴", name: "Jordan" },
  { code: "+961", flag: "🇱🇧", name: "Lebanon" },
  { code: "+974", flag: "🇶🇦", name: "Qatar" },
  { code: "+965", flag: "🇰🇼", name: "Kuwait" },
  { code: "+973", flag: "🇧🇭", name: "Bahrain" },
  { code: "+968", flag: "🇴🇲", name: "Oman" },
  { code: "+212", flag: "🇲🇦", name: "Morocco" },
  { code: "+27", flag: "🇿🇦", name: "South Africa" },
  { code: "+234", flag: "🇳🇬", name: "Nigeria" },
  { code: "+254", flag: "🇰🇪", name: "Kenya" },
  { code: "+52", flag: "🇲🇽", name: "Mexico" },
  { code: "+55", flag: "🇧🇷", name: "Brazil" },
  { code: "+54", flag: "🇦🇷", name: "Argentina" },
  { code: "+56", flag: "🇨🇱", name: "Chile" },
  { code: "+57", flag: "🇨🇴", name: "Colombia" },
  { code: "+51", flag: "🇵🇪", name: "Peru" },
  { code: "+81", flag: "🇯🇵", name: "Japan" },
  { code: "+82", flag: "🇰🇷", name: "South Korea" },
  { code: "+86", flag: "🇨🇳", name: "China" },
  { code: "+852", flag: "🇭🇰", name: "Hong Kong" },
  { code: "+886", flag: "🇹🇼", name: "Taiwan" },
  { code: "+65", flag: "🇸🇬", name: "Singapore" },
  { code: "+60", flag: "🇲🇾", name: "Malaysia" },
  { code: "+66", flag: "🇹🇭", name: "Thailand" },
  { code: "+62", flag: "🇮🇩", name: "Indonesia" },
  { code: "+63", flag: "🇵🇭", name: "Philippines" },
  { code: "+84", flag: "🇻🇳", name: "Vietnam" },
  { code: "+92", flag: "🇵🇰", name: "Pakistan" },
  { code: "+880", flag: "🇧🇩", name: "Bangladesh" },
  { code: "+64", flag: "🇳🇿", name: "New Zealand" },
];

/** Italy keeps the leading zero after its country code; everywhere else here it is only dialled inside the country. */
const KEEPS_ZERO = "39";

/** Digits of an international number, without a leading zero wrongly kept after the country code: 20010... becomes 2010... */
function cleanInternational(digits: string): string {
  const code = COUNTRY_CODES.map((c) => c.code.slice(1)).find((c) => digits.startsWith(c));
  return !code || code === KEEPS_ZERO ? digits : code + digits.slice(code.length).replace(/^0+/, "");
}

/** Digits when the number was written with its country code ("+20..." or "0020..."), else null. */
function internationalDigits(phone: string): string | null {
  const raw = phone.trim().replace(/[^\d+]/g, "");
  if (raw.startsWith("+")) return raw.replace(/\D/g, "");
  return raw.startsWith("00") ? raw.slice(2) : null;
}

/** The number with its country code, or null when it can't be a phone number. */
export function fullPhone(code: string, phone: string): string | null {
  const typed = internationalDigits(phone);
  const local = phone.replace(/\D/g, "");
  if (typed === null && (local.length < 5 || local.length > 15)) return null;
  const digits = cleanInternational(typed ?? code.slice(1) + local);
  return digits.length < 7 || digits.length > 18 ? null : `+${digits}`;
}

/**
 * The digits WhatsApp links need. Also repairs numbers saved as +20010... and
 * Egyptian mobiles saved without a country code (010..., 011..., 012..., 015...).
 */
export function whatsAppNumber(phone: string): string {
  const typed = internationalDigits(phone);
  if (typed !== null) return cleanInternational(typed);
  const digits = phone.replace(/\D/g, "");
  return /^01[0125]\d{8}$/.test(digits) ? `20${digits.slice(1)}` : digits;
}
