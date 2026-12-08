import type { CaseStatus, Eb3Stage, JobStatus, ServiceKey, StepStatus } from './types';
import { EB3_PORTAL_COPY, type Eb3PortalCopy } from './eb3-copy';
import { DOCUMENTS_COPY, type DocumentsCopy } from './documents-copy';
import { FAMILY_COPY, type FamilyCopy } from './family-copy';
import { MESSAGES_COPY, type MessagesCopy } from './messages-copy';
import { PROFILE_COPY, type ProfileCopy } from './profile-copy';
import { SERVICES_PAGE_COPY, type ServicesPageCopy } from './services-copy';

export type PortalLocale = 'vi' | 'en';

export function toPortalLocale(raw: string | undefined): PortalLocale {
  return raw === 'en' ? 'en' : 'vi';
}

export interface PortalCopy {
  title: string;
  hello: (name: string) => string;
  todos: string;
  services: string;
  completed: string;
  empty: string;
  emptyHelp: string;
  ambiguous: string;
  contact: string;
  loadError: string;
  retry: string;
  suggestions: string;
  learnMore: string;
  book: string;
  texasOnly: string;
  progress: (done: number, total: number) => string;
  priorityDate: string;
  employer: string;
  position: string;
  updates: string;
  movedTo: (stage: string) => string;
  receipt: string;
  uscisStatus: string;
  lastChecked: string;
  notYet: string;
  caseTitle: (type: string) => string;
  claim: { working: string; expired: string; mismatch: string; invalid: string; alreadyLinked: string; toPortal: string };
  jobStatus: Record<JobStatus, string>;
  stepStatus: Record<StepStatus, string>;
  caseStatus: Record<CaseStatus, string>;
  eb3Stage: Record<Eb3Stage, string>;
  service: Record<ServiceKey, { name: string; line: string }>;
  eb3Portal: Eb3PortalCopy;
  documents: DocumentsCopy;
  family: FamilyCopy;
  messages: MessagesCopy;
  profile: ProfileCopy;
  servicesPage: ServicesPageCopy;
}

const vi: Omit<PortalCopy, 'eb3Portal' | 'documents' | 'family' | 'messages' | 'profile' | 'servicesPage'> = {
  title: 'Hồ sơ của tôi',
  hello: (name) => `Xin chào ${name}`,
  todos: 'Việc của bạn',
  services: 'Hồ sơ của bạn',
  completed: 'Đã hoàn tất',
  empty: 'Chưa có hồ sơ nào gắn với tài khoản này.',
  emptyHelp: 'Nếu bạn đang dùng dịch vụ của Manna, hãy liên hệ để được kết nối hồ sơ.',
  ambiguous: 'Liên hệ Manna để kết nối hồ sơ của bạn.',
  contact: 'Liên hệ Manna',
  loadError: 'Không tải được hồ sơ.',
  retry: 'Thử lại',
  suggestions: 'Dịch vụ khác bạn có thể cần',
  learnMore: 'Xem thêm',
  book: 'Đặt lịch',
  texasOnly: 'Chỉ ở Texas',
  progress: (d, t) => `${d}/${t} bước`,
  priorityDate: 'Priority date',
  employer: 'Chủ lao động',
  position: 'Vị trí',
  updates: 'Cập nhật',
  movedTo: (s) => `Chuyển sang: ${s}`,
  receipt: 'Số receipt',
  uscisStatus: 'Trạng thái USCIS',
  lastChecked: 'Kiểm tra lần cuối',
  notYet: 'Chưa có',
  caseTitle: (t) => `Hồ sơ di trú ${t.toUpperCase()}`,
  claim: {
    working: 'Đang kết nối hồ sơ…',
    expired: 'Link này đã hết hạn. Hãy liên hệ Manna hoặc nhờ gửi lời mời mới.',
    mismatch: 'Hãy đăng nhập bằng email đã nhận lời mời.',
    invalid: 'Link này không hợp lệ.',
    alreadyLinked: 'Hồ sơ này đã được kết nối với tài khoản khác. Hãy liên hệ Manna.',
    toPortal: 'Về trang hồ sơ',
  },
  jobStatus: { open: 'Đang chuẩn bị', in_progress: 'Đang thực hiện', complete: 'Hoàn tất' },
  stepStatus: { todo: 'Chưa làm', in_progress: 'Đang làm', waiting_client: 'Đang chờ bạn', done: 'Xong', skipped: 'Bỏ qua' },
  caseStatus: {
    documents_pending: 'Đang chờ giấy tờ', ready_to_file: 'Sẵn sàng nộp', submitted: 'Đã nộp',
    receipt_received: 'Đã có biên nhận', in_progress: 'USCIS đang xét', rfe_issued: 'Cần bổ sung (RFE)',
    approved: 'Được chấp thuận', denied: 'Bị từ chối',
  },
  eb3Stage: {
    screening: 'Sàng lọc hồ sơ', contract: 'Đã ký hợp đồng', employer_match: 'Đã có chủ lao động',
    perm_pending: 'Đang chuẩn bị nộp PERM', perm_filed: 'Đã nộp PERM', perm_approved: 'PERM được duyệt', i140_filed: 'Đã nộp I-140',
    i140_approved: 'I-140 được duyệt', waiting_pd: 'Chờ đến priority date', nvc: 'NVC đã tạo hồ sơ',
    ds260_submitted: 'Đã nộp DS-260', dq: 'Hồ sơ đủ điều kiện (DQ)', interview_scheduled: 'Đã có lịch phỏng vấn',
    consular_interview: 'Đã phỏng vấn lãnh sự', visa_issued: 'Đã cấp visa', entered_us: 'Đã nhập cảnh Mỹ',
    i485_filed: 'Đã nộp I-485', biometrics_interview: 'Lấy dấu vân tay / phỏng vấn (nếu có yêu cầu)', green_card: 'Có thẻ xanh',
    on_hold: 'Tạm dừng', cancelled: 'Đã hủy',
  },
  service: {
    immigration: { name: 'Di trú', line: 'Thẻ xanh, quốc tịch, giấy phép lao động, bảo lãnh gia đình.' },
    tax: { name: 'Thuế', line: 'Khai thuế cá nhân và doanh nghiệp, ITIN, sổ sách quanh năm.' },
    insurance: { name: 'Bảo hiểm', line: 'Bảo hiểm sức khỏe, Medicare, xe và nhân thọ.' },
    ai: { name: 'AI & tự động hóa', line: 'Website và công cụ AI giúp doanh nghiệp chạy gọn hơn.' },
    business: { name: 'Thành lập doanh nghiệp', line: 'LLC, EIN, tài khoản ngân hàng doanh nghiệp.' },
    'personal-documents': { name: 'Giấy tờ cá nhân', line: 'Dịch thuật, công chứng và các giấy tờ cá nhân khác.' },
  },
};

