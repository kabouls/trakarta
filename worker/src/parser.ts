export type AlertSeverity = 'DISRUPTION' | 'DELAY' | 'INFO';
export type AlertStatus = 'ACTIVE' | 'RESOLVED';
export type RouteId = 'BOGOR' | 'CIKARANG' | 'RANGKASBITUNG' | 'TANGERANG' | 'TANJUNGPRIUK';

export interface ParsedAlertMeta {
  severity: AlertSeverity;
  status: AlertStatus;
  routes: RouteId[];
  stations: string[];
  ttlMs: number;
}

const STATION_PATTERNS: Array<{ id: string; terms: string[] }> = [
  { id: 'MRI', terms: ['manggarai'] },
  { id: 'JAKK', terms: ['jakarta kota', 'jakartakota', 'stasiun kota'] },
  { id: 'THB', terms: ['tanah abang', 'tanahabang'] },
  { id: 'DU', terms: ['duri'] },
  { id: 'KPB', terms: ['kampung bandan', 'kampungbandan'] },
  { id: 'JNG', terms: ['jatinegara'] },
  { id: 'SUD', terms: ['sudirman'] },
  { id: 'SUDB', terms: ['bni city', 'sudirman baru'] },
  { id: 'CKI', terms: ['cikini'] },
  { id: 'GDD', terms: ['gondangdia'] },
  { id: 'JUA', terms: ['juanda'] },
  { id: 'SW', terms: ['sawah besar'] },
  { id: 'MGB', terms: ['mangga besar'] },
  { id: 'JAY', terms: ['jayakarta'] },
  { id: 'TEB', terms: ['tebet'] },
  { id: 'CW', terms: ['cawang'] },
  { id: 'DRN', terms: ['duren kalibata', 'kalibata'] },
  { id: 'PSMB', terms: ['pasar minggu baru'] },
  { id: 'PSM', terms: ['pasar minggu'] },
  { id: 'TNT', terms: ['tanjung barat'] },
  { id: 'LNA', terms: ['lenteng agung'] },
  { id: 'UP', terms: ['universitas pancasila'] },
  { id: 'UI', terms: ['universitas indonesia'] },
  { id: 'POC', terms: ['pondok cina'] },
  { id: 'DPB', terms: ['depok baru'] },
  { id: 'DP', terms: ['stasiun depok', 'depok'] },
  { id: 'CTA', terms: ['citayam'] },
  { id: 'BJD', terms: ['bojong gede', 'bojonggede'] },
  { id: 'CLT', terms: ['cilebut'] },
  { id: 'BOO', terms: ['stasiun bogor', 'bogor'] },
  { id: 'CBN', terms: ['cibinong'] },
  { id: 'NMO', terms: ['nambo'] },
  { id: 'MTR', terms: ['matraman'] },
  { id: 'KLD', terms: ['klender'] },
  { id: 'BUA', terms: ['buaran'] },
  { id: 'KLDB', terms: ['klender baru'] },
  { id: 'CUK', terms: ['cakung'] },
  { id: 'KRI', terms: ['kranji'] },
  { id: 'BKS', terms: ['stasiun bekasi', 'bekasi'] },
  { id: 'BKST', terms: ['bekasi timur'] },
  { id: 'TB', terms: ['tambun'] },
  { id: 'CIT', terms: ['cibitung'] },
  { id: 'TLM', terms: ['metland telagamurni', 'telagamurni'] },
  { id: 'CKR', terms: ['cikarang'] },
  { id: 'PSE', terms: ['pasar senen'] },
  { id: 'KMT', terms: ['kramat'] },
  { id: 'GST', terms: ['gang sentiong'] },
  { id: 'PSE', terms: ['senen'] },
  { id: 'KMO', terms: ['kemayoran'] },
  { id: 'RJW', terms: ['rajawali'] },
  { id: 'AK', terms: ['angke'] },
  { id: 'KBY', terms: ['kebayoran'] },
  { id: 'PLM', terms: ['palmerah'] },
  { id: 'PDJ', terms: ['pondok ranji'] },
  { id: 'JMU', terms: ['jurangmangu', 'jurang mangu'] },
  { id: 'SDM', terms: ['sudimara'] },
  { id: 'RU', terms: ['rawa buntu'] },
  { id: 'SRP', terms: ['serpong'] },
  { id: 'CSK', terms: ['cisauk'] },
  { id: 'PRP', terms: ['parung panjang'] },
  { id: 'RK', terms: ['rangkasbitung'] },
  { id: 'GRG', terms: ['grogol'] },
  { id: 'PSG', terms: ['pesing'] },
  { id: 'TKO', terms: ['taman kota'] },
  { id: 'BOI', terms: ['bojong indah'] },
  { id: 'RW', terms: ['rawa buaya'] },
  { id: 'KDS', terms: ['kalideres'] },
  { id: 'PI', terms: ['poris'] },
  { id: 'BPR', terms: ['batu ceper', 'batuceper'] },
  { id: 'TNG', terms: ['stasiun tangerang', 'tangerang'] },
  { id: 'AC', terms: ['ancol'] },
  { id: 'JIS', terms: ['stasiun jis', 'jakarta international stadium'] },
  { id: 'TPK', terms: ['tanjung priok', 'tanjung priuk'] },
];

