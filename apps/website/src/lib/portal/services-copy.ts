export interface ServicesPageCopy {
  nav: string;
  title: string;
  empty: string;
  viewDetails: string;
  back: string;
  notFound: string;
  stepsHeading: string;
  noSteps: string;
  yourStep: string;
  noteFromManna: string;
  waitingOnYou: (step: string) => string;
  doneOn: (date: string) => string;
  messagesHeading: string;
  newMessages: (n: number) => string;
  documentsHeading: string;
  docsToSubmit: string;
  docsDone: string;
  docsFromManna: string;
  docsEmpty: string;
  docsLoading: string;
  addDocument: string;
  docsDue: (n: number) => string;
}

export const SERVICES_PAGE_COPY: Record<'vi' | 'en', ServicesPageCopy> = {
  vi: {
    nav: 'Dịch vụ',
    title: 'Dịch vụ',
    empty: 'Bạn chưa có dịch vụ nào khác với Manna.',
    viewDetails: 'Xem chi tiết',
    back: '← Quay lại Dịch vụ',
    notFound: 'Không tìm thấy dịch vụ này.',
    stepsHeading: 'Các bước',
    noSteps: 'Manna chưa thêm bước nào.',
    yourStep: 'Việc của bạn',
    noteFromManna: 'Ghi chú từ Manna',
    waitingOnYou: (step) => `Đang chờ bạn: ${step}`,
    doneOn: (date) => `Xong ngày ${date}`,
    messagesHeading: 'Tin nhắn với Manna',
    newMessages: (n) => `${n} tin nhắn mới`,
    documentsHeading: 'Giấy tờ',
    docsToSubmit: 'Bạn cần nộp',
    docsDone: 'Đã xong',
    docsFromManna: 'Manna gửi bạn',
    docsEmpty: 'Manna chưa yêu cầu giấy tờ nào cho dịch vụ này.',
    docsLoading: 'Đang tải giấy tờ…',
    addDocument: 'Thêm giấy tờ khác',
    docsDue: (n) => `${n} giấy tờ cần nộp`,
  },
  en: {
    nav: 'Services',
    title: 'Services',
    empty: 'You have no other services with Manna yet.',
    viewDetails: 'View details',
    back: '← Back to Services',
    notFound: 'This service was not found.',
    stepsHeading: 'Steps',
    noSteps: 'Manna has not added any steps yet.',
    yourStep: 'Your step',
    noteFromManna: 'Note from Manna',
    waitingOnYou: (step) => `Waiting on you: ${step}`,
    doneOn: (date) => `Done on ${date}`,
    messagesHeading: 'Messages with Manna',
    newMessages: (n) => (n === 1 ? '1 new message' : `${n} new messages`),
    documentsHeading: 'Documents',
    docsToSubmit: 'For you to submit',
    docsDone: 'Done',
    docsFromManna: 'From Manna',
    docsEmpty: 'Manna has not asked for any documents for this service.',
    docsLoading: 'Loading documents…',
    addDocument: 'Add another document',
    docsDue: (n) => (n === 1 ? '1 document to submit' : `${n} documents to submit`),
  },
};
