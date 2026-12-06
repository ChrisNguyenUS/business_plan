import type { PortalLocale } from './copy';
import type { MissingField } from './family';

export interface FamilyCopy {
  nav: string;
  title: string;
  intro: string;
  loadError: string;
  retry: string;
  relation: Record<'principal' | 'spouse' | 'child', string>;
  status: Record<'principal' | 'included' | 'follow_to_join' | 'other', string>;
  complete: string;
  incomplete: string;
  passportExpiring: string;
  passportExpired: string;
  age: (n: number) => string;
  noAge: string;
  fields: {
    firstName: string; middleName: string; lastName: string; dateOfBirth: string; age: string;
    countryOfBirth: string; citizenship: string; passport: string; passportExpiry: string; category: string; note: string;
  };
  notProvided: string;
  passportMasked: (last4: string) => string;
  missing: Record<MissingField, string>;
  stillNeeds: (items: string) => string;
  lastUpdated: (date: string) => string;
  noDependents: string;
  footnote: string;
  requestButton: string;
  requestsTitle: string;
  noRequests: string;
  removedRequestsTitle: string;
  requestStatus: Record<'open' | 'resolved', string>;
  reply: string;
  sentOn: (date: string) => string;
  dialog: {
    title: (name: string) => string; label: string; placeholder: string; send: string; sending: string;
    cancel: string; close: string; sent: string; error: string; tooLong: string; empty: string;
  };
  cancelledNote: string;
}

const en: FamilyCopy = {
  nav: 'Family',
  title: 'Family',
  intro: 'Everyone included in your EB-3 case.',
  loadError: 'We could not load your family details.',
  retry: 'Try again',
  relation: { principal: 'Principal applicant', spouse: 'Spouse', child: 'Child' },
  status: { principal: 'Principal applicant', included: 'Included', follow_to_join: 'Follow-to-join', other: 'Other' },
  complete: 'Complete',
  incomplete: 'Incomplete',
  passportExpiring: 'Passport expiring',
  passportExpired: 'Passport expired',
  age: (n) => `${n} ${n === 1 ? 'year' : 'years'} old`,
  noAge: '—',
  fields: {
    firstName: 'First name', middleName: 'Middle name', lastName: 'Last name', dateOfBirth: 'Date of birth', age: 'Age',
    countryOfBirth: 'Country of birth', citizenship: 'Citizenship', passport: 'Passport number', passportExpiry: 'Passport expiry',
    category: 'Applicant category', note: 'Note from Manna',
  },
  notProvided: 'Not provided',
  passportMasked: (last4) => `••••${last4}`,
  missing: {
    first_name: 'first name', last_name: 'last name', date_of_birth: 'date of birth',
    citizenship_country: 'citizenship', passport_number: 'passport number', passport_expires_on: 'a valid passport expiry date',
  },
  stillNeeds: (items) => `Manna still needs: ${items}`,
  lastUpdated: (date) => `Last updated ${date}`,
  noDependents: 'No family members are listed on your case. If someone is missing, request a correction.',
  footnote: 'Legal identity details can only be changed by Manna. Age is calculated from date of birth.',
  requestButton: 'Request a correction',
  requestsTitle: 'Your correction requests',
  removedRequestsTitle: 'Requests about people no longer listed',
  noRequests: 'You have not sent any correction requests for this person.',
  requestStatus: { open: 'Waiting', resolved: 'Handled' },
  reply: 'Manna replied',
  sentOn: (date) => `Sent ${date}`,
  dialog: {
    title: (name) => `Request a correction for ${name}`,
    label: 'What should we correct?',
    placeholder: 'For example: the date of birth should be 10 March 1988.',
    send: 'Send',
    sending: 'Sending…',
    cancel: 'Cancel',
    close: 'Close',
    sent: 'Sent. Manna will update your details and reply here.',
    error: 'We could not send your request. Please try again.',
    tooLong: 'Please keep it under 1000 characters.',
    empty: 'Please write what should be corrected.',
  },
  cancelledNote: 'This case is closed, so corrections can no longer be requested here.',
};

const vi: FamilyCopy = {
  nav: 'Gia đình',
  title: 'Gia đình',
  intro: 'Tất cả những người có trong hồ sơ EB-3 của bạn.',
  loadError: 'Chưa tải được thông tin gia đình.',
  retry: 'Thử lại',
  relation: { principal: 'Đương đơn chính', spouse: 'Vợ/chồng', child: 'Con' },
  status: { principal: 'Đương đơn chính', included: 'Đi cùng', follow_to_join: 'Đi sau', other: 'Khác' },
  complete: 'Đủ thông tin',
  incomplete: 'Còn thiếu',
  passportExpiring: 'Hộ chiếu sắp hết hạn',
  passportExpired: 'Hộ chiếu đã hết hạn',
  age: (n) => `${n} tuổi`,
  noAge: '—',
  fields: {
    firstName: 'Tên', middleName: 'Tên đệm', lastName: 'Họ', dateOfBirth: 'Ngày sinh', age: 'Tuổi',
    countryOfBirth: 'Nơi sinh (quốc gia)', citizenship: 'Quốc tịch', passport: 'Số hộ chiếu', passportExpiry: 'Hộ chiếu hết hạn',
    category: 'Diện', note: 'Ghi chú từ Manna',
  },
  notProvided: 'Chưa có',
  passportMasked: (last4) => `••••${last4}`,
  missing: {
    first_name: 'tên', last_name: 'họ', date_of_birth: 'ngày sinh',
    citizenship_country: 'quốc tịch', passport_number: 'số hộ chiếu', passport_expires_on: 'ngày hết hạn hộ chiếu còn hiệu lực',
  },
  stillNeeds: (items) => `Manna còn cần: ${items}`,
  lastUpdated: (date) => `Cập nhật ${date}`,
  noDependents: 'Hồ sơ chưa có người đi kèm nào. Nếu thiếu ai, bạn hãy gửi yêu cầu sửa.',
  footnote: 'Thông tin pháp lý chỉ Manna được sửa. Tuổi được tính từ ngày sinh.',
  requestButton: 'Yêu cầu sửa',
  requestsTitle: 'Yêu cầu sửa bạn đã gửi',
  removedRequestsTitle: 'Yêu cầu về người không còn trong danh sách',
  noRequests: 'Bạn chưa gửi yêu cầu sửa nào cho người này.',
  requestStatus: { open: 'Đang chờ', resolved: 'Đã xử lý' },
  reply: 'Manna trả lời',
  sentOn: (date) => `Gửi ngày ${date}`,
  dialog: {
    title: (name) => `Yêu cầu sửa thông tin của ${name}`,
    label: 'Cần sửa gì?',
    placeholder: 'Ví dụ: ngày sinh đúng là 10/03/1988.',
    send: 'Gửi',
    sending: 'Đang gửi…',
    cancel: 'Huỷ',
    close: 'Đóng',
    sent: 'Đã gửi. Manna sẽ cập nhật và trả lời bạn tại đây.',
    error: 'Chưa gửi được yêu cầu. Bạn thử lại nhé.',
    tooLong: 'Bạn viết ngắn hơn 1000 ký tự nhé.',
    empty: 'Bạn hãy ghi cần sửa gì.',
  },
  cancelledNote: 'Hồ sơ này đã đóng nên không gửi yêu cầu sửa ở đây được nữa.',
};

export const FAMILY_COPY: Record<PortalLocale, FamilyCopy> = { en, vi };