const ROUTE_KEYWORDS: Array<{ id: RouteId; terms: string[] }> = [
  { id: 'BOGOR', terms: ['lintas bogor', 'commuter line bogor', 'krl bogor', 'nambo', 'depok', 'citayam', 'bojong gede', 'cilebut', 'manggarai - bogor', 'bogor'] },
  { id: 'CIKARANG', terms: ['lintas cikarang', 'commuter line cikarang', 'krl cikarang', 'bekasi', 'tambun', 'cibitung', 'jatinegara', 'matraman', 'sudirman', 'angke'] },
  { id: 'RANGKASBITUNG', terms: ['lintas rangkasbitung', 'commuter line rangkasbitung', 'krl rangkasbitung', 'serpong', 'palmerah', 'kebayoran', 'parung panjang', 'tanah abang - rangkasbitung'] },
  { id: 'TANGERANG', terms: ['lintas tangerang', 'commuter line tangerang', 'krl tangerang', 'kalideres', 'rawa buaya', 'poris', 'batuceper', 'duri - tangerang'] },
  { id: 'TANJUNGPRIUK', terms: ['lintas tanjung priok', 'tanjung priuk', 'commuter line tanjung priok', 'ancol', 'stasiun jis'] },
];

const DISRUPTION_KEYWORDS = [
  'gangguan operasional',
  'gangguan prasarana',
  'gangguan sinyal',
  'gangguan wesel',
  'gangguan pantograf',
  'gangguan laa',
  'listrik aliran atas',
  'anjlok',
  'temperan',
  'tertemper',
  'pohon tumbang',
  'banjir',
  'rel patah',
  'kebakaran',
  'kecelakaan',
  'kendala operasional',
];

const DELAY_KEYWORDS = [
  'rekayasa pola operasi',
  'rekayasa perjalanan',
  'keterlambatan',
  'terlambat',
  'antrean',
  'antrian',
  'bergantian',
  'satu jalur',
  '1 jalur',
  'hanya sampai',
  'dibatalkan',
  'pembatalan',
  'padat',
];

const RESOLVED_KEYWORDS = [
  'normal kembali',
  'kembali normal',
  'telah selesai',
  'sudah selesai',
  'kembali lancar',
  'penanganan selesai',
];

const KRL_RELEVANCE_KEYWORDS = [
  'krl',
  'commuter line',
  'kai commuter',
  'commuterline',
  'jabodetabek',
  'manggarai',
  'tanah abang',
  'jakarta kota',
  'jatinegara',
  'kampung bandan',
];

export function isKrlRelevant(text: string): boolean {
  const lower = text.toLowerCase();
  return KRL_RELEVANCE_KEYWORDS.some((kw) => lower.includes(kw));
}

export function parseIndonesianKrlAlert(text: string): ParsedAlertMeta {
  const lower = text.toLowerCase();

  const stations = new Set<string>();
  for (const st of STATION_PATTERNS) {
    if (st.terms.some((t) => lower.includes(t))) {
      stations.add(st.id);
    }
  }

  const routes = new Set<RouteId>();
  for (const rt of ROUTE_KEYWORDS) {
    if (rt.terms.some((t) => lower.includes(t))) {
      routes.add(rt.id);
    }
  }

  const isResolved = RESOLVED_KEYWORDS.some((kw) => lower.includes(kw));
  let severity: AlertSeverity = 'INFO';
  if (DISRUPTION_KEYWORDS.some((kw) => lower.includes(kw))) {
    severity = 'DISRUPTION';
  } else if (DELAY_KEYWORDS.some((kw) => lower.includes(kw))) {
    severity = 'DELAY';
  }

  const status: AlertStatus = isResolved ? 'RESOLVED' : 'ACTIVE';
  const ttlMs = severity === 'INFO' ? 24 * 60 * 60 * 1000 : 2 * 60 * 60 * 1000;

  return {
    severity,
    status,
    routes: [...routes],
    stations: [...stations],
    ttlMs,
  };
}

export interface RssEntry {
  title: string;
  link: string;
  sourceName: string;
  publishedAt: number;
  summary: string;
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseGoogleNewsRss(xml: string, maxItems = 12): RssEntry[] {
  const entries: RssEntry[] = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRe.exec(xml)) !== null && entries.length < maxItems) {
    const block = match[1];
    const titleRaw = block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '';
    const linkRaw = block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? '';
    const pubDateRaw = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] ?? '';
    const sourceRaw = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i)?.[1] ?? '';
    const descRaw = block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] ?? '';

    const fullTitle = decodeXmlEntities(titleRaw);
    const sourceName = decodeXmlEntities(sourceRaw) || 'Media';
    // Strip trailing " - SourceName" that Google News appends
    const cleanTitle = sourceName && fullTitle.endsWith(` - ${sourceName}`)
      ? fullTitle.slice(0, -(` - ${sourceName}`.length)).trim()
      : fullTitle;

    const link = decodeXmlEntities(linkRaw);
    const parsedTime = Date.parse(pubDateRaw);
    const publishedAt = Number.isFinite(parsedTime) ? parsedTime : Date.now();
    const summary = decodeXmlEntities(descRaw) || cleanTitle;

    if (!cleanTitle || !link) continue;
    entries.push({
      title: cleanTitle,
      link,
      sourceName,
      publishedAt,
      summary: summary.length > 220 ? `${summary.slice(0, 217)}...` : summary,
    });
  }

  return entries;
}
