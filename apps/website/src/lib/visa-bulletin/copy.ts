// Words for the public Visa Bulletin pages (VI first, EN mirror).
import type { Locale } from '@/lib/i18n/config';

const VI_MONTHS = ['tháng 1', 'tháng 2', 'tháng 3', 'tháng 4', 'tháng 5', 'tháng 6', 'tháng 7', 'tháng 8', 'tháng 9', 'tháng 10', 'tháng 11', 'tháng 12'];
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const EN_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-01" -> "Tháng 12/2026" | "December 2026" */
export function monthTitle(month: string, locale: Locale): string {
  const [y, m] = month.split('-').map(Number);
  return locale === 'vi' ? `Tháng ${m}/${y}` : `${EN_MONTHS[m - 1]} ${y}`;
}

/** "2026-12-01" -> "Th12 2026" | "Dec 2026" (timeline tooltip) */
export function monthShort(month: string, locale: Locale): string {
  const [y, m] = month.split('-').map(Number);
  return locale === 'vi' ? `Th${m} ${y}` : `${EN_SHORT[m - 1]} ${y}`;
}

/** "2026-11-13" -> "13 tháng 11, 2026" | "November 13, 2026" */
export function longDate(iso: string, locale: Locale): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return locale === 'vi' ? `${d} ${VI_MONTHS[m - 1]}, ${y}` : `${EN_MONTHS[m - 1]} ${d}, ${y}`;
}

export interface Faq { q: string; a: string }

interface Copy {
  home: string;
  title: string;
  metaTitle: (month: string) => string;
  metaDescription: (month: string) => string;
  lead: string;
  updated: string;
  source: string;
  sourceName: string;
  archiveNotice: string;
  seeCurrent: string;
  prev: string;
  next: string;
  pickMonth: string;
  missingMonth: string;
  inEffect: string;
  superseded: string;
  uscisBoth: (chart: string) => string;
  uscisSplit: (family: string, employment: string) => string;
  uscisUnknown: string;
  abroadNote: string;
  whichChart: string;
  charts: { final_action: string; dates_for_filing: string };
  chartHelp: { final_action: string; dates_for_filing: string };
  family: string;
  employment: string;
  category: string;
  allAreas: (hasVn: boolean) => string;
  showColumn: string;
  current: string;
  currentHelp: string;
  unavailable: string;
  unavailableHelp: string;
  changedUp: string;
  changedDown: string;
  changesTitle: (prev: string) => string;
  changesNone: string;
  changesFirst: string;
  changesColumnNote: string;
  toCurrent: string;
  fromCurrent: string;
  toUnavailable: string;
  fromUnavailable: string;
  faqTitle: string;
  faq: Faq[];
  ctaTitle: string;
  ctaBody: string;
  ctaMessenger: string;
  ctaContact: string;
  disclaimer: string;
  empty: string;
}

