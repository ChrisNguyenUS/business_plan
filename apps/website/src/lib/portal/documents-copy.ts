import type { PortalLocale } from './copy';
import type { DocumentStatus } from './documents';
import type { UploadFailure } from './document-upload';

export interface DocumentsCopy {
  nav: string;
  title: string;
  intro: string;
  counts: { label: string; toSubmit: string; received: string; underReview: string; approved: string; actionRequired: string };
  tabs: { label: string; toSubmit: string; received: string };
  status: Record<DocumentStatus, string>;
  sentByManna: string;
  required: string;
  optional: string;
  requestedOn: (date: string) => string;
  dueOn: (date: string) => string;
  overdue: (date: string) => string;
  instructions: string;
  fixReason: string;
  upload: string;
  uploadNew: string;
  uploadOther: string;
  emptyAll: string;
  emptyToSubmit: string;
  emptyReceived: string;
  view: string;
  download: string;
  olderVersions: (n: number) => string;
  uploadedOn: (date: string) => string;
  byManna: string;
  byYou: string;
  relation: { principal: string; spouse: string; child: string };
  dialog: {
    title: (doc: string) => string;
    otherTitle: string;
    name: string;
    person: string;
    file: string;
    choose: string;
    drop: string;
    rules: string;
    comment: string;
    submit: string;
    uploading: string;
    cancel: string;
    success: string;
    errors: Record<UploadFailure | 'name' | 'add' | 'nofile', string>;
  };
  openError: string;
  loadError: string;
  retry: string;
  stat: string;
  next: { upload: string; due: (date: string) => string };
  activity: { approved: (title: string, person: string) => string; actionRequired: (title: string, person: string) => string; sent: (title: string) => string };
}

const en: DocumentsCopy = {
  nav: 'Documents',
  title: 'Document Center',
  intro: 'Upload the documents Manna needs and download the ones Manna sends you.',
  counts: { label: 'Document summary', toSubmit: 'To submit', received: 'Received', underReview: 'Under review', approved: 'Approved', actionRequired: 'Action required' },
  tabs: { label: 'Document lists', toSubmit: 'Documents to Submit', received: 'Documents Received' },
  status: {
    required: 'Required',
    uploaded: 'Uploaded',
    under_review: 'Under review',
    approved: 'Approved',
    action_required: 'Action required',
    not_applicable: 'Not applicable',
  },
  sentByManna: 'From Manna',
  required: 'Required',
  optional: 'Optional',
  requestedOn: (date) => `Requested ${date}`,
  dueOn: (date) => `Due ${date}`,
  overdue: (date) => `Overdue since ${date}`,
  instructions: 'Instructions',
  fixReason: 'What to fix',
  upload: 'Upload',
  uploadNew: 'Upload new version',
  uploadOther: 'Upload another document',
  emptyAll: 'Manna has not requested any documents yet.',
  emptyToSubmit: 'Nothing to submit right now.',
  emptyReceived: 'No documents yet.',
  view: 'View',
  download: 'Download',
  olderVersions: (n) => `${n} earlier version${n === 1 ? '' : 's'}`,
  uploadedOn: (date) => `Uploaded ${date}`,
  byManna: 'by Manna',
  byYou: 'by you',
  relation: { principal: 'Main applicant', spouse: 'Spouse', child: 'Child' },
  dialog: {
    title: (doc) => `Upload: ${doc}`,
    otherTitle: 'Upload another document',
    name: 'Document name',
    person: 'For',
    file: 'File',
    choose: 'Choose a file',
    drop: 'or drag it here',
    rules: 'PDF, JPG or PNG · up to 10 MB',
    comment: 'Comment for Manna (optional)',
    submit: 'Upload',
    uploading: 'Uploading…',
    cancel: 'Cancel',
    success: 'Uploaded. Manna will review it.',
    errors: {
      type: 'Only PDF, JPG or PNG files can be uploaded.',
      size: 'This file is larger than 10 MB.',
      empty: 'This file is empty.',
      upload: 'The upload did not go through. Check your connection and try again.',
      record: 'The file was sent but could not be saved. Please try again.',
      name: 'Please name the document.',
      add: 'Could not add the document. Please try again.',
      nofile: 'Choose a file first.',
    },
  },
  openError: 'Could not open the file. Please try again.',
  loadError: 'Could not load your documents.',
  retry: 'Try again',
  stat: 'Documents Received',
  next: { upload: 'Upload', due: (date) => `Due ${date}` },
  activity: {
    approved: (title, person) => `${title} (${person}) approved`,
    actionRequired: (title, person) => `${title} (${person}) needs changes`,
    sent: (title) => `Manna sent: ${title}`,
  },
};

