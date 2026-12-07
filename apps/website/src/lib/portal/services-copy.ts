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
  },
};
