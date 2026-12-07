import type { PortalLocale } from './copy';
import type { ActivityLineCopy, SendFailure } from './messages';

export interface MessagesCopy {
  nav: string;
  title: string;
  intro: string;
  tabsLabel: string;
  tabConversation: string;
  tabActivity: string;
  unreadLabel: (n: number) => string;
  manna: string;
  staffName: (name: string) => string;
  conversationLabel: string;
  seen: string;
  loading: string;
  empty: string;
  loadError: string;
  retry: string;
  loadOlder: string;
  loadingOlder: string;
  composerLabel: string;
  placeholder: string;
  send: string;
  sending: string;
  charsLeft: (n: number) => string;
  docsHint: string;
  docsLink: string;
  closed: string;
  errors: Record<SendFailure | 'empty' | 'tooLong', string>;
  activity: ActivityLineCopy & {
    label: string;
    loading: string;
    empty: string;
    loadError: string;
    showMore: string;
    seeAll: string;
    open: string;
  };
}

const en: MessagesCopy = {
  nav: 'Messages',
  title: 'Messages',
  intro: 'Write to the Manna team about your case. Replies appear here.',
  tabsLabel: 'Messages tabs',
  tabConversation: 'Conversation',
  tabActivity: 'Activity',
  unreadLabel: (n) => `${n} unread`,
  manna: 'Manna',
  staffName: (name) => `${name} · Manna`,
  conversationLabel: 'Conversation with Manna',
  seen: 'Seen',
  loading: 'Loading messages…',
  empty: 'Have a question? Message Manna here.',
  loadError: 'Could not load your messages.',
  retry: 'Try again',
  loadOlder: 'Load older messages',
  loadingOlder: 'Loading…',
  composerLabel: 'Your message',
  placeholder: 'Write your message…',
  send: 'Send',
  sending: 'Sending…',
  charsLeft: (n) => `${n} characters left`,
  docsHint: 'Need to send a document?',
  docsLink: 'Go to Documents',
  closed: 'This case has been closed. You can still read past messages, but new ones cannot be sent here.',
  errors: {
    empty: 'Write a message first.',
    tooLong: 'Please keep it under 4,000 characters.',
    closed: 'This case is closed, so the message was not sent.',
    rate: 'You have sent many messages in the last hour. Please wait a little and try again.',
    invalid: 'This message could not be sent. Check it and try again.',
    failed: 'Your message was not sent. Please try again.',
  },
  activity: {
    label: 'Case activity',
    loading: 'Loading updates…',
    empty: 'No updates yet.',
    loadError: 'Could not load updates.',
    showMore: 'Show more',
    seeAll: 'See all',
    open: 'View',
    stage: (label) => `Case status updated to ${label}`,
    note: 'Update from Manna',
    milestone: (label) => `${label}: update from Manna`,
    documentRequested: (title) => `Manna asked for: ${title}`,
    documentShared: (title) => `Manna sent you: ${title}`,
    documentUploaded: (title) => `You uploaded: ${title}`,
    documentApproved: (title) => `${title} approved`,
    documentActionRequired: (title) => `${title} needs changes`,
    familyResolved: (name) => `Manna updated the details for ${name}`,
    message: 'Manna sent you a message',
  },
};

const vi: MessagesCopy = {
  nav: 'Tin nhắn',
  title: 'Tin nhắn',
  intro: 'Nhắn cho đội ngũ Manna về hồ sơ của bạn. Câu trả lời sẽ hiện ở đây.',
  tabsLabel: 'Các mục của Tin nhắn',
  tabConversation: 'Trò chuyện',
  tabActivity: 'Hoạt động',
  unreadLabel: (n) => `${n} tin chưa đọc`,
  manna: 'Manna',
  staffName: (name) => `${name} · Manna`,
  conversationLabel: 'Trò chuyện với Manna',
  seen: 'Đã xem',
  loading: 'Đang tải tin nhắn…',
  empty: 'Bạn có câu hỏi? Nhắn cho Manna tại đây.',
  loadError: 'Chưa tải được tin nhắn.',
  retry: 'Thử lại',
  loadOlder: 'Xem tin nhắn cũ hơn',
  loadingOlder: 'Đang tải…',
  composerLabel: 'Tin nhắn của bạn',
  placeholder: 'Viết tin nhắn…',
  send: 'Gửi',
  sending: 'Đang gửi…',
  charsLeft: (n) => `Còn ${n} ký tự`,
  docsHint: 'Cần gửi giấy tờ?',
  docsLink: 'Vào trang Giấy tờ',
  closed: 'Hồ sơ này đã đóng. Bạn vẫn xem được tin nhắn cũ nhưng không gửi tin mới ở đây được nữa.',
  errors: {
    empty: 'Bạn hãy viết tin nhắn trước nhé.',
    tooLong: 'Bạn viết ngắn hơn 4.000 ký tự nhé.',
    closed: 'Hồ sơ đã đóng nên tin nhắn chưa được gửi.',
    rate: 'Bạn đã gửi nhiều tin trong một giờ qua. Bạn chờ một chút rồi gửi lại nhé.',
    invalid: 'Chưa gửi được tin nhắn này. Bạn kiểm tra lại rồi thử lại nhé.',
    failed: 'Tin nhắn chưa được gửi. Bạn thử lại nhé.',
  },
  activity: {
    label: 'Hoạt động của hồ sơ',
    loading: 'Đang tải cập nhật…',
    empty: 'Chưa có cập nhật nào.',
    loadError: 'Chưa tải được cập nhật.',
    showMore: 'Xem thêm',
    seeAll: 'Xem tất cả',
    open: 'Xem',
    stage: (label) => `Hồ sơ chuyển sang: ${label}`,
    note: 'Cập nhật từ Manna',
    milestone: (label) => `${label}: cập nhật từ Manna`,
    documentRequested: (title) => `Manna cần bạn gửi: ${title}`,
    documentShared: (title) => `Manna đã gửi cho bạn: ${title}`,
    documentUploaded: (title) => `Bạn đã tải lên: ${title}`,
    documentApproved: (title) => `${title} đã được duyệt`,
    documentActionRequired: (title) => `${title} cần sửa`,
    familyResolved: (name) => `Manna đã cập nhật thông tin của ${name}`,
    message: 'Manna đã gửi cho bạn một tin nhắn',
  },
};

export const MESSAGES_COPY: Record<PortalLocale, MessagesCopy> = { en, vi };