const vi: DocumentsCopy = {
  nav: 'Giấy tờ',
  title: 'Trung tâm giấy tờ',
  intro: 'Tải lên giấy tờ Manna cần và tải về giấy tờ Manna gửi cho bạn.',
  counts: { label: 'Tóm tắt giấy tờ', toSubmit: 'Cần nộp', received: 'Đã nhận', underReview: 'Đang duyệt', approved: 'Đã duyệt', actionRequired: 'Cần làm lại' },
  tabs: { label: 'Danh sách giấy tờ', toSubmit: 'Giấy tờ cần nộp', received: 'Giấy tờ đã nhận' },
  status: {
    required: 'Cần nộp',
    uploaded: 'Đã tải lên',
    under_review: 'Đang duyệt',
    approved: 'Đã duyệt',
    action_required: 'Cần làm lại',
    not_applicable: 'Không áp dụng',
  },
  sentByManna: 'Manna gửi',
  required: 'Bắt buộc',
  optional: 'Không bắt buộc',
  requestedOn: (date) => `Yêu cầu ngày ${date}`,
  dueOn: (date) => `Hạn ${date}`,
  overdue: (date) => `Quá hạn từ ${date}`,
  instructions: 'Hướng dẫn',
  fixReason: 'Cần sửa',
  upload: 'Tải lên',
  uploadNew: 'Tải bản mới',
  uploadOther: 'Tải giấy tờ khác',
  emptyAll: 'Manna chưa yêu cầu giấy tờ nào.',
  emptyToSubmit: 'Hiện chưa có giấy tờ cần nộp.',
  emptyReceived: 'Chưa có giấy tờ nào.',
  view: 'Xem',
  download: 'Tải về',
  olderVersions: (n) => `${n} bản trước`,
  uploadedOn: (date) => `Tải lên ngày ${date}`,
  byManna: 'Manna gửi',
  byYou: 'bạn tải lên',
  relation: { principal: 'Đương đơn chính', spouse: 'Vợ/chồng', child: 'Con' },
  dialog: {
    title: (doc) => `Tải lên: ${doc}`,
    otherTitle: 'Tải giấy tờ khác',
    name: 'Tên giấy tờ',
    person: 'Của ai',
    file: 'Tệp',
    choose: 'Chọn tệp',
    drop: 'hoặc kéo tệp vào đây',
    rules: 'PDF, JPG hoặc PNG · tối đa 10 MB',
    comment: 'Ghi chú cho Manna (không bắt buộc)',
    submit: 'Tải lên',
    uploading: 'Đang tải lên…',
    cancel: 'Hủy',
    success: 'Đã tải lên. Manna sẽ xem và duyệt.',
    errors: {
      type: 'Chỉ nhận tệp PDF, JPG hoặc PNG.',
      size: 'Tệp lớn hơn 10 MB.',
      empty: 'Tệp trống.',
      upload: 'Tải lên không thành công. Vui lòng kiểm tra mạng và thử lại.',
      record: 'Tệp đã gửi nhưng chưa lưu được. Vui lòng thử lại.',
      name: 'Vui lòng đặt tên giấy tờ.',
      add: 'Không thêm được giấy tờ. Vui lòng thử lại.',
      nofile: 'Vui lòng chọn tệp trước.',
    },
  },
  openError: 'Không mở được tệp. Vui lòng thử lại.',
  loadError: 'Không tải được giấy tờ.',
  retry: 'Thử lại',
  stat: 'Giấy tờ đã nhận',
  next: { upload: 'Tải lên', due: (date) => `Hạn ${date}` },
  activity: {
    approved: (title, person) => `${title} (${person}) đã được duyệt`,
    actionRequired: (title, person) => `${title} (${person}) cần làm lại`,
    sent: (title) => `Manna gửi: ${title}`,
  },
};

export const DOCUMENTS_COPY: Record<PortalLocale, DocumentsCopy> = { en, vi };
