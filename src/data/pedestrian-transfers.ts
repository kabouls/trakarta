import type { Locale } from './types.js';

export type WalkStepIcon = 'exit' | 'escalator' | 'straight' | 'turn' | 'arrive';

export interface PedestrianStep {
  icon: WalkStepIcon;
  id: string;
  en: string;
}

export interface PedestrianTransferPath {
  id: string;
  nameId: string;
  nameEn: string;
  shortLabel: string;
  fromStationId: string;
  fromLabelId: string;
  fromLabelEn: string;
  toStationId: string;
  toLabelId: string;
  toLabelEn: string;
  distanceM: number;
  walkMin: number;
  covered: boolean;
  accessible: boolean;
  /** [lon, lat] waypoints along the real pedestrian bridge/tunnel/walkway */
  coords: [number, number][];
  stepsForward: PedestrianStep[];
  stepsReverse: PedestrianStep[];
}

/**
 * Curated candidate/reference pedestrian transfer links connecting KRL, MRT Jakarta,
 * and LRT Jabodebek / LRT Jakarta at major Jabodetabek multimodal hubs.
 */
export const PEDESTRIAN_TRANSFERS: readonly PedestrianTransferPath[] = [
  {
    id: 'walk-kendal',
    nameId: 'Terowongan Kendal',
    nameEn: 'Kendal Pedestrian Tunnel',
    shortLabel: 'Terowongan Kendal',
    fromStationId: 'MRT_DKA',
    fromLabelId: 'MRT Dukuh Atas BNI',
    fromLabelEn: 'MRT Dukuh Atas BNI',
    toStationId: 'SUD',
    toLabelId: 'KRL Sudirman',
    toLabelEn: 'KRL Sudirman',
    distanceM: 285,
    walkMin: 4,
    covered: true,
    accessible: true,
    coords: [
      [106.822788, -6.200796],
      [106.822812, -6.200853],
      [106.822783, -6.20102],
      [106.822761, -6.201187],
      [106.822735, -6.201314],
      [106.822706, -6.201414],
      [106.822685, -6.201554],
      [106.822674, -6.201611],
      [106.822635, -6.201812],
      [106.822604, -6.201965],
      [106.82259, -6.202036],
      [106.822637, -6.202097],
      [106.822712, -6.202114],
      [106.823066, -6.202198],
      [106.823137, -6.202184],
      [106.8232, -6.202137],
      [106.823232, -6.202186],
      [106.823581, -6.202283],
      [106.823815, -6.202343],
      [106.824335, -6.202636]
    ],
    stepsForward: [
      {
        icon: 'escalator',
        id: 'Naik eskalator/lift dari peron bawah tanah MRT ke lantai concourse, lalu keluar lewat Pintu A/B (arah Jl. Kendal).',
        en: 'Take the escalator/elevator up from the MRT platform to the concourse and exit via Gate A/B (Jl. Kendal).',
      },
      {
        icon: 'straight',
        id: 'Jalan lurus ke arah tenggara memasuki Terowongan Kendal (jalur pejalan kaki bermural).',
        en: 'Walk straight southeast into Terowongan Kendal (pedestrianized mural underpass).',
      },
      {
        icon: 'arrive',
        id: 'Di ujung terowongan, belok kanan/ikuti papan arah menuju gerbang tap-in Stasiun KRL Sudirman.',
        en: 'At the end of the tunnel, follow the signs toward the KRL Sudirman tap-in gates.',
      },
    ],
    stepsReverse: [
      {
        icon: 'exit',
        id: 'Keluar dari gerbang tap-out Stasiun KRL Sudirman arah barat menuju Terowongan Kendal.',
        en: 'Exit KRL Sudirman tap-out gates heading west toward Terowongan Kendal.',
      },
      {
        icon: 'straight',
        id: 'Susuri Terowongan Kendal lurus ke arah barat laut hingga keluar ke kawasan Jl. Sudirman.',
        en: 'Walk straight northwest through Terowongan Kendal until you emerge near Jl. Sudirman.',
      },
      {
        icon: 'escalator',
        id: 'Masuk akses Pintu A/B Stasiun MRT Dukuh Atas BNI, lalu turun eskalator/lift ke lantai concourse & peron.',
        en: 'Enter MRT Dukuh Atas BNI via Gate A/B, then take the escalator/elevator down to the concourse & platform.',
      },
    ],
  },
  {
    id: 'walk-jpm-dukuh-atas',
    nameId: 'JPM Dukuh Atas',
    nameEn: 'Dukuh Atas Multipurpose Skybridge (JPM)',
    shortLabel: 'JPM Dukuh Atas',
    fromStationId: 'SUD',
    fromLabelId: 'KRL Sudirman',
    fromLabelEn: 'KRL Sudirman',
    toStationId: 'LRT_DKA',
    toLabelId: 'LRT Dukuh Atas',
    toLabelEn: 'LRT Dukuh Atas',
    distanceM: 455,
    walkMin: 6,
    covered: true,
    accessible: true,
    coords: [
      [106.824335, -6.202636],
      [106.825048, -6.202734],
      [106.825473, -6.202837],
      [106.825682, -6.202879],
      [106.825649, -6.203007],
      [106.82558, -6.203019],
      [106.825465, -6.2035],
      [106.825189, -6.203857],
      [106.825041, -6.204511],
      [106.825059, -6.204595],
      [106.825016, -6.204787],
      [106.825001, -6.204853],
      [106.825106, -6.204872],
      [106.82537, -6.204922],
      [106.825525, -6.204851]
    ],
    stepsForward: [
      {
        icon: 'exit',
        id: 'Tap-out dari Stasiun KRL Sudirman, ikuti papan penunjuk JPM Dukuh Atas / LRT Jabodebek di sisi selatan.',
        en: 'Tap out at KRL Sudirman and follow the JPM Dukuh Atas / LRT Jabodebek signs on the south side.',
      },
      {
        icon: 'escalator',
        id: 'Naik eskalator atau lift ke lantai 2 JPM Dukuh Atas, lalu jalan lurus menyeberangi Kanal Banjir Barat.',
        en: 'Take the escalator or elevator to Level 2 of JPM Dukuh Atas and walk straight across the canal.',
      },
      {
        icon: 'arrive',
        id: 'Di ujung selatan jembatan, langsung masuk area tap-in Stasiun LRT Dukuh Atas (tujuan Cibubur & Bekasi).',
        en: 'At the south end of the skybridge, enter the LRT Dukuh Atas tap-in concourse (Cibubur & Bekasi lines).',
      },
    ],
    stepsReverse: [
      {
        icon: 'exit',
        id: 'Tap-out dari Stasiun LRT Dukuh Atas, lalu jalan lurus memasuki koridor beratap JPM Dukuh Atas arah utara.',
        en: 'Tap out at LRT Dukuh Atas and walk straight north into the covered JPM Dukuh Atas skybridge.',
      },
      {
        icon: 'straight',
        id: 'Seberangi Kanal Banjir Barat sepanjang ~260 m melewati area ritel JPM.',
        en: 'Cross the West Flood Canal (~260 m) straight through the JPM concourse.',
      },
      {
        icon: 'escalator',
        id: 'Turun eskalator/lift di ujung utara jembatan menuju akses masuk Stasiun KRL Sudirman (atau lanjut ke Terowongan Kendal arah MRT).',
        en: 'Take the escalator/elevator down at the north end to KRL Sudirman (or continue via Terowongan Kendal to MRT).',
      },
    ],
  },
  {
    id: 'walk-bnicity-mrt',
    nameId: 'Jalur Pejalan Kaki BNI City – MRT',
    nameEn: 'BNI City – MRT Dukuh Atas Walkway',
    shortLabel: 'BNI City – MRT',
    fromStationId: 'SUDB',
    fromLabelId: 'KRL / KA Bandara BNI City',
    fromLabelEn: 'KRL / Airport Rail BNI City',
    toStationId: 'MRT_DKA',
    toLabelId: 'MRT Dukuh Atas BNI',
    toLabelEn: 'MRT Dukuh Atas BNI',
    distanceM: 440,
    walkMin: 6,
    covered: false,
    accessible: true,
    coords: [
      [106.819715, -6.201606],
      [106.819883, -6.201468],
      [106.821897, -6.201936],
      [106.821961, -6.202004],
      [106.822107, -6.202032],
      [106.822175, -6.202033],
      [106.822234, -6.20202],
      [106.822312, -6.201981],
      [106.822391, -6.201997],
      [106.822461, -6.201685],
      [106.822496, -6.201532],
      [106.822535, -6.201373],
      [106.82262, -6.200981],
      [106.822683, -6.200709],
      [106.822739, -6.20072],
      [106.822788, -6.200796]
    ],
    stepsForward: [
      {
        icon: 'exit',
        id: 'Keluar dari Stasiun BNI City (Sudirman Baru) menuju trotoar lebar di sisi timur arah Jl. Jenderal Sudirman.',
        en: 'Exit BNI City (Sudirman Baru) Station onto the wide sidewalk heading east toward Jl. Jenderal Sudirman.',
      },
      {
        icon: 'straight',
        id: 'Jalan lurus ke timur ~300 m mengikuti papan penunjuk arah Stasiun MRT Dukuh Atas BNI.',
        en: 'Walk straight east ~300 m following the MRT Dukuh Atas BNI directional signage.',
      },
      {
        icon: 'escalator',
        id: 'Belok kiri sedikit menuju pintu masuk MRT Dukuh Atas BNI, turun eskalator/lift ke ruang tiket bawah tanah.',
        en: 'Bear slightly left into the MRT Dukuh Atas BNI entrance and take the escalator/elevator down to the concourse.',
      },
    ],
    stepsReverse: [
      {
        icon: 'escalator',
        id: 'Naik eskalator/lift dari peron MRT Dukuh Atas BNI dan keluar lewat pintu sisi barat (arah BNI City).',
        en: 'Take the escalator/elevator up from MRT Dukuh Atas BNI and exit via the west entrance (toward BNI City).',
      },
      {
        icon: 'straight',
        id: 'Jalan lurus ke arah barat sepanjang trotoar taman menuju kompleks Stasiun BNI City.',
        en: 'Walk straight west along the pedestrian promenade toward the BNI City Station complex.',
      },
      {
        icon: 'arrive',
        id: 'Masuk aula utama Stasiun BNI City untuk KRL Lingkar Cikarang atau KA Bandara Soekarno-Hatta.',
        en: 'Enter the main hall of BNI City Station for Cikarang Loop KRL or Soekarno-Hatta Airport Rail.',
      },
    ],
  },
  {
    id: 'walk-cikoko-cawang',
    nameId: 'Skybridge Cikoko – Cawang',
    nameEn: 'Cikoko – Cawang Integrated Skybridge',
    shortLabel: 'Skybridge Cikoko',
    fromStationId: 'CW',
    fromLabelId: 'KRL Cawang',
    fromLabelEn: 'KRL Cawang',
    toStationId: 'LRT_CKK',
    toLabelId: 'LRT Cikoko',
    toLabelEn: 'LRT Cikoko',
    distanceM: 335,
    walkMin: 4,
    covered: true,
    accessible: true,
    coords: [
      [106.858655, -6.242024],
      [106.858583, -6.242052],
      [106.858584, -6.242148],
      [106.858591, -6.242405],
      [106.858591, -6.242609],
      [106.858584, -6.242657],
      [106.858557, -6.242714],
      [106.858532, -6.242752],
      [106.858516, -6.242806],
      [106.858545, -6.242746],
      [106.858443, -6.24284],
      [106.858259, -6.242848],
      [106.858262, -6.243013],
      [106.858262, -6.243053],
      [106.858265, -6.243316],
      [106.857872, -6.243333],
      [106.857713, -6.243333],
      [106.857715, -6.243437],
      [106.857653, -6.243437],
      [106.857072, -6.243487]
    ],
    stepsForward: [
      {
        icon: 'exit',
        id: 'Tap-out dari Stasiun KRL Cawang, lalu ikuti papan penunjuk Skybridge LRT Cikoko ke arah barat daya.',
        en: 'Tap out at KRL Cawang and follow the Skybridge LRT Cikoko signs heading southwest.',
      },
      {
        icon: 'escalator',
        id: 'Naik tangga/eskalator/lift ke jembatan layang beratap Skybridge Cikoko dan jalan lurus ~140 m.',
        en: 'Take the stairs/escalator/elevator up to the covered Cikoko Skybridge and walk straight ~140 m.',
      },
      {
        icon: 'arrive',
        id: 'Masuk langsung ke lantai concourse Stasiun LRT Cikoko (terhubung juga dengan Halte TransJakarta).',
        en: 'Enter directly into the LRT Cikoko concourse (also linked to the TransJakarta Cikoko shelter).',
      },
    ],
    stepsReverse: [
      {
        icon: 'exit',
        id: 'Tap-out dari Stasiun LRT Cikoko dan ikuti penunjuk arah Skybridge Stasiun KRL Cawang ke arah timur laut.',
        en: 'Tap out at LRT Cikoko and follow the KRL Cawang Skybridge signs heading northeast.',
      },
      {
        icon: 'straight',
        id: 'Jalan lurus menyusuri skybridge beratap sepanjang Jl. MT Haryono hingga ujung jembatan.',
        en: 'Walk straight along the covered skybridge beside Jl. MT Haryono to the far end.',
      },
      {
        icon: 'escalator',
        id: 'Turun eskalator/tangga menuju gerbang tap-in Stasiun KRL Cawang (Lintas Bogor).',
        en: 'Take the escalator/stairs down to the KRL Cawang tap-in gates (Bogor Line).',
      },
    ],
  },
  {
    id: 'walk-manggarai-lrt',
    nameId: 'Koridor Transit Manggarai',
    nameEn: 'Manggarai KRL – LRT Transfer Corridor',
    shortLabel: 'Transit Manggarai',
    fromStationId: 'MRI',
    fromLabelId: 'KRL Manggarai',
    fromLabelEn: 'KRL Manggarai',
    toStationId: 'LRJ_MRI',
    toLabelId: 'LRT Jakarta Manggarai',
    toLabelEn: 'LRT Jakarta Manggarai',
    distanceM: 665,
    walkMin: 8,
    covered: false,
    accessible: true,
    coords: [
      [106.849785, -6.210239],
      [106.850336, -6.209804],
      [106.850401, -6.209763],
      [106.850336, -6.209678],
      [106.850056, -6.209456],
      [106.849531, -6.208892],
      [106.849302, -6.208668],
      [106.849192, -6.208537],
      [106.849005, -6.208323],
      [106.8489, -6.208213],
      [106.84885, -6.208188],
      [106.848766, -6.208173],
      [106.848616, -6.208273],
      [106.848317, -6.208501],
      [106.848252, -6.208567],
      [106.8482, -6.208596],
      [106.848107, -6.208558],
      [106.847753, -6.208741],
      [106.847622, -6.20878],
      [106.847353, -6.208821],
      [106.84721, -6.208866],
      [106.84714, -6.208873],
      [106.847047, -6.208883],
      [106.846903, -6.208896],
      [106.846655, -6.208905],
      [106.846514, -6.208898],
      [106.846347, -6.208886],
      [106.846264, -6.208893],
      [106.846146, -6.208874],
      [106.84599, -6.208756],
      [106.845902, -6.20871],
      [106.845828, -6.208683],
      [106.845748, -6.208657],
      [106.845556, -6.208599],
      [106.845499, -6.208564]
    ],
    stepsForward: [
      {
        icon: 'exit',
        id: 'Keluar dari Stasiun KRL Manggarai menuju akses sisi utara/barat arah Jl. Sultan Agung.',
        en: 'Exit KRL Manggarai Station on the north/west side toward Jl. Sultan Agung.',
      },
      {
        icon: 'straight',
        id: 'Ikuti jalur pejalan kaki ke arah barat laut sepanjang koridor Jl. Sultan Agung menuju kawasan LRT Manggarai.',
        en: 'Follow the pedestrian walkway northwest along Jl. Sultan Agung toward the LRT Manggarai station area.',
      },
      {
        icon: 'escalator',
        id: 'Naik eskalator/lift menuju lantai concourse stasiun layang LRT Jakarta Manggarai (arah Velodrome – Kelapa Gading).',
        en: 'Take the escalator/elevator up to the elevated LRT Jakarta Manggarai concourse (toward Velodrome – Kelapa Gading).',
      },
    ],
    stepsReverse: [
      {
        icon: 'escalator',
        id: 'Turun dari peron layang LRT Jakarta Manggarai menggunakan eskalator/lift ke tingkat jalan.',
        en: 'Take the escalator/elevator down from the elevated LRT Jakarta Manggarai platform to street level.',
      },
      {
        icon: 'straight',
        id: 'Jalan lurus ke arah tenggara menyusuri trotoar Jl. Sultan Agung menuju pintu masuk Stasiun KRL Manggarai.',
        en: 'Walk straight southeast along Jl. Sultan Agung toward the KRL Manggarai entrance.',
      },
      {
        icon: 'arrive',
        id: 'Masuk aula tap-in Stasiun KRL Manggarai untuk Lintas Bogor, Lingkar Cikarang, atau KA Bandara.',
        en: 'Enter KRL Manggarai tap-in concourse for Bogor Line, Cikarang Loop, or Airport Rail.',
      },
    ],
  },
];

