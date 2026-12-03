// Words for the public DOL processing times page (VI first, EN mirror). Spec 2026-12-02 §8.
// Own wording throughout: only short table labels come from DOL. Never name the EB-3 partner.
import type { Locale } from '@/lib/i18n/config';
import type { DolChange } from './diff';
import type { Estimate, EstimateInput } from './estimate';
import { monthLabel } from './format';

export interface Faq { q: string; a: string }
export interface StatusHelp { name: string; text: string }

const CAVEAT = {
  vi: 'Dựa trên số liệu trung bình DOL công bố, không phải dự báo chính thức.',
  en: "Based on DOL's published averages, not an official forecast.",
} as const;

export const DOL_COPY = {
  vi: {
    home: 'Trang chủ',
    title: 'Thời gian xử lý PERM',
    titleSub: 'Bộ Lao động Mỹ',
    metaTitleShort: 'Thời gian xử lý PERM và PWD',
    lead: 'PERM và mức lương quy định (PWD) là 2 bước của EB-3 do Bộ Lao động Mỹ (DOL) xét. Trang này cập nhật mỗi tháng theo số liệu DOL công bố.',
    heroPerm: (from: number, to: number) => `khoảng ${from}–${to} tháng`,
    heroPermLabel: 'PERM hiện mất',
    heroAverages: (d30: number, d90: number, d180: number) => `Trung bình ${d30} ngày (30 ngày qua) · ${d90} (90 ngày) · ${d180} (180 ngày)`,
    heroPwd: (m: string) => `PWD đang xét hồ sơ nộp ${m}`,
    asOf: 'Số liệu tới',
    source: 'Nguồn',
    sourceName: 'U.S. Department of Labor (FLAG)',
    // estimator
    estTitle: 'Hồ sơ của tôi khi nào có kết quả?',
    estTabPerm: 'PERM',
    estTabPwd: 'Mức lương quy định (PWD)',
    estPermHelp: 'PERM (ETA-9089) là đơn chứng nhận lao động: DOL xác nhận không có người lao động Mỹ phù hợp cho vị trí này.',
    estPwdHelp: 'PWD (ETA-9141) là bước đầu: DOL quyết định mức lương tối thiểu công ty phải trả cho vị trí.',
    estFiled: 'Tháng nộp',
    estFiledError: 'Nhập tháng theo dạng 03/2026 hoặc 2026-03.',
    estQueue: 'Loại hồ sơ',
    estSource: 'Nguồn số liệu lương',
    estOews: 'OEWS (thông dụng)',
    estNonOews: 'Không dùng OEWS (khảo sát riêng)',
    estSourceHelp: 'Đa số hồ sơ dùng OEWS. Nếu không chắc, giữ lựa chọn này.',
    estSubmit: 'Xem kết quả',
    estCopy: 'Sao chép link kết quả',
    estCopied: 'Đã sao chép',
    estCta: 'Nhắn tư vấn EB-3',
    estFlag: 'Tra cứu trên trang DOL ↗',
    // tables + charts
    pwdTitle: 'Mức lương quy định (PWD): DOL đang xét hồ sơ nộp tháng nào',
    pwdQueue: 'Loại hồ sơ',
    pwdOews: 'OEWS',
    pwdNonOews: 'Không OEWS',
    pwdNotPublished: 'DOL không công bố',
    reviewsTitle: 'Xem lại / khiếu nại PWD',
    redeterminations: 'Xin xét lại (Redetermination)',
    centerDirector: 'Center Director Review',
    backlogTitle: 'Hồ sơ PWD loại PERM còn chờ, theo tháng nộp',
    backlogUnit: 'hồ sơ',
    trendTitle: 'Số ngày xử lý PERM qua các tháng',
    trendLegend: { d30: '30 ngày qua', d90: '90 ngày', d180: '180 ngày' },
    changesTitle: 'Thay đổi tháng này',
    // case status guide
    guideTitle: 'Tra cứu trạng thái hồ sơ của bạn',
    guideBody: [
      'DOL có công cụ tra cứu trạng thái cho hồ sơ PERM, PWD, LCA, H-2A, H-2B và CW-1. Bạn cần mã hồ sơ dạng G-100-12345-123456 và tra được tối đa 30 mã một lần.',
      'Mã hồ sơ nằm trong email hoặc thông báo DOL gửi cho công ty bảo lãnh hoặc luật sư nộp hồ sơ. Người lao động thường không nhận trực tiếp: hãy hỏi bên nộp hồ sơ.',
    ],
    guideStatusesTitle: 'Các trạng thái thường gặp',
    guideStatusesNote: 'Tên trạng thái trên trang DOL có thể khác một chút so với danh sách này.',
    guideStatuses: [
      { name: 'In Process', text: 'DOL đã nhận và đang xét hồ sơ.' },
      { name: 'Audit', text: 'DOL yêu cầu công ty nộp thêm giấy tờ để kiểm tra. Hồ sơ sẽ lâu hơn thời gian trung bình.' },
      { name: 'Certified', text: 'Được chấp thuận. Với PERM, công ty có thể nộp I-140 lên USCIS.' },
      { name: 'Certified-Expired', text: 'Đã được chấp thuận nhưng hết hạn vì chưa dùng (PERM có hiệu lực 180 ngày).' },
      { name: 'Denied', text: 'Bị từ chối. Công ty có thể xin xem lại hoặc nộp lại tùy trường hợp.' },
      { name: 'Withdrawn', text: 'Công ty đã rút hồ sơ.' },
    ] as StatusHelp[],
    guideButton: 'Tra cứu trên trang DOL ↗',
    guideOld: 'Hồ sơ PERM nộp trước 31/5/2023 tra ở trang cũ plc.doleta.gov.',
    // faq + cta
    faqTitle: 'Câu hỏi thường gặp',
    faq: [
      { q: 'PWD là gì?', a: 'Prevailing Wage Determination là quyết định của DOL về mức lương tối thiểu công ty phải trả cho vị trí bảo lãnh. Đây là bước đầu tiên của hồ sơ EB-3 và phải có trước khi công ty tuyển dụng thử và nộp PERM.' },
      { q: 'PERM là gì?', a: 'PERM (đơn ETA-9089) là chứng nhận lao động. Công ty chứng minh đã tuyển dụng ở Mỹ theo quy định mà không có người lao động Mỹ phù hợp. Khi PERM được chấp thuận, công ty mới nộp I-140 lên USCIS.' },
      { q: 'Thứ tự các bước EB-3 thế nào?', a: 'Thường là: PWD → tuyển dụng thử ở Mỹ → PERM → I-140 (USCIS) → chờ tới lượt theo Visa Bulletin → phỏng vấn ở lãnh sự hoặc nộp điều chỉnh tình trạng trong Mỹ. Ngày nộp PERM thường là ngày ưu tiên của bạn trên Visa Bulletin.' },
      { q: 'Audit là gì?', a: 'Audit là khi DOL yêu cầu công ty nộp thêm giấy tờ (ví dụ hồ sơ tuyển dụng) để kiểm tra. DOL không công bố thời gian trung bình cho hồ sơ bị Audit vì số này rất ít, nhưng thường lâu hơn đáng kể.' },
      { q: 'Vì sao con số chỉ là trung bình?', a: 'DOL chỉ công bố số ngày xử lý trung bình và tháng đang xét. Mỗi hồ sơ có thể nhanh hoặc chậm hơn. Ước tính trên trang này là một khoảng thời gian để bạn chuẩn bị, không phải lời hứa.' },
    ] as Faq[],
    ctaTitle: 'Cần người theo dõi hồ sơ EB-3 giúp bạn?',
    ctaBody: 'Nhắn cho MannaOS để được giải thích lộ trình và thời gian chờ theo trường hợp của bạn.',
    ctaMessenger: 'Nhắn Messenger',
    ctaEb3: 'Tìm hiểu EB-3',
    disclaimer: 'MannaOS không phải hãng luật và không tư vấn pháp lý. Số liệu lấy từ trang công khai của Bộ Lao động Mỹ; ước tính chỉ mang tính tham khảo. Hồ sơ pháp lý do luật sư di trú có giấy phép ở Mỹ thực hiện.',
  },
  en: {
    home: 'Home',
    title: 'PERM processing times',
    titleSub: 'U.S. Department of Labor',
    metaTitleShort: 'PERM & PWD processing times',
    lead: 'PERM and the prevailing wage determination (PWD) are the two EB-3 steps decided by the U.S. Department of Labor (DOL). This page is updated every month from DOL\'s published numbers.',
    heroPerm: (from: number, to: number) => `about ${from}–${to} months`,
    heroPermLabel: 'PERM currently takes',
    heroAverages: (d30: number, d90: number, d180: number) => `Average ${d30} days (last 30 days) · ${d90} (90 days) · ${d180} (180 days)`,
    heroPwd: (m: string) => `PWD is working on requests filed in ${m}`,
    asOf: 'Data as of',
    source: 'Source',
    sourceName: 'U.S. Department of Labor (FLAG)',
    estTitle: 'When will my case be decided?',
    estTabPerm: 'PERM',
    estTabPwd: 'Prevailing wage (PWD)',
    estPermHelp: 'PERM (ETA-9089) is the labor certification: DOL confirms no qualified U.S. worker is available for the job.',
    estPwdHelp: 'PWD (ETA-9141) comes first: DOL sets the minimum wage the employer must pay for the job.',
    estFiled: 'Month filed',
    estFiledError: 'Enter the month as 03/2026 or 2026-03.',
    estQueue: 'Case type',
    estSource: 'Wage data source',
    estOews: 'OEWS (most common)',
    estNonOews: 'Non-OEWS (employer survey)',
    estSourceHelp: 'Most requests use OEWS. If unsure, keep this choice.',
    estSubmit: 'Show result',
    estCopy: 'Copy result link',
    estCopied: 'Copied',
    estCta: 'Message us about EB-3',
    estFlag: 'Check on the DOL site ↗',
    pwdTitle: 'Prevailing wage (PWD): filing month DOL is working on',
    pwdQueue: 'Case type',
    pwdOews: 'OEWS',
    pwdNonOews: 'Non-OEWS',
    pwdNotPublished: 'Not published by DOL',
    reviewsTitle: 'PWD reviews and appeals',
    redeterminations: 'Redeterminations',
    centerDirector: 'Center Director Reviews',
    backlogTitle: 'PWD requests for PERM still pending, by filing month',
    backlogUnit: 'requests',
    trendTitle: 'PERM processing days over time',
    trendLegend: { d30: 'Last 30 days', d90: '90 days', d180: '180 days' },
    changesTitle: 'Changes this month',
    guideTitle: 'Check the status of your case',
    guideBody: [
      'DOL has a case status search for PERM, PWD, LCA, H-2A, H-2B and CW-1 cases. You need a case number like G-100-12345-123456, and you can search up to 30 numbers at once.',
      'The case number is in the emails and notices DOL sends to the sponsoring employer or the attorney who filed. Workers usually do not receive it directly: ask whoever filed the case.',
    ],
    guideStatusesTitle: 'Common statuses',
    guideStatusesNote: 'Status names on the DOL site may differ slightly from this list.',
    guideStatuses: [
      { name: 'In Process', text: 'DOL received the case and is reviewing it.' },
      { name: 'Audit', text: 'DOL asked the employer for more documents. The case will take longer than the average.' },
      { name: 'Certified', text: 'Approved. For PERM, the employer can now file the I-140 with USCIS.' },
      { name: 'Certified-Expired', text: 'Approved but expired unused (a PERM certification is valid for 180 days).' },
      { name: 'Denied', text: 'Denied. Depending on the case, the employer may request review or refile.' },
      { name: 'Withdrawn', text: 'The employer withdrew the case.' },
    ] as StatusHelp[],
    guideButton: 'Check on the DOL site ↗',
    guideOld: 'PERM cases filed before May 31, 2023 are in the old system at plc.doleta.gov.',
    faqTitle: 'Frequently asked questions',
    faq: [
      { q: 'What is a PWD?', a: 'A Prevailing Wage Determination is DOL\'s decision on the minimum wage the employer must pay for the sponsored job. It is the first step of an EB-3 case and must come before recruitment and the PERM filing.' },
      { q: 'What is PERM?', a: 'PERM (Form ETA-9089) is the labor certification. The employer shows it recruited in the U.S. as required and found no qualified U.S. worker. Once PERM is certified, the employer files the I-140 with USCIS.' },
      { q: 'What is the order of EB-3 steps?', a: 'Usually: PWD → U.S. recruitment → PERM → I-140 (USCIS) → wait for your turn in the Visa Bulletin → consular interview or adjustment of status in the U.S. The PERM filing date is usually your Visa Bulletin priority date.' },
      { q: 'What is an audit?', a: 'An audit is when DOL asks the employer for more documents, such as recruitment records. DOL does not publish average times for audited cases because they are few, but they usually take much longer.' },
      { q: 'Why is this only an average?', a: 'DOL publishes only average processing days and the month it is working on. Each case can be faster or slower. The estimate here is a range to plan around, not a promise.' },
    ] as Faq[],
    ctaTitle: 'Want someone to follow your EB-3 case?',
    ctaBody: 'Message MannaOS to get the steps and waiting times explained for your situation.',
    ctaMessenger: 'Message on Messenger',
    ctaEb3: 'About EB-3',
    disclaimer: 'MannaOS is not a law firm and does not give legal advice. Numbers come from the U.S. Department of Labor\'s public site; estimates are for reference only. Legal filings are handled by licensed U.S. immigration attorneys.',
  },
} satisfies Record<Locale, unknown>;