export const VB_COPY: Record<Locale, Copy> = {
  vi: {
    home: 'Trang chủ',
    title: 'Visa Bulletin',
    metaTitle: (m) => `Visa Bulletin ${m.toLowerCase()}: ngày ưu tiên F1–F4, EB-1–EB-5`,
    metaDescription: (m) => `Bảng ngày ưu tiên ${m.toLowerCase()} cho diện gia đình và việc làm, bằng tiếng Việt: Final Action, Dates for Filing, thay đổi so với tháng trước.`,
    lead: 'Lịch ngày ưu tiên hằng tháng của Bộ Ngoại giao Hoa Kỳ, cho diện bảo lãnh gia đình và việc làm, viết lại bằng tiếng Việt.',
    updated: 'Cập nhật',
    source: 'Nguồn',
    sourceName: 'Visa Bulletin, Bộ Ngoại giao Hoa Kỳ',
    archiveNotice: 'Đây là bulletin của tháng cũ.',
    seeCurrent: 'Xem tháng hiện tại',
    prev: 'Tháng trước',
    next: 'Tháng sau',
    pickMonth: 'Chọn tháng',
    missingMonth: 'chưa có dữ liệu',
    inEffect: 'Đang áp dụng',
    superseded: 'Đã được thay thế bằng bulletin mới hơn',
    uscisBoth: (c) => `Người nộp hồ sơ trong nước Mỹ (điều chỉnh tình trạng) tháng này dùng bảng ${c} cho cả diện gia đình và việc làm.`,
    uscisSplit: (f, e) => `Người nộp hồ sơ trong nước Mỹ tháng này dùng bảng ${f} cho diện gia đình và bảng ${e} cho diện việc làm.`,
    uscisUnknown: 'USCIS chưa công bố bảng áp dụng cho người nộp trong nước Mỹ tháng này. Trong lúc chờ, xem bảng Final Action.',
    abroadNote: 'Người làm hồ sơ ở Việt Nam hoặc nước ngoài (phỏng vấn tại lãnh sự) được xét theo bảng Final Action.',
    whichChart: 'Bảng nào áp dụng cho tôi?',
    charts: { final_action: 'Final Action', dates_for_filing: 'Dates for Filing' },
    chartHelp: {
      final_action: 'Ngày hồ sơ được xét duyệt và cấp visa hoặc thẻ xanh.',
      dates_for_filing: 'Ngày được nộp giấy tờ sớm cho NVC, hoặc nộp I-485 khi USCIS cho phép.',
    },
    family: 'Bảo lãnh gia đình',
    employment: 'Bảo lãnh việc làm',
    category: 'Diện',
    allAreas: (hasVn) => (hasVn ? 'Các nước còn lại' : 'Các nước còn lại (gồm Việt Nam)'),
    showColumn: 'Xem cột',
    current: 'C',
    currentHelp: 'C: diện đang mở, mọi hồ sơ đủ điều kiện đều tới lượt, không cần xét ngày.',
    unavailable: 'U',
    unavailableHelp: 'U: tháng này không cấp số visa cho diện này.',
    changedUp: 'tiến so với tháng trước',
    changedDown: 'lùi so với tháng trước',
    changesTitle: (p) => `Thay đổi so với ${p.toLowerCase()}`,
    changesNone: 'Không có ô nào thay đổi ở cột dành cho người sinh tại Việt Nam.',
    changesFirst: 'Đây là tháng đầu tiên có trên trang, chưa có tháng trước để so sánh.',
    changesColumnNote: 'Tính theo cột dành cho người sinh tại Việt Nam.',
    toCurrent: 'chuyển sang C (mở)',
    fromCurrent: 'hết C, áp ngày',
    toUnavailable: 'tạm ngừng (U)',
    fromUnavailable: 'mở lại sau U',
    faqTitle: 'Câu hỏi thường gặp',
    faq: [
      { q: 'Ngày ưu tiên của tôi là ngày nào?', a: 'Với diện gia đình, đó là ngày USCIS nhận đơn I-130. Với diện việc làm, thường là ngày nộp PERM, hoặc ngày nộp I-140 nếu không cần PERM. Ngày này in trên giấy biên nhận (receipt notice) với dòng "Priority Date".' },
      { q: 'Final Action và Dates for Filing khác nhau thế nào?', a: 'Final Action là mốc để hồ sơ được xét duyệt và cấp visa hoặc thẻ xanh. Dates for Filing là mốc sớm hơn, cho phép nộp giấy tờ trước. Ở lãnh sự, hồ sơ luôn xét theo Final Action. Người nộp trong nước Mỹ dùng bảng nào là do USCIS công bố từng tháng.' },
      { q: 'Người sinh ở Việt Nam xem cột nào?', a: 'Cột "Các nước còn lại" (All Chargeability Areas). Từ tháng 5/2018 đến 9/2021, bảng Final Action diện việc làm có cột riêng cho Việt Nam; trang này tự dùng cột đó cho những tháng ấy. Quốc gia tính theo nơi sinh, không theo quốc tịch.' },
      { q: 'Hồ sơ của tôi tới lượt khi nào?', a: 'Khi ngày ưu tiên của bạn sớm hơn ngày ghi trong ô của diện và quốc gia bạn. Nếu ô ghi C thì diện đó đang mở. Nếu ô ghi U thì tháng đó không cấp số.' },
      { q: 'Lùi ngày (retrogression) là gì?', a: 'Là khi ngày trong bảng lùi về trước so với tháng trước, thường vì số hồ sơ vượt số visa còn lại trong năm. Người vừa tới lượt có thể phải chờ tiếp. Mỗi năm tài chính bắt đầu ngày 1 tháng 10 nên các thay đổi lớn hay rơi vào tháng 10.' },
      { q: 'Bulletin ra khi nào?', a: 'Bộ Ngoại giao thường đăng bulletin của tháng sau vào khoảng giữa tháng. Trang này cập nhật sau khi bulletin chính thức được đăng.' },
    ],
    ctaTitle: 'Cần chuẩn bị giấy tờ khi hồ sơ sắp tới lượt?',
    ctaBody: 'Manna One Solution hỗ trợ chuẩn bị giấy tờ di trú bằng tiếng Việt. Nhắn cho chúng tôi diện và ngày ưu tiên của bạn.',
    ctaMessenger: 'Nhắn Messenger',
    ctaContact: 'Gửi form liên hệ',
    disclaimer: 'Manna One Solution không phải hãng luật và không đưa ra tư vấn pháp lý. Số liệu trên trang chép lại từ Visa Bulletin của Bộ Ngoại giao Hoa Kỳ; hãy đối chiếu bản gốc trước khi quyết định.',
    empty: 'Chưa có dữ liệu bulletin.',
  },
  en: {
    home: 'Home',
    title: 'Visa Bulletin',
    metaTitle: (m) => `Visa Bulletin ${m}: priority dates for F1–F4 and EB-1–EB-5`,
    metaDescription: (m) => `The ${m} Visa Bulletin priority dates for family and employment categories: Final Action, Dates for Filing, and what changed since last month.`,
    lead: 'The U.S. Department of State’s monthly priority dates for family and employment green card categories, laid out to read at a glance.',
    updated: 'Updated',
    source: 'Source',
    sourceName: 'Visa Bulletin, U.S. Department of State',
    archiveNotice: 'This is an older bulletin.',
    seeCurrent: 'See the current month',
    prev: 'Previous month',
    next: 'Next month',
    pickMonth: 'Choose a month',
    missingMonth: 'not available yet',
    inEffect: 'In effect',
    superseded: 'Superseded by a newer bulletin',
    uscisBoth: (c) => `Applicants filing inside the U.S. (adjustment of status) use the ${c} chart this month for both family and employment categories.`,
    uscisSplit: (f, e) => `Applicants filing inside the U.S. use the ${f} chart for family categories and the ${e} chart for employment categories this month.`,
    uscisUnknown: 'USCIS has not said which chart applies inside the U.S. this month yet. Until it does, use Final Action.',
    abroadNote: 'Applicants interviewing at a consulate abroad are always processed under Final Action.',
    whichChart: 'Which chart applies to me?',
    charts: { final_action: 'Final Action', dates_for_filing: 'Dates for Filing' },
    chartHelp: {
      final_action: 'When a case can be approved and a visa or green card issued.',
      dates_for_filing: 'When documents can go to NVC early, or an I-485 can be filed when USCIS allows it.',
    },
    family: 'Family-sponsored',
    employment: 'Employment-based',
    category: 'Category',
    allAreas: () => 'All other areas',
    showColumn: 'Show column',
    current: 'C',
    currentHelp: 'C: current. Every qualified applicant can move ahead regardless of priority date.',
    unavailable: 'U',
    unavailableHelp: 'U: unauthorized. No visa numbers for this category this month.',
    changedUp: 'advanced since last month',
    changedDown: 'retrogressed since last month',
    changesTitle: (p) => `Changes since ${p}`,
    changesNone: 'No cut-off changed in the All Areas column.',
    changesFirst: 'This is the first month on the site, so there is nothing to compare with.',
    changesColumnNote: 'Shown for the All Areas column.',
    toCurrent: 'became current (C)',
    fromCurrent: 'no longer current',
    toUnavailable: 'became unavailable (U)',
    fromUnavailable: 'available again',
    faqTitle: 'Questions',
    faq: [
      { q: 'What is my priority date?', a: 'For family cases, the date USCIS received the I-130. For employment cases, usually the PERM filing date, or the I-140 filing date when no PERM is required. It is printed on the receipt notice as "Priority Date".' },
      { q: 'What is the difference between Final Action and Dates for Filing?', a: 'Final Action is when a case can be approved and a visa or green card issued. Dates for Filing is earlier and lets you submit documents ahead of time. Consular cases always follow Final Action; USCIS announces each month which chart applies inside the U.S.' },
      { q: 'Which column applies to me?', a: 'The column for your country of birth (not citizenship). If your country has no column of its own, use All Chargeability Areas.' },
      { q: 'When is my priority date current?', a: 'When it is earlier than the date shown for your category and country. A "C" means the category is current; a "U" means no numbers are available that month.' },
      { q: 'What is retrogression?', a: 'A cut-off date moving backwards from the month before, usually because demand exceeded the visas left in the year. The fiscal year starts October 1, so large changes often land in October.' },
      { q: 'When is the bulletin published?', a: 'The Department of State usually posts the next month’s bulletin around the middle of the month. This page is updated after the official bulletin is posted.' },
    ],
    ctaTitle: 'Getting ready for your case to move?',
    ctaBody: 'Manna One Solution helps prepare immigration paperwork in English and Vietnamese. Send us your category and priority date.',
    ctaMessenger: 'Message us on Messenger',
    ctaContact: 'Contact form',
    disclaimer: 'Manna One Solution is not a law firm and does not give legal advice. Figures on this page are copied from the U.S. Department of State Visa Bulletin; check the official bulletin before making decisions.',
    empty: 'No bulletin data yet.',
  },
};