const en: Omit<PortalCopy, 'eb3Portal' | 'documents' | 'family' | 'messages' | 'profile' | 'servicesPage'> = {
  title: 'My portal',
  hello: (name) => `Hello ${name}`,
  todos: 'Your to-dos',
  services: 'Your services',
  completed: 'Completed',
  empty: 'No file is connected to this account yet.',
  emptyHelp: 'If you are working with Manna, contact us to connect your file.',
  ambiguous: 'Contact Manna to connect your file.',
  contact: 'Contact Manna',
  loadError: "We couldn't load your file.",
  retry: 'Try again',
  suggestions: 'Other services you may need',
  learnMore: 'Learn more',
  book: 'Book',
  texasOnly: 'Texas only',
  progress: (d, t) => `${d}/${t} steps`,
  priorityDate: 'Priority date',
  employer: 'Employer',
  position: 'Position',
  updates: 'Updates',
  movedTo: (s) => `Moved to: ${s}`,
  receipt: 'Receipt #',
  uscisStatus: 'USCIS status',
  lastChecked: 'Last checked',
  notYet: 'Not yet',
  caseTitle: (t) => `Immigration case ${t.toUpperCase()}`,
  claim: {
    working: 'Connecting your file…',
    expired: 'This link has expired. Contact Manna or ask for a new invite.',
    mismatch: 'Sign in with the email this invite was sent to.',
    invalid: "This link isn't valid.",
    alreadyLinked: 'This file is connected to another account. Contact Manna.',
    toPortal: 'Go to my portal',
  },
  jobStatus: { open: 'Getting started', in_progress: 'In progress', complete: 'Complete' },
  stepStatus: { todo: 'To do', in_progress: 'In progress', waiting_client: 'Waiting on you', done: 'Done', skipped: 'Skipped' },
  caseStatus: {
    documents_pending: 'Documents pending', ready_to_file: 'Ready to file', submitted: 'Submitted',
    receipt_received: 'Receipt received', in_progress: 'In review', rfe_issued: 'Action required (RFE)',
    approved: 'Approved', denied: 'Denied',
  },
  eb3Stage: {
    screening: 'Screening', contract: 'Contract signed', employer_match: 'Employer matched',
    perm_pending: 'Pending PERM filing', perm_filed: 'PERM filed', perm_approved: 'PERM approved', i140_filed: 'I-140 filed',
    i140_approved: 'I-140 approved', waiting_pd: 'Waiting for priority date', nvc: 'NVC case created',
    ds260_submitted: 'DS-260 submitted', dq: 'Documentarily qualified (DQ)', interview_scheduled: 'Interview scheduled',
    consular_interview: 'Interview completed', visa_issued: 'Visa issued', entered_us: 'Entered the US',
    i485_filed: 'I-485 filed', biometrics_interview: 'Biometrics & interview (if required)', green_card: 'Green card',
    on_hold: 'On hold', cancelled: 'Cancelled',
  },
  service: {
    immigration: { name: 'Immigration', line: 'Green cards, naturalization, work permits, family petitions.' },
    tax: { name: 'Tax', line: 'Personal and business tax filing, ITIN, year-round bookkeeping.' },
    insurance: { name: 'Insurance', line: 'Health, Medicare, auto and life insurance.' },
    ai: { name: 'AI & automation', line: 'Websites and AI tools that make your business run smoother.' },
    business: { name: 'Business setup', line: 'LLC, EIN and business bank accounts.' },
    'personal-documents': { name: 'Personal documents', line: 'Translations, notarizations and other personal paperwork.' },
  },
};

export const PORTAL_COPY: Record<PortalLocale, PortalCopy> = {
  vi: { ...vi, eb3Portal: EB3_PORTAL_COPY.vi, documents: DOCUMENTS_COPY.vi, family: FAMILY_COPY.vi, messages: MESSAGES_COPY.vi, profile: PROFILE_COPY.vi, servicesPage: SERVICES_PAGE_COPY.vi },
  en: { ...en, eb3Portal: EB3_PORTAL_COPY.en, documents: DOCUMENTS_COPY.en, family: FAMILY_COPY.en, messages: MESSAGES_COPY.en, profile: PROFILE_COPY.en, servicesPage: SERVICES_PAGE_COPY.en },
};
