export interface ProfileCopy {
  nav: string;
  title: string;
  notSetUp: string;
  contactTitle: string;
  nameLabel: string;
  emailLabel: string;
  phoneLabel: string;
  none: string;
  requestChange: string;
  requestLabel: string;
  requestSend: string;
  requestSending: string;
  cancel: string;
  requestSent: string;
  openMessages: string;
  contactManna: string;
  requestEmpty: string;
  requestTooLong: string;
  requestBody: (kind: 'name' | 'email', text: string) => string;
  edit: string;
  save: string;
  saving: string;
  saved: string;
  phoneInvalid: string;
  phoneFailed: string;
  languageTitle: string;
  languageHelp: string;
  languageNames: { vi: string; en: string };
  languageFailed: string;
  securityTitle: string;
  signInEmail: string;
  signInMethod: string;
  methodGoogle: string;
  methodPassword: string;
  sendReset: string;
  sendingReset: string;
  resetSent: string;
  resetFailed: string;
  googleNote: string;
  signOut: string;
}

export const PROFILE_COPY: Record<'vi' | 'en', ProfileCopy> = {
  vi: {
    nav: 'Thông tin của tôi',
    title: 'Thông tin của tôi',
    notSetUp: 'Thông tin của bạn chưa được tạo. Vui lòng liên hệ Manna.',
    contactTitle: 'Thông tin liên lạc',
    nameLabel: 'Họ và tên',
    emailLabel: 'Email',
    phoneLabel: 'Số điện thoại',
    none: 'Chưa có',
    requestChange: 'Yêu cầu sửa',
    requestLabel: 'Cần sửa thành gì?',
    requestSend: 'Gửi yêu cầu',
    requestSending: 'Đang gửi…',
    cancel: 'Hủy',
    requestSent: 'Đã gửi yêu cầu cho Manna.',
    openMessages: 'Xem tin nhắn',
    contactManna: 'Vui lòng liên hệ Manna để cập nhật.',
    requestEmpty: 'Hãy ghi thông tin mới.',
    requestTooLong: 'Tối đa 500 ký tự.',
    requestBody: (kind, text) => `${kind === 'name' ? 'Yêu cầu đổi tên' : 'Yêu cầu đổi email'}: ${text}`,
    edit: 'Sửa',
    save: 'Lưu',
    saving: 'Đang lưu…',
    saved: 'Đã lưu',
    phoneInvalid: 'Số điện thoại chưa đúng. Chỉ dùng số, khoảng trắng và + ( ) - . (7 đến 15 chữ số).',
    phoneFailed: 'Chưa lưu được. Vui lòng thử lại.',
    languageTitle: 'Ngôn ngữ',
    languageHelp: 'Trang khách hàng sẽ mở bằng ngôn ngữ này.',
    languageNames: { vi: 'Tiếng Việt', en: 'English' },
    languageFailed: 'Chưa đổi được ngôn ngữ. Vui lòng thử lại.',
    securityTitle: 'Đăng nhập và bảo mật',
    signInEmail: 'Email đăng nhập',
    signInMethod: 'Cách đăng nhập',
    methodGoogle: 'Google',
    methodPassword: 'Email và mật khẩu',
    sendReset: 'Gửi link đặt lại mật khẩu',
    sendingReset: 'Đang gửi…',
    resetSent: 'Hãy kiểm tra email của bạn.',
    resetFailed: 'Chưa gửi được email. Vui lòng thử lại.',
    googleNote: 'Bạn đăng nhập bằng Google. Mật khẩu được quản lý trong tài khoản Google của bạn.',
    signOut: 'Đăng xuất',
  },
  en: {
    nav: 'My profile',
    title: 'My profile',
    notSetUp: 'Your profile is not set up yet. Please contact Manna.',
    contactTitle: 'Contact details',
    nameLabel: 'Full name',
    emailLabel: 'Email',
    phoneLabel: 'Phone',
    none: 'Not set',
    requestChange: 'Request a change',
    requestLabel: 'What should it be?',
    requestSend: 'Send request',
    requestSending: 'Sending…',
    cancel: 'Cancel',
    requestSent: 'Your request was sent to Manna.',
    openMessages: 'Open messages',
    contactManna: 'Please contact Manna to update this.',
    requestEmpty: 'Write the new value.',
    requestTooLong: '500 characters at most.',
    requestBody: (kind, text) => `${kind === 'name' ? 'Name change request' : 'Email change request'}: ${text}`,
    edit: 'Edit',
    save: 'Save',
    saving: 'Saving…',
    saved: 'Saved',
    phoneInvalid: 'Enter a valid phone number: digits, spaces and + ( ) - . only, 7 to 15 digits.',
    phoneFailed: "We couldn't save it. Please try again.",
    languageTitle: 'Language',
    languageHelp: 'Your portal opens in this language.',
    languageNames: { vi: 'Tiếng Việt', en: 'English' },
    languageFailed: "We couldn't change the language. Please try again.",
    securityTitle: 'Sign-in & security',
    signInEmail: 'Sign-in email',
    signInMethod: 'Sign-in method',
    methodGoogle: 'Google',
    methodPassword: 'Email and password',
    sendReset: 'Send me a password reset link',
    sendingReset: 'Sending…',
    resetSent: 'Check your email.',
    resetFailed: "We couldn't send the email. Please try again.",
    googleNote: 'You sign in with Google. Manage your password in your Google account.',
    signOut: 'Sign out',
  },
};