const LABELS: Record<Estimate['kind'], Record<Locale, string>> = {
  expected: { vi: 'Dự kiến', en: 'Expected' },
  in_window: { vi: 'Đang trong khoảng thường có kết quả', en: 'Within the usual window' },
  past_average: { vi: 'Đã quá thời gian trung bình', en: 'Past the average' },
  in_process: { vi: 'Đang tới lượt', en: 'In process now' },
  not_published: { vi: 'DOL không công bố số này', en: 'Not published by DOL' },
  too_old: { vi: 'Hồ sơ hệ thống cũ', en: 'Old system case' },
};

/** Label, month range (null when there is none) and one "why" line for an estimate. */
export function estimateSentence(e: Estimate, input: EstimateInput, locale: Locale): { label: string; range: string | null; why: string } {
  const m = (ym: string) => monthLabel(ym, locale);
  const label = LABELS[e.kind][locale];
  const vi = locale === 'vi';
  const filed = m(input.filed);
  switch (e.kind) {
    case 'too_old':
      return { label, range: null, why: vi
        ? 'Hồ sơ PERM nộp trước 31/5/2023 nằm trong hệ thống cũ, tra ở plc.doleta.gov.'
        : 'PERM cases filed before May 31, 2023 are in the old system: check plc.doleta.gov.' };
    case 'not_published':
      return { label, range: null, why: vi
        ? 'DOL không công bố tháng đang xét cho lựa chọn bạn chọn, nên không ước tính được.'
        : 'DOL does not publish a working month for this choice, so there is no estimate.' };
    case 'in_process':
      return { label, range: null, why: vi
        ? `DOL đang xử lý hồ sơ nộp ${m(e.processing)} trở về trước. Nếu chưa nhận PWD, hãy tra trạng thái trên FLAG.`
        : `DOL is working on requests filed in ${m(e.processing)} and earlier. If you have no PWD yet, check the status on FLAG.` };
    case 'past_average':
      return { label, range: `${m(e.from)} – ${m(e.to)}`, why: vi
        ? `Theo số trung bình, hồ sơ nộp ${filed} thường đã có kết quả. Nếu chưa nhận được, hãy tra trạng thái trên FLAG — hồ sơ có thể đang bị Audit (DOL yêu cầu nộp thêm giấy tờ). ${CAVEAT.vi}`
        : `On average, cases filed in ${filed} have been decided by now. If yours has not, check the status on FLAG — it may be in Audit (DOL asked for more documents). ${CAVEAT.en}` };
    case 'in_window':
      return { label, range: `${m(e.from)} – ${m(e.to)}`, why: vi
        ? `Hồ sơ nộp ${filed} thường có kết quả trong khoảng này, tức là từ giờ tới ${m(e.to)}. ${CAVEAT.vi}`
        : `Cases filed in ${filed} are usually decided in this window, so any time until ${m(e.to)}. ${CAVEAT.en}` };
    case 'expected': {
      const pwd = input.step === 'pwd';
      const lead = e.future
        ? (vi ? `Nếu nộp vào ${filed}, ` : `If filed in ${filed}, `)
        : (vi ? `Hồ sơ nộp ${filed} ` : `A case filed in ${filed} `);
      const rest = vi
        ? `${e.future ? 'hồ sơ ' : ''}dự kiến có kết quả trong khoảng này${pwd ? ', giả định DOL giữ tốc độ như hiện tại' : ''}.`
        : `${e.future ? 'it ' : ''}should be decided in this window${pwd ? ', assuming DOL keeps its current pace' : ''}.`;
      return { label, range: `${m(e.from)} – ${m(e.to)}`, why: `${lead}${rest} ${CAVEAT[locale]}` };
    }
  }
}

