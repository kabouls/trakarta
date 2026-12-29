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
  MRT_LBB: [
    {
      id: 'Terminus selatan MRT Jakarta yang berdampingan langsung dengan Depo Lebak Bulus.',
      en: 'Southern terminus of MRT Jakarta, located right beside Lebak Bulus Depot.',
    },
    {
      id: 'Beroperasi resmi sejak 24 Maret 2019 sebagai stasiun layang paling selatan Lin Utara–Selatan.',
      en: 'Officially opened March 24, 2019 as the southernmost elevated station on the North–South Line.',
    },
  ],
  MRT_BLM: [
    {
      id: 'Stasiun layang MRT Jakarta dengan 3 jalur aktif untuk putar balik dan layanan padat.',
      en: 'Elevated MRT Jakarta station featuring 3 active tracks for turnbacks and peak service.',
    },
    {
      id: 'Terhubung langsung dengan Blok M Plaza dan kawasan transit legendaris Jakarta Selatan.',
      en: 'Directly connected to Blok M Plaza and South Jakarta’s historic transit hub.',
    },
  ],
  MRT_DKA: [
    {
      id: 'Simpul transit utama yang menghubungkan MRT Jakarta, KRL Sudirman, KA Bandara, dan LRT Jabodebek.',
      en: 'Major multimodal hub connecting MRT Jakarta, Sudirman KRL, Airport Rail, and LRT Jabodebek.',
    },
    {
      id: 'Salah satu stasiun bawah tanah terdalam di koridor Sudirman–Thamrin.',
      en: 'One of the deepest underground stations along the Sudirman–Thamrin corridor.',
    },
  ],
  MRT_BHI: [
    {
      id: 'Stasiun bawah tanah terminus utara Fase 1 tepat di bawah ikon Bundaran Hotel Indonesia.',
      en: 'Phase 1 northern underground terminus directly beneath the iconic Bundaran HI monument.',
    },
    {
      id: 'Terintegrasi langsung melalui terowongan bawah tanah dengan Halte TransJakarta Bundaran HI.',
      en: 'Directly linked via underground concourse to the Bundaran HI TransJakarta shelter.',
    },
  ],
  LRT_CWG: [
    {
      id: 'Simpul transit utama LRT Jabodebek tempat berpindah antara Lintas Cibubur dan Lintas Bekasi.',
      en: 'Central LRT Jabodebek transfer hub connecting the Cibubur and Bekasi lines.',
    },
  ],
  LRT_HLM: [
    {
      id: 'Terintegrasi langsung dengan Stasiun Kereta Cepat Whoosh Jakarta–Bandung.',
      en: 'Directly integrated with Halim Station for the Whoosh Jakarta–Bandung high-speed rail.',
    },
  ],
  LRJ_VLD: [
    {
      id: 'Berada tepat di samping Jakarta International Velodrome dan menjadi simpul Fase 1A–1B.',
      en: 'Located right beside Jakarta International Velodrome, linking Phase 1A and Phase 1B.',
    },
  ],
  BST: [
    {
      id: 'Terhubung langsung dengan Skytrain (Kalayang) gratis menuju Terminal 1, 2, dan 3 Bandara Soekarno-Hatta.',
      en: 'Directly connected to the free Skytrain (Kalayang) serving Soekarno-Hatta Terminals 1, 2, and 3.',
    },
    {
      id: 'Commuter Line Basoetta menggunakan rangkaian 6 kereta ekspres EA203 buatan PT INKA & Bombardier.',
      en: 'Commuter Line Basoetta operates 6-car EA203 airport-express trainsets built by PT INKA & Bombardier.',
    },
  ],
};

/** General LRT Jabodebek facts. */
const GENERAL_LRT_JB_FACTS: LocalizedFact[] = [
  {
    id: 'LRT Jabodebek beroperasi otomatis tanpa masinis (GoA3) dan diresmikan pada 28 Agustus 2023.',
    en: 'LRT Jabodebek runs fully driverless (GoA3) and officially opened on August 28, 2023.',
  },
  {
    id: 'Rangkaian LRT Jabodebek dibuat PT INKA dengan 6 kereta ringan bertenaga rel ketiga 750 V DC.',
    en: 'LRT Jabodebek 6-car trainsets are built by PT INKA and powered by 750 V DC third rail.',
  },
  {
    id: 'Koridor Dukuh Atas–Cawang dilayani bersama oleh Lintas Cibubur dan Bekasi dengan headway rapat.',
    en: 'The shared Dukuh Atas–Cawang trunk is served by both Cibubur and Bekasi lines.',
  },
];

/** General LRT Jakarta facts. */
const GENERAL_LRT_JKT_FACTS: LocalizedFact[] = [
  {
    id: 'LRT Jakarta memakai rangkaian 2 kereta Hyundai Rotem yang ringan, senyap, dan berkecepatan 80 km/jam.',
    en: 'LRT Jakarta operates sleek 2-car Hyundai Rotem LRVs cruising up to 80 km/h.',
  },
  {
    id: 'Fase 1B memperpanjang jalur layang LRT Jakarta dari Velodrome langsung menuju hub Manggarai.',
    en: 'Phase 1B extends LRT Jakarta’s elevated viaduct from Velodrome directly to Manggarai hub.',
  },
];

/** General MRT Jakarta facts for stations without a bespoke set. */
const GENERAL_MRT_FACTS: LocalizedFact[] = [
  {
    id: 'MRT Jakarta (Ratangga) resmi beroperasi komersial pada 24 Maret 2019 sebagai MRT pertama di Indonesia.',
    en: 'MRT Jakarta (Ratangga) began commercial service on March 24, 2019 as Indonesia’s first metro.',
  },
  {
    id: 'Nama "Ratangga" berasal dari bahasa Jawa Kuno yang berarti kereta perang yang tangguh dan cepat.',
    en: 'The name "Ratangga" comes from Old Javanese, meaning a swift and resilient chariot.',
  },
  {
    id: 'Satu rangkaian MRT Jakarta terdiri dari 6 kereta berbadan baja nirkarat buatan Nippon Sharyo.',
    en: 'Each MRT Jakarta trainset consists of 6 stainless-steel cars built by Nippon Sharyo.',
  },
  {
    id: 'Lin Utara–Selatan sepanjang 15,7 km mencakup 7 stasiun layang dan 6 stasiun bawah tanah.',
    en: 'The 15.7 km North–South Line spans 7 elevated stations and 6 underground stations.',
  },
  {
    id: 'Waktu tempuh penuh dari Lebak Bulus hingga Bundaran HI hanya sekitar 29–30 menit.',
    en: 'End-to-end travel from Lebak Bulus to Bundaran HI takes roughly 29–30 minutes.',
  },
];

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
  const isMrt = station.routes.includes('MRT_NS');
  const isLrtJb = station.routes.includes('LRT_CB') || station.routes.includes('LRT_BK');
  const isLrtJkt = station.routes.includes('LRT_JKT');
  const fallbackPool = isMrt
    ? GENERAL_MRT_FACTS
    : isLrtJkt
      ? GENERAL_LRT_JKT_FACTS
      : isLrtJb
        ? GENERAL_LRT_JB_FACTS
        : GENERAL_KRL_FACTS;
  const pool = CURATED_STATION_FACTS[station.id] ?? fallbackPool;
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