export function getPedestrianTransferById(id: string): PedestrianTransferPath | undefined {
  return PEDESTRIAN_TRANSFERS.find((p) => p.id === id);
}

export function getPedestrianTransfersForStation(stationId: string): PedestrianTransferPath[] {
  return PEDESTRIAN_TRANSFERS.filter(
    (p) => p.fromStationId === stationId || p.toStationId === stationId,
  );
}

export function pedestrianTransfersToGeoJson(
  selectedTransferId: string | null,
  selectedStationId: string | null,
  locale: Locale,
): GeoJSON.FeatureCollection<GeoJSON.LineString> {
  return {
    type: 'FeatureCollection',
    features: PEDESTRIAN_TRANSFERS.map((p) => {
      const isSelected = p.id === selectedTransferId;
      const isStationLinked = Boolean(
        selectedStationId &&
          (p.fromStationId === selectedStationId || p.toStationId === selectedStationId),
      );
      const minUnit = locale === 'id' ? 'mnt' : 'min';
      return {
        type: 'Feature',
        properties: {
          id: p.id,
          label: `${p.shortLabel} · ${p.walkMin} ${minUnit}`,
          highlighted: isSelected || isStationLinked,
          selected: isSelected,
        },
        geometry: {
          type: 'LineString',
          coordinates: p.coords,
        },
      };
    }),
  };
}