/** Up to 3 plain sentences for "Changes this month": the PERM 30-day average and the PERM PWD month. */
export function changeSentences(changes: DolChange[], locale: Locale): string[] {
  const out: string[] = [];
  for (const c of changes) {
    if (c.from === null || c.to === null) continue;
    if (c.key === 'perm.d30' && typeof c.from === 'number' && typeof c.to === 'number') {
      const n = Math.abs(c.to - c.from);
      out.push(locale === 'vi'
        ? `PERM ${c.to < c.from ? 'nhanh' : 'chậm'} hơn ${n} ngày so với tháng trước (trung bình 30 ngày: ${c.from} → ${c.to} ngày).`
        : `PERM is ${n} days ${c.to < c.from ? 'faster' : 'slower'} than last month (30-day average: ${c.from} → ${c.to} days).`);
    } else if (c.key === 'pwd.PERM.oews' && typeof c.from === 'string' && typeof c.to === 'string') {
      out.push(locale === 'vi'
        ? `PWD loại PERM ${c.to > c.from ? 'tiến từ' : 'lùi từ'} ${monthLabel(c.from, 'vi')} sang ${monthLabel(c.to, 'vi')}.`
        : `PWD for PERM moved ${c.to > c.from ? 'forward' : 'back'} from ${monthLabel(c.from, 'en')} to ${monthLabel(c.to, 'en')}.`);
    }
  }
  return out.slice(0, 3);
}
