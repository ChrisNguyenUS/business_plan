import type { PortalLocale } from './copy';
import type { EmploymentRowId, Eb3Stage, InfoRowId, InfoSectionKey, MilestoneStatus, Placeholder, PhaseKey } from './types';

export interface Eb3PortalCopy {
  navLabel: string;
  navOverview: string;
  navCase: string;
  casePicker: string;
  welcome: (name: string) => string;
  intro: string;
  badge: { active: string; hold: string; cancelled: string; completed: string };
  lastUpdated: (date: string) => string;
  eb3Application: string;
  currentStage: string;
  phaseOf: (n: number, total: number) => string;
  milestonesDone: (done: number, total: number) => string;
  phase: Record<PhaseKey, string>;
  banner: { onHold: string; cancelled: string; waitingPd: string };
  stats: { label: string; stage: string; family: string; pending: string };
  next: { title: string; view: string };
  activity: { title: string; empty: string; stage: (label: string) => string; note: string; milestone: (label: string) => string };
  explore: string;
  tabs: { label: string; progress: string; employment: string; info: string };
  status: Record<MilestoneStatus, string>;
  stageText: Record<Eb3Stage, string>;
  mannaNote: string;
  completedOn: (date: string) => string;
  summary: { title: string; caseType: string; caseTypeValue: string; priorityDate: string; permCase: string; i140: string; nvc: string };
  placeholder: Record<Placeholder, string>;
  employment: { title: string; empty: string; rows: Record<EmploymentRowId, string>; unit: { hour: string; year: string }; hours: (hours: number) => string; viewDetails: string };
  info: { title: string; sections: Record<InfoSectionKey, string>; rows: Record<InfoRowId, string>; basisPerm: string };
  notFound: string;
  back: string;
  loading: string;
}

const en: Eb3PortalCopy = {
  navLabel: 'Portal sections',
  navOverview: 'Overview',
  navCase: 'Case Details',
  casePicker: 'Case',
  welcome: (name) => `Welcome back, ${name}`,
  intro: "Here's an overview of your EB-3 application.",
  badge: { active: 'Active Case', hold: 'On Hold', cancelled: 'Cancelled', completed: 'Completed' },
  lastUpdated: (date) => `Last updated: ${date}`,
  eb3Application: 'EB-3 Application',
  currentStage: 'Current Stage',
  phaseOf: (n, total) => `Phase ${n} of ${total}`,
  milestonesDone: (done, total) => `${done} of ${total} milestones completed`,
  phase: { employer_perm: 'Employer & PERM', uscis: 'USCIS / I-140', nvc_consular: 'NVC & Consular Processing', adjustment: 'Adjustment of Status' },
  banner: {
    onHold: 'Your case is on hold. Manna will contact you with next steps.',
    cancelled: 'This case has been closed.',
    waitingPd: 'Your I-140 is approved. We are waiting for your Priority Date to become current before the next step.',
  },
  stats: { label: 'Key statistics', stage: 'Current Stage', family: 'Family Members', pending: 'Pending Actions' },
  next: { title: 'Action Required', view: 'View details' },
  activity: {
    title: 'Recent Activity',
    empty: 'No recent updates.',
    stage: (label) => `Case status updated to ${label}`,
    note: 'Update from Manna',
    milestone: (label) => `${label}: note from Manna`,
  },
  explore: 'Explore Other Manna Services',
  tabs: { label: 'Case Details sections', progress: 'Progress Tracker', employment: 'Employment', info: 'Case Information' },
  status: {
    completed: 'Completed', current: 'In Progress', upcoming: 'Not Started', waiting_government: 'Waiting for Government',
    action_required: 'Action Required', on_hold: 'On Hold', not_applicable: 'Not Applicable',
  },
  stageText: {
    screening: 'We review your information and check whether the EB-3 path fits.',
    contract: 'Your service agreement with Manna is signed.',
    employer_match: 'A sponsoring employer has been matched to your case.',
    perm_filed: 'The PERM labor certification application has been submitted to the Department of Labor.',
    perm_approved: 'The Department of Labor has certified your PERM application.',
    i140_filed: 'Form I-140 has been filed with USCIS.',
    i140_approved: 'USCIS has approved your I-140 petition.',
    waiting_pd: 'Your I-140 is approved. We are waiting for your Priority Date to become current.',
    nvc: 'The National Visa Center has created your case.',
    ds260_submitted: 'Your DS-260 and civil documents have been submitted.',
    dq: 'Your case is documentarily qualified and ready for an interview date.',
    interview_scheduled: 'Your consular interview has been scheduled.',
    consular_interview: 'Your consular interview is complete.',
    visa_issued: 'Your immigrant visa has been issued.',
    entered_us: 'You have entered the United States.',
    i485_filed: 'Form I-485 has been filed with USCIS.',
    biometrics_interview: 'Biometrics appointment, and an interview if USCIS requires one.',
    green_card: 'Your green card has been issued.',
    on_hold: 'Your case is on hold. Manna will contact you with next steps.',
    cancelled: 'This case has been closed.',
  },
  mannaNote: 'Note from Manna',
  completedOn: (date) => `Completed ${date}`,
  summary: { title: 'Case Summary', caseType: 'Case Type', caseTypeValue: 'EB-3', priorityDate: 'Priority Date', permCase: 'PERM Case #', i140: 'I-140 Receipt #', nvc: 'NVC Case #' },
  placeholder: { notYetFiled: 'Not Yet Filed', notYetAssigned: 'Not Yet Assigned', pending: 'Pending', awaitingApproval: 'Awaiting Approval', notYetEstablished: 'Not Yet Established' },
  employment: {
    title: 'Employment Information',
    empty: 'Your employer and job details are not available yet.',
    rows: {
      jobTitle: 'Job Title', employer: 'Employer', address: 'Employer Address', workLocation: 'Work Location', wage: 'Wage',
      schedule: 'Work Schedule', soc: 'SOC Code', matched: 'Employer Matched', description: 'Job Description',
    },
    unit: { hour: 'hour', year: 'year' },
    hours: (hours) => `${hours} hours/week`,
    viewDetails: 'View details',
  },
  info: {
    title: 'Immigration Case Information',
    sections: { perm: 'DOL / PERM', priority: 'Priority Date', uscis: 'USCIS / I-140', nvc: 'NVC', consular: 'Consular Processing' },
    rows: {
      permCaseNumber: 'PERM Case Number', etaFiled: 'ETA-9089 Filing Date', permStatus: 'PERM Status', permCertified: 'Certification Date',
      permExpires: 'PERM Expiration Date', priorityDate: 'Priority Date', priorityBasis: 'Basis', i140Receipt: 'I-140 Receipt Number',
      i140Filed: 'I-140 Filing Date', i140Approved: 'I-140 Approval Date', uscisStatus: 'USCIS Status', i140Notice: 'Notice Date',
      i485Receipt: 'I-485 Receipt Number', nvcCaseNumber: 'NVC Case Number', nvcCreated: 'NVC Case Creation Date', nvcInvoice: 'Invoice ID',
      ds260Status: 'DS-260 Status', dqDate: 'Documentarily Qualified Date', embassy: 'Embassy / Consulate', interviewDate: 'Interview Date',
      interviewStatus: 'Interview Status', visaIssued: 'Visa Issuance Date',
    },
    basisPerm: 'Established by PERM filing date',
  },
  notFound: 'We could not find an EB-3 case for this account.',
  back: 'Back to overview',
  loading: 'Loading',
};