interface CheckCopy {
  pill: string;
  formTitle: string;
  close: string;
  category: string;
  family: string;
  employment: string;
  born: string;
  bornHelp: string;
  countries: Record<'VN' | 'CN' | 'IN' | 'MX' | 'PH' | 'SV' | 'GT' | 'HN' | 'OTHER', string>;
  where: string;
  inUs: string;
  inUsSub: string;
  abroad: string;
  abroadSub: string;
  pd: string;
  pdHelp: string;
  submit: string;
  loading: string;
  error: string;
  status: { current: string; not_yet: string; unavailable: string; no_data: string };
  statusLabel: string;
  chartLabel: string;
  cutoffLabel: string;
  estimateLabel: string;
  paceLabel: string;
  perMonth: (n: number) => string;
  retreating: string;
  reached: string;
  estimate: {
    oneMonth: (m: string) => string;
    sameYear: (m1: number, m2: number, y: number) => string;
    years: (y1: number, y2: number) => string;
    over30: string;
    notEnough: string;
    notMoving: string;
  };
  movementTitle: string;
  noChange: string;
  chartAllCurrent: string;
  basedOn: (month: string) => string;
  chartFlat: string;
  paceCurrent: string;
  stats: { pace: string; stall: string; retro: string; months: (n: number) => string; days: (n: number) => string };
  reason: { consular: string; uscis: (chart: string, month: string) => string; uscis_unknown: string };
  estimateNote: string;
  copyLink: string;
  copied: string;
  ask: string;
  again: string;
  openFull: string;
}

