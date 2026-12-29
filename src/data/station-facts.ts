import type { Locale, StationInfo } from './types.js';

interface LocalizedFact {
  id: string;
  en: string;
}

/**
 * Curated 5–7 real historical & geographical 1-line facts for Jabodetabek KRL stations (ID + EN).
 * Cycles once every 2 times the user selects that station.
 */
const CURATED_STATION_FACTS: Record<string, LocalizedFact[]> = {
  MRI: [
    {
      id: 'Diresmikan 1 Mei 1918 oleh Staatsspoorwegen, menggantikan Stasiun Bukit Duri.',
      en: 'Opened May 1, 1918 by Staatsspoorwegen to replace Bukit Duri Station.',
    },
    {
      id: 'Dirancang arsitek Belanda Ir. J. van Gendt dengan gaya Indische Empire.',
      en: 'Designed by Dutch architect J. van Gendt in Indische Empire style.',
    },
    {
      id: 'Pernah menjadi lokasi persinggahan kereta kepresidenan saat ibu kota pindah 1946.',
      en: 'Hosted the presidential train during the 1946 capital relocation to Yogyakarta.',
    },
    {
      id: 'Berdekatan langsung dengan Balai Yasa Manggarai, bengkel besar kereta api sejak 1920.',
      en: 'Located right beside Balai Yasa Manggarai, major rail workshop since 1920.',
    },
    {
      id: 'Kini bertingkat tiga sebagai hub transit sentral terbesar di jaringan KRL Jabodetabek.',
      en: 'Now a 3-level central interchange hub serving Jabodetabek KRL commuters.',
    },
    {
      id: 'Nama Manggarai berasal dari permukiman warga asal Manggarai, Flores di abad ke-17.',
      en: 'Named after 17th-century settlers from Manggarai, Flores who lived nearby.',
    },
  ],
  JAKK: [
    {
      id: 'Diresmikan 8 Oktober 1929 oleh Gubernur Jenderal A.C.D. de Graeff sebagai Stasiun Beos.',
      en: 'Opened Oct 8, 1929 as Beos Station by Governor-General A.C.D. de Graeff.',
    },
    {
      id: 'Dirancang Frans Johan Louwrens Ghijsels dengan gaya Art Deco tropis ikonik.',
      en: 'Designed by Frans Johan Louwrens Ghijsels in iconic tropical Art Deco style.',
    },
    {
      id: 'Julukan "Beos" berasal dari singkatan Bataviasche Oosterspoorweg Maatschappij (BOS).',
      en: 'Its nickname "Beos" comes from Bataviasche Oosterspoorweg Maatschappij (BOS).',
    },
    {
      id: 'Ditetapkan sebagai cagar budaya DKI Jakarta dengan aula utama melengkung megah.',
      en: 'Designated a Jakarta heritage landmark with a grand vaulted main concourse.',
    },
    {
      id: 'Salah satu stasiun terminus terbesar di Indonesia, tepat di tepi kawasan Kota Tua.',
      en: 'One of Indonesia’s largest terminus stations, bordering Jakarta Old Town.',
    },
  ],
  THB: [
    {
      id: 'Dibuka 1 Oktober 1899 sebagai bagian jalur kereta api barat menuju Rangkasbitung.',
      en: 'Opened Oct 1, 1899 as part of the western railway line toward Rangkasbitung.',
    },
    {
      id: 'Berjarak langkah kaki dari Pasar Tanah Abang, pusat tekstil terbesar di Asia Tenggara.',
      en: 'Steps away from Tanah Abang Market, Southeast Asia’s largest textile hub.',
    },
    {
      id: 'Menjadi titik temu utama komuter lintas barat Banten dengan jalur lingkar Jakarta.',
      en: 'Key gateway connecting western Banten commuters to the Jakarta loop line.',
    },
    {
      id: 'Dahulu memiliki depo lokomotif uap penting yang melayani koridor barat Batavia.',
      en: 'Once housed a vital steam locomotive depot serving Batavia’s western corridor.',
    },
    {
      id: 'Terhubung skybridge modern langsung menuju kawasan niaga dan halte TransJakarta.',
      en: 'Linked via modern skybridge directly to commercial areas and TransJakarta.',
    },
  ],
  DU: [
    {
      id: 'Beroperasi sejak 1899 sebagai stasiun percabangan menuju Tangerang dan Merak.',
      en: 'Operating since 1899 as a historic rail junction toward Tangerang and Merak.',
    },
    {
      id: 'Menjadi simpul transit strategis antara KRL Lingkar Cikarang, Tangerang, dan KA Bandara.',
      en: 'Strategic interchange linking Cikarang Loop, Tangerang Line, and Airport Rail.',
    },
    {
      id: 'Terletak di Tambora, salah satu kecamatan terpadat di Provinsi DKI Jakarta.',
      en: 'Located in Tambora, one of the most densely populated districts in Jakarta.',
    },
    {
      id: 'Kereta Bandara Soekarno-Hatta berbalik arah operasional melalui emplasemen stasiun ini.',
      en: 'Soekarno-Hatta Airport trains reverse direction through this station yard.',
    },
    {
      id: 'Namanya merujuk pada kawasan Kampung Duri yang sudah dikenal sejak era kolonial.',
      en: 'Named after the historic Kampung Duri neighborhood dating back to colonial times.',
    },
  ],
  JNG: [
    {
      id: 'Dibangun era 1909 dengan nama awal Stasiun Meester Cornelis di timur Batavia.',
      en: 'Built around 1909, originally named Meester Cornelis Station in east Batavia.',
    },
    {
      id: 'Bangunan utamanya dirancang arsitek S. Snuyf dan berstatus cagar budaya.',
      en: 'Its heritage main hall was designed by Dutch architect S. Snuyf.',
    },
    {
      id: 'Menjadi titik percabangan penting jalur lingkar via Manggarai dan via Pasar Senen.',
      en: 'Major eastern junction splitting the loop line via Manggarai and Pasar Senen.',
    },
    {
      id: 'Nama Meester Cornelis berasal dari tokoh pendidik Cornelis Senen pada abad ke-17.',
      en: 'Meester Cornelis was named after 17th-century educator Cornelis Senen.',
    },
    {
      id: 'Terintegrasi dengan layanan TransJakarta dan kereta api antarkota lintas Jawa.',
      en: 'Integrated with TransJakarta bus corridors and Java intercity rail services.',
    },
  ],
  KPB: [
    {
      id: 'Memiliki persilangan rel dua tingkat unik antara jalur atas Tanjung Priok dan bawah.',
      en: 'Features a rare 2-level crossing with Tanjung Priok rails above the loop line.',
    },
    {
      id: 'Berlokasi di perbatasan Jakarta Utara dan Jakarta Barat dekat kawasan wisata Ancol.',
      en: 'Sits on the North–West Jakarta border right near the Ancol waterfront area.',
    },
    {
      id: 'Namanya merujuk pada permukiman asal Kepulauan Banda di pesisir utara Batavia.',
      en: 'Named after early settlers from the Banda Islands on Batavia’s north coast.',
    },
    {
      id: 'Menjadi titik putar utama layanan KRL Lingkar Cikarang di sisi utara Jakarta.',
      en: 'Serves as the primary northern turnaround hub for Cikarang Loop trains.',
    },
    {
      id: 'Berjarak singkat dari pusat belanja WTC Mangga Dua dan pelabuhan Sunda Kelapa.',
      en: 'Minutes away from WTC Mangga Dua and the historic Sunda Kelapa harbor.',
    },
  ],
  BOO: [
    {
      id: 'Diresmikan 31 Januari 1873 oleh NIS sebagai salah satu stasiun tertua di Indonesia.',
      en: 'Opened Jan 31, 1873 by NIS, making it one of Indonesia’s oldest stations.',
    },
    {
      id: 'Bangunan bergaya Indische Empire ini ditetapkan sebagai cagar budaya Kota Bogor.',
      en: 'Its Indische Empire building is preserved as a Bogor City heritage landmark.',
    },
    {
      id: 'Berada tepat di dekat Kebun Raya Bogor dan Istana Kepresidenan Bogor.',
      en: 'Situated just a short walk from Bogor Botanical Gardens and Presidential Palace.',
    },
    {
      id: 'Menjadi terminus selatan tersibuk dengan ratusan perjalanan komuter setiap hari.',
      en: 'Busiest southern terminus handling hundreds of daily commuter trips.',
    },
    {
      id: 'Menjadi titik awal jalur historis pegunungan Bogor–Sukabumi–Cianjur.',
      en: 'Starting point of the scenic historic Bogor–Sukabumi mountain railway.',
    },
  ],
  JUA: [
    {
      id: 'Dibuka 1992 sebagai bagian proyek jalur rel layang pertama di jantung Jakarta.',
      en: 'Opened in 1992 as part of Jakarta’s first central elevated railway project.',
    },
    {
      id: 'Berada tepat di seberang Masjid Istiqlal dan Gereja Katedral Jakarta.',
      en: 'Located directly across from Istiqlal Mosque and Jakarta Cathedral.',
    },
    {
      id: 'Dinamai untuk menghormati Ir. H. Djuanda Kartawidjaja, Perdana Menteri terakhir RI.',
      en: 'Named in honor of Ir. H. Djuanda Kartawidjaja, Indonesia’s last Prime Minister.',
    },
    {
      id: 'Terhubung langsung dengan koridor utama TransJakarta menuju kawasan Monas.',
      en: 'Directly connected to main TransJakarta corridors heading toward Monas.',
    },
    {
      id: 'Berjarak singkat dari kawasan kuliner legendaris Jalan Pecenongan dan Pasar Baru.',
      en: 'A short walk from legendary Pecenongan street food and Pasar Baru.',
    },
  ],
  SUD: [
    {
      id: 'Menjadi bagian kawasan TOD Dukuh Atas yang menghubungkan KRL, MRT, LRT, dan TransJakarta.',
      en: 'Part of Dukuh Atas TOD linking KRL, MRT Jakarta, LRT, and TransJakarta.',
    },
    {
      id: 'Dahulu dikenal dengan nama Stasiun Dukuh sebelum berganti menjadi Stasiun Sudirman.',
      en: 'Formerly known as Dukuh Station before being renamed Sudirman Station.',
    },
    {
      id: 'Terletak tepat di bawah jembatan utama Jalan Jenderal Sudirman, pusat bisnis Jakarta.',
      en: 'Positioned right beneath Jalan Jenderal Sudirman in central Jakarta’s CBD.',
    },
    {
      id: 'Berjarak berjalan kaki melalui Terowongan Kendal menuju Stasiun MRT Dukuh Atas.',
      en: 'Connected via Kendal pedestrian tunnel to Dukuh Atas MRT Station.',
    },
    {
      id: 'Salah satu stasiun komuter dengan volume keluar-masuk pekerja kantoran tertinggi.',
      en: 'Among the highest-volume commuter stations for central Jakarta office workers.',
    },
  ],
  TJP: [
    {
      id: 'Diresmikan 6 April 1925 dengan gaya Neo-Klasik megah karya arsitek C.W. Koch.',
      en: 'Opened April 6, 1925 in grand Neo-Classical style by architect C.W. Koch.',
    },
    {
      id: 'Dibangun menggunakan 1.700 tiang pancang untuk menopang tanah pesisir dekat pelabuhan.',
      en: 'Built atop 1,700 foundation piles to stabilize coastal soil near the port.',
    },
    {
      id: 'Memiliki kanopi baja lengkung monumental yang masih terawat sebagai cagar budaya.',
      en: 'Features a monumental arched steel train shed preserved as a heritage site.',
    },
    {
      id: 'Dahulu menjadi gerbang utama penumpang kapal laut internasional menuju Batavia.',
      en: 'Once served as the grand gateway for international ocean liner passengers.',
    },
    {
      id: 'Menjadi terminus paling utara pada jaringan KRL Commuter Line Jabodetabek.',
      en: 'Northernmost terminus of the Jabodetabek KRL Commuter Line network.',
    },
  ],
};