const vi: Eb3PortalCopy = {
  navLabel: 'Các mục của portal',
  navOverview: 'Tổng quan',
  navCase: 'Chi tiết hồ sơ',
  casePicker: 'Hồ sơ',
  welcome: (name) => `Chào mừng trở lại, ${name}`,
  intro: 'Đây là tổng quan hồ sơ EB-3 của bạn.',
  badge: { active: 'Đang xử lý', hold: 'Tạm dừng', cancelled: 'Đã hủy', completed: 'Hoàn tất' },
  lastUpdated: (date) => `Cập nhật lần cuối: ${date}`,
  eb3Application: 'Hồ sơ EB-3',
  currentStage: 'Giai đoạn hiện tại',
  phaseOf: (n, total) => `Chặng ${n}/${total}`,
  milestonesDone: (done, total) => `Đã xong ${done}/${total} mốc`,
  phase: { employer_perm: 'Chủ lao động & PERM', uscis: 'USCIS / I-140', nvc_consular: 'NVC & Phỏng vấn lãnh sự', adjustment: 'Điều chỉnh tình trạng' },
  banner: {
    onHold: 'Hồ sơ của bạn đang tạm dừng. Manna sẽ liên hệ để báo bước tiếp theo.',
    cancelled: 'Hồ sơ này đã đóng.',
    waitingPd: 'I-140 của bạn đã được duyệt. Chúng tôi đang chờ đến lượt Priority Date trước khi sang bước tiếp theo.',
  },
  stats: { label: 'Số liệu chính', stage: 'Giai đoạn hiện tại', family: 'Thành viên gia đình', pending: 'Việc cần làm' },
  next: { title: 'Cần bạn hành động', view: 'Xem chi tiết' },
  activity: {
    title: 'Hoạt động gần đây',
    empty: 'Chưa có cập nhật nào.',
    stage: (label) => `Hồ sơ chuyển sang: ${label}`,
    note: 'Cập nhật từ Manna',
    milestone: (label) => `${label}: ghi chú từ Manna`,
  },
  explore: 'Khám phá dịch vụ khác của Manna',
  tabs: { label: 'Các mục của Chi tiết hồ sơ', progress: 'Tiến độ', employment: 'Việc làm', info: 'Thông tin hồ sơ' },
  status: {
    completed: 'Hoàn tất', current: 'Đang thực hiện', upcoming: 'Chưa bắt đầu', waiting_government: 'Chờ cơ quan chính phủ',
    action_required: 'Cần hành động', on_hold: 'Tạm dừng', not_applicable: 'Không áp dụng',
  },
  stageText: {
    screening: 'Chúng tôi xem lại thông tin của bạn và xem diện EB-3 có phù hợp không.',
    contract: 'Hợp đồng dịch vụ với Manna đã được ký.',
    employer_match: 'Đã tìm được chủ lao động bảo lãnh cho hồ sơ của bạn.',
    perm_filed: 'Hồ sơ xin chứng nhận lao động PERM đã được nộp cho Bộ Lao động (DOL).',
    perm_approved: 'Bộ Lao động đã chứng nhận hồ sơ PERM của bạn.',
    i140_filed: 'Đơn I-140 đã được nộp cho USCIS.',
    i140_approved: 'USCIS đã chấp thuận đơn I-140 của bạn.',
    waiting_pd: 'I-140 đã được duyệt. Chúng tôi đang chờ Priority Date của bạn đến lượt.',
    nvc: 'Trung tâm Visa Quốc gia (NVC) đã tạo hồ sơ của bạn.',
    ds260_submitted: 'DS-260 và giấy tờ dân sự của bạn đã được nộp.',
    dq: 'Hồ sơ của bạn đã đủ giấy tờ và chờ xếp lịch phỏng vấn.',
    interview_scheduled: 'Lịch phỏng vấn tại lãnh sự quán đã được xếp.',
    consular_interview: 'Bạn đã hoàn tất phỏng vấn tại lãnh sự quán.',
    visa_issued: 'Visa định cư của bạn đã được cấp.',
    entered_us: 'Bạn đã nhập cảnh Hoa Kỳ.',
    i485_filed: 'Đơn I-485 đã được nộp cho USCIS.',
    biometrics_interview: 'Lịch lấy sinh trắc học, và phỏng vấn nếu USCIS yêu cầu.',
    green_card: 'Thẻ xanh của bạn đã được cấp.',
    on_hold: 'Hồ sơ của bạn đang tạm dừng. Manna sẽ liên hệ để báo bước tiếp theo.',
    cancelled: 'Hồ sơ này đã đóng.',
  },
  mannaNote: 'Ghi chú từ Manna',
  completedOn: (date) => `Hoàn tất ${date}`,
  summary: { title: 'Tóm tắt hồ sơ', caseType: 'Loại hồ sơ', caseTypeValue: 'EB-3', priorityDate: 'Priority Date', permCase: 'Số PERM', i140: 'Số biên nhận I-140', nvc: 'Số hồ sơ NVC' },
  placeholder: { notYetFiled: 'Chưa nộp', notYetAssigned: 'Chưa có số', pending: 'Đang chờ', awaitingApproval: 'Chờ duyệt', notYetEstablished: 'Chưa xác lập' },
  employment: {
    title: 'Thông tin việc làm',
    empty: 'Thông tin chủ lao động và công việc chưa có.',
    rows: {
      jobTitle: 'Chức danh', employer: 'Chủ lao động', address: 'Địa chỉ chủ lao động', workLocation: 'Nơi làm việc', wage: 'Mức lương',
      schedule: 'Lịch làm việc', soc: 'Mã SOC', matched: 'Đã có chủ lao động', description: 'Mô tả công việc',
    },
    unit: { hour: 'giờ', year: 'năm' },
    hours: (hours) => `${hours} giờ/tuần`,
    viewDetails: 'Xem chi tiết',
  },
  info: {
    title: 'Thông tin hồ sơ di trú',
    sections: { perm: 'DOL / PERM', priority: 'Priority Date', uscis: 'USCIS / I-140', nvc: 'NVC', consular: 'Lãnh sự quán' },
    rows: {
      permCaseNumber: 'Số hồ sơ PERM', etaFiled: 'Ngày nộp ETA-9089', permStatus: 'Trạng thái PERM', permCertified: 'Ngày được chứng nhận',
      permExpires: 'Ngày hết hạn PERM', priorityDate: 'Priority Date', priorityBasis: 'Cơ sở', i140Receipt: 'Số biên nhận I-140',
      i140Filed: 'Ngày nộp I-140', i140Approved: 'Ngày duyệt I-140', uscisStatus: 'Trạng thái USCIS', i140Notice: 'Ngày thông báo',
      i485Receipt: 'Số biên nhận I-485', nvcCaseNumber: 'Số hồ sơ NVC', nvcCreated: 'Ngày NVC tạo hồ sơ', nvcInvoice: 'Mã hóa đơn',
      ds260Status: 'Trạng thái DS-260', dqDate: 'Ngày đủ điều kiện (DQ)', embassy: 'Đại sứ quán / Lãnh sự quán', interviewDate: 'Ngày phỏng vấn',
      interviewStatus: 'Trạng thái phỏng vấn', visaIssued: 'Ngày cấp visa',
    },
    basisPerm: 'Xác lập theo ngày nộp PERM',
  },
  notFound: 'Không tìm thấy hồ sơ EB-3 nào cho tài khoản này.',
  back: 'Về trang tổng quan',
  loading: 'Đang tải',
};

export const EB3_PORTAL_COPY: Record<PortalLocale, Eb3PortalCopy> = { vi, en };