export const CHECK_COPY: Record<Locale, CheckCopy> = {
  vi: {
    pill: 'Hồ sơ của tôi đến lượt chưa?',
    formTitle: 'Kiểm tra ngày ưu tiên',
    close: 'Đóng',
    category: 'Diện',
    family: 'Bảo lãnh gia đình',
    employment: 'Bảo lãnh việc làm',
    born: 'Nơi sinh',
    bornHelp: 'Tính theo nơi sinh, không theo quốc tịch.',
    countries: { VN: 'Việt Nam', CN: 'Trung Quốc (đại lục)', IN: 'Ấn Độ', MX: 'Mexico', PH: 'Philippines', SV: 'El Salvador', GT: 'Guatemala', HN: 'Honduras', OTHER: 'Nước khác' },
    where: 'Bạn đang ở đâu',
    inUs: 'Ở Mỹ',
    inUsSub: 'Nộp I-485 trong nước',
    abroad: 'Ở Việt Nam / nước ngoài',
    abroadSub: 'Phỏng vấn tại lãnh sự',
    pd: 'Ngày ưu tiên',
    pdHelp: 'In trên giấy biên nhận I-130 hoặc I-140, dòng "Priority Date".',
    submit: 'Xem kết quả',
    loading: 'Đang tính…',
    error: 'Chưa tải được lịch sử để ước tính. Kết quả tới lượt vẫn đúng; thử lại sau ít phút.',
    status: { current: 'Đã tới lượt', not_yet: 'Chưa tới lượt', unavailable: 'Tạm ngừng cấp số', no_data: 'Không có số liệu' },
    statusLabel: 'Tình trạng',
    chartLabel: 'Bảng áp dụng',
    cutoffLabel: 'Ngày cutoff',
    estimateLabel: 'Ước tính tới lượt',
    paceLabel: 'Tốc độ 24 tháng',
    perMonth: (n) => `~${n} ngày/tháng`,
    retreating: 'đang lùi',
    reached: 'Đã tới lượt',
    estimate: {
      oneMonth: (m) => `khoảng ${m.toLowerCase()}`,
      sameYear: (a, b, y) => `khoảng tháng ${a}–${b}/${y}`,
      years: (a, b) => `khoảng ${a}–${b}`,
      over30: 'trên 30 năm',
      notEnough: 'chưa đủ dữ liệu',
      notMoving: 'chưa ước tính được',
    },
    movementTitle: 'Dịch chuyển 12 tháng qua',
    noChange: 'không đổi',
    basedOn: (m) => `Theo Visa Bulletin mới nhất: ${m.toLowerCase()}`,
    chartAllCurrent: 'Diện này ở trạng thái C (đang mở) suốt 12 tháng qua: hồ sơ đủ điều kiện đều tới lượt, nên không có ngày nào dịch chuyển để vẽ.',
    chartFlat: 'Ngày cutoff không thay đổi trong 12 tháng qua.',
    paceCurrent: 'Đang mở (C)',
    stats: {
      pace: 'Tốc độ trung bình (24 tháng)',
      stall: 'Đứng yên lâu nhất (24 tháng)',
      retro: 'Số lần lùi (24 tháng)',
      months: (n) => `${n} tháng`,
      days: (n) => `${n} ngày/tháng`,
    },
    reason: {
      consular: 'Hồ sơ phỏng vấn ở lãnh sự luôn xét theo bảng Final Action.',
      uscis: (c, m) => `USCIS cho người nộp trong Mỹ dùng bảng ${c} trong ${m.toLowerCase()}.`,
      uscis_unknown: 'USCIS chưa công bố bảng cho tháng này, nên tạm tính theo Final Action.',
    },
    estimateNote: 'Ước tính dựa trên tốc độ dịch chuyển 12, 24 và 60 tháng qua, không phải dự báo chính thức. Lịch có thể đứng yên hoặc lùi bất kỳ lúc nào.',
    copyLink: 'Sao chép link kết quả',
    copied: 'Đã sao chép link',
    ask: 'Nhắn hỏi về hồ sơ',
    again: 'Kiểm tra ngày khác',
    openFull: 'Kiểm tra ngày ưu tiên',
  },
  en: {
    pill: 'Is my priority date current?',
    formTitle: 'Check your priority date',
    close: 'Close',
    category: 'Category',
    family: 'Family-sponsored',
    employment: 'Employment-based',
    born: 'Country of birth',
    bornHelp: 'Chargeability follows country of birth, not citizenship.',
    countries: { VN: 'Vietnam', CN: 'China (mainland)', IN: 'India', MX: 'Mexico', PH: 'Philippines', SV: 'El Salvador', GT: 'Guatemala', HN: 'Honduras', OTHER: 'Other country' },
    where: 'Where are you?',
    inUs: 'In the U.S.',
    inUsSub: 'Adjustment of status',
    abroad: 'Outside the U.S.',
    abroadSub: 'Consular processing',
    pd: 'Priority date',
    pdHelp: 'Printed on the I-130 or I-140 receipt notice as "Priority Date".',
    submit: 'See result',
    loading: 'Working…',
    error: 'History could not load for the estimate. Whether your date is current is still correct; try again shortly.',
    status: { current: 'Current', not_yet: 'Not yet current', unavailable: 'Unavailable', no_data: 'No data' },
    statusLabel: 'Status',
    chartLabel: 'Chart',
    cutoffLabel: 'Cut-off',
    estimateLabel: 'Estimated current',
    paceLabel: '24-month pace',
    perMonth: (n) => `~${n} days/mo`,
    retreating: 'retrogressing',
    reached: 'Current now',
    estimate: {
      oneMonth: (m) => `around ${m}`,
      sameYear: (a, b, y) => `around ${EN_SHORT[a - 1]}–${EN_SHORT[b - 1]} ${y}`,
      years: (a, b) => `around ${a}–${b}`,
      over30: 'over 30 years',
      notEnough: 'not enough data',
      notMoving: 'cannot estimate',
    },
    movementTitle: 'Movement, last 12 months',
    noChange: 'no change',
    basedOn: (m) => `Based on the latest Visa Bulletin: ${m}`,
    chartAllCurrent: 'This category has been current (C) for the last 12 months: every qualified applicant can move ahead, so there is no date movement to chart.',
    chartFlat: 'The cut-off date did not move in the last 12 months.',
    paceCurrent: 'Current (C)',
    stats: {
      pace: 'Average pace (24 mo)',
      stall: 'Longest stall (24 mo)',
      retro: 'Retrogressions (24 mo)',
      months: (n) => `${n} mo`,
      days: (n) => `${n} days/mo`,
    },
    reason: {
      consular: 'Consular processing always uses Final Action Dates.',
      uscis: (c, m) => `USCIS designated ${c} for adjustment of status in ${m}.`,
      uscis_unknown: 'USCIS has not designated a chart for this month yet, so Final Action is used.',
    },
    estimateNote: 'Estimated from how fast the cut-off moved over the last 12, 24 and 60 months. Not an official forecast; dates can stall or retrogress at any time.',
    copyLink: 'Copy link to this result',
    copied: 'Link copied',
    ask: 'Ask about your case',
    again: 'Check another date',
    openFull: 'Check your priority date',
  },
};