/** General Jabodetabek KRL facts for stations without a bespoke set (7 concise 1-line facts). */
const GENERAL_KRL_FACTS: LocalizedFact[] = [
  {
    id: 'Listrik aliran atas KRL Jabodetabek beroperasi pertama kali pada 6 April 1925.',
    en: 'Jabodetabek’s overhead-catenary electric rail first ran on April 6, 1925.',
  },
  {
    id: 'Jaringan KRL menggunakan lebar sepur 1.067 mm (Cape gauge) dengan tegangan 1.500 V DC.',
    en: 'KRL tracks use 1,067 mm Cape gauge powered by 1,500 V DC overhead lines.',
  },
  {
    id: 'KRL Commuter Line Jabodetabek melayani lebih dari 80 stasiun lintas Jakarta hingga Banten.',
    en: 'Jabodetabek KRL Commuter Line connects over 80 stations from Jakarta to Banten.',
  },
  {
    id: 'Jalur layang Jakarta Kota–Manggarai sepanjang 9 km rampung dibangun pada 1992.',
    en: 'The 9 km Jakarta Kota–Manggarai elevated viaduct was completed in 1992.',
  },
  {
    id: 'Kereta khusus wanita selalu tersedia di kereta paling depan dan paling belakang rangkaian.',
    en: 'Women-only carriages are always located at the very front and rear of each train.',
  },
  {
    id: 'Satu rangkaian KRL modern dapat membawa hingga 10–12 kereta pada jam sibuk komuter.',
    en: 'Modern KRL consists run up to 10–12 cars long during peak commuter hours.',
  },
  {
    id: 'Sistem kartu elektronik KRL telah terintegrasi penuh dengan TransJakarta, MRT, dan LRT.',
    en: 'KRL smart-card fare gates integrate across TransJakarta, MRT, and LRT.',
  },
];

/**
 * Return 1 concise, 1-line general/fun fact for `station` that cycles every 2 times
 * the user selects that station (opens 1-2 -> fact 0, opens 3-4 -> fact 1, etc.).
 */
export function pickStationFact(station: StationInfo, locale: Locale, openCount: number): string {
  const pool = CURATED_STATION_FACTS[station.id] ?? GENERAL_KRL_FACTS;
  // Offset general pool slightly per station ID so different regular stations don't all start on the exact same fact
  let idOffset = 0;
  if (!CURATED_STATION_FACTS[station.id]) {
    for (let i = 0; i < station.id.length; i++) {
      idOffset = (idOffset * 31 + station.id.charCodeAt(i)) % pool.length;
    }
  }
  const cycleStep = Math.floor(Math.max(0, openCount - 1) / 2);
  const idx = (idOffset + cycleStep) % pool.length;
  const fact = pool[idx];
  return locale === 'id' ? fact.id : fact.en;
}
