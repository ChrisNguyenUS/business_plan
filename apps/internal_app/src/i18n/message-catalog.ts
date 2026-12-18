// English message → Vietnamese, for text the server actions and the shared
// parsers return in `error` (and bulk `reason`). The English string stays the
// source of truth (other code compares and logs it); this table only changes
// what a Vietnamese-language staff member sees. A message with no entry is
// shown as it is, in English.
//
// Placeholders: `{0}`, `{1}`... take whatever text sits there in the English
// message (and are translated too if they have an entry, e.g. a field label).
// `{0:A|B}` only matches one of the listed words.

type Entry = readonly [en: string, vi: string]

// Field labels and other words that get pasted into a longer message.
export const TERMS: Entry[] = [
  ['Phone', 'Số điện thoại'],
  ['Email', 'Email'],
  ['Employer', 'Nhà tuyển dụng'],
  ['Notes', 'Ghi chú'],
  ['Client note', 'Ghi chú cho khách'],
  ['Internal note', 'Ghi chú nội bộ'],
  ['Total fee', 'Tổng phí'],
  ['PERM filed', 'Ngày nộp PERM'],
  ['PERM approved', 'Ngày PERM được duyệt'],
  ['I-140 receipt', 'Receipt I-140'],
  ['I-140 filed', 'Ngày nộp I-140'],
  ['I-140 approved', 'Ngày I-140 được duyệt'],
  ['I-485 receipt', 'Receipt I-485'],
  ['NVC case number', 'Số hồ sơ NVC'],
  ['Company', 'Công ty'],
  ['Position', 'Vị trí'],
  ['Wage', 'Mức lương'],
  ['Address', 'Địa chỉ'],
  ['City', 'Thành phố'],
  ['State', 'Bang'],
  ['ZIP', 'Mã ZIP'],
  ['Work location', 'Nơi làm việc'],
  ['Work schedule', 'Lịch làm việc'],
  ['SOC code', 'Mã SOC'],
  ['Job description', 'Mô tả công việc'],
  ['Employer matched', 'Ngày ghép nhà tuyển dụng'],
  ['PERM case number', 'Số hồ sơ PERM'],
  ['ETA-9089 filed', 'Ngày nộp ETA-9089'],
  ['PERM expires', 'Ngày PERM hết hạn'],
  ['PERM status', 'Trạng thái PERM'],
  ['USCIS status', 'Trạng thái USCIS'],
  ['Notice date', 'Ngày có thông báo'],
  ['NVC case created', 'Ngày NVC mở hồ sơ'],
  ['Invoice ID', 'Mã hóa đơn'],
  ['DS-260 status', 'Trạng thái DS-260'],
  ['Documentarily qualified', 'Ngày hồ sơ đủ điều kiện (DQ)'],
  ['Embassy / consulate', 'Tổng lãnh sự quán'],
  ['Interview date', 'Ngày phỏng vấn'],
  ['Interview status', 'Trạng thái phỏng vấn'],
  ['Visa issued', 'Ngày cấp visa'],
  ['Date of birth', 'Ngày sinh'],
  ['Country of birth', 'Nước sinh'],
  ['Citizenship', 'Quốc tịch'],
  ['Passport expiry', 'Ngày hết hạn hộ chiếu'],
  ['Note to client', 'Ghi chú cho khách'],
  ['Note', 'Ghi chú'],
  ['Amount', 'Số tiền'],
  ['Payment date', 'Ngày thanh toán'],
  ['First name', 'Tên'],
  ['Middle name', 'Tên đệm'],
  ['Last name', 'Họ'],
  ['Form', 'Loại đơn'],
  ['Path', 'Diện xử lý'],
  ['Category', 'Diện'],
  ['Task', 'Việc cần làm'],
  ['Due date', 'Ngày đến hạn'],
  ['Preferred language', 'Ngôn ngữ ưa dùng'],
  ['Marital status', 'Tình trạng hôn nhân'],
  ['Street address', 'Địa chỉ'],
  ['Country', 'Quốc gia'],
  ['client note', 'ghi chú cho khách'],
  ['internal note', 'ghi chú nội bộ'],
  ['request', 'yêu cầu'],
  ['requests', 'yêu cầu'],
]

// EB-3 stage names as STAGE_LABELS spells them (a test keeps them equal to vi.ts).
export const STAGE_TERMS: Entry[] = [
  ['Screening', 'Sàng lọc'],
  ['Contract signed', 'Đã ký hợp đồng'],
  ['Employer matched', 'Đã ghép nhà tuyển dụng'],
  ['Pending PERM filing', 'Chờ nộp PERM'],
  ['PERM filed', 'Đã nộp PERM'],
  ['PERM approved', 'PERM được duyệt'],
  ['I-140 filed', 'Đã nộp I-140'],
  ['I-140 approved', 'I-140 được duyệt'],
  ['Waiting for priority date', 'Chờ đến Priority date'],
  ['NVC case created', 'NVC đã mở hồ sơ'],
  ['DS-260 submitted', 'Đã nộp DS-260'],
  ['Documentarily qualified', 'Hồ sơ đủ điều kiện (DQ)'],
  ['Interview scheduled', 'Đã hẹn phỏng vấn'],
  ['Interview completed', 'Đã phỏng vấn'],
  ['Visa issued', 'Đã cấp visa'],
  ['Entered the US', 'Đã nhập cảnh Mỹ'],
  ['I-485 filed', 'Đã nộp I-485'],
  ['Biometrics / interview', 'Lấy vân tay / phỏng vấn'],
  ['Green card', 'Green card'],
  ['On hold', 'Tạm dừng'],
  ['Cancelled', 'Đã hủy'],
]

// Whole messages. Same-wording pairs that appear in TERMS are listed there too.
export const MESSAGES: Entry[] = [
  // Shared
  ['Not signed in.', 'Bạn chưa đăng nhập.'],
  ["This record isn't available.", 'Không mở được mục này.'],
  ['Something went wrong.', 'Có lỗi xảy ra.'],
  ['Nothing to update.', 'Không có gì để cập nhật.'],
  ['Nothing to change.', 'Không có gì để đổi.'],
  ['Only an admin can do this.', 'Chỉ quản trị viên mới làm được việc này.'],
  ['Unknown client.', 'Không tìm thấy khách hàng này.'],
  ['Unknown case.', 'Không tìm thấy hồ sơ này.'],
  ['Unknown EB-3 case.', 'Không tìm thấy hồ sơ EB-3 này.'],
  ['Unknown case or service.', 'Không tìm thấy hồ sơ hoặc dịch vụ này.'],
  ['Unknown service.', 'Không tìm thấy dịch vụ này.'],
  ['Unknown form.', 'Không tìm thấy đơn này.'],
  ['Unknown field.', 'Trường này không hợp lệ.'],
  ['Unknown page.', 'Trang này không hợp lệ.'],
  ['Unknown view.', 'Không tìm thấy chế độ xem này.'],
  ['Unknown favorite.', 'Không tìm thấy mục yêu thích này.'],
  ['Unknown document.', 'Không tìm thấy giấy tờ này.'],
  ['Unknown direction.', 'Chiều gửi không hợp lệ.'],
  ['Unknown category.', 'Không tìm thấy loại giấy tờ này.'],
  ['Unknown stage.', 'Giai đoạn không hợp lệ.'],
  ['Unknown path.', 'Diện xử lý không hợp lệ.'],
  ['Unknown section.', 'Mục này không hợp lệ.'],
  ['Unknown person.', 'Không tìm thấy người này.'],
  ['Unknown step.', 'Không tìm thấy bước này.'],
  ['Unknown step status.', 'Trạng thái của bước không hợp lệ.'],
  ['Unknown note.', 'Không tìm thấy ghi chú này.'],
  ['Unknown task.', 'Không tìm thấy việc này.'],
  ['Unknown choice.', 'Lựa chọn không hợp lệ.'],
  ['Unknown lead.', 'Không tìm thấy khách tiềm năng này.'],
  ['Unknown request.', 'Không tìm thấy yêu cầu này.'],
  ['Unknown request', 'Không tìm thấy yêu cầu này.'],
  ['Unknown record.', 'Không tìm thấy mục này.'],
  ['Unknown status.', 'Trạng thái không hợp lệ.'],
  ['Unknown status', 'Trạng thái không hợp lệ.'],
  ['Unknown outcome', 'Kết quả không hợp lệ.'],
  ['Unknown item type.', 'Loại mục không hợp lệ.'],
  ['Unknown item.', 'Không tìm thấy mục này.'],
  ['Unknown rows.', 'Các dòng đã chọn không hợp lệ.'],
  ['Unknown milestone.', 'Mốc này không hợp lệ.'],
  ['Unknown error while sending.', 'Lỗi không rõ khi gửi.'],

  // Inline cells and client fields
  ['Phone is too long (at most 30 characters).', 'Số điện thoại quá dài (tối đa 30 ký tự).'],
  ['Phone can only have digits, spaces and + ( ) - .', 'Số điện thoại chỉ gồm chữ số, khoảng trắng và + ( ) - .'],
  ['Phone needs at least 7 digits.', 'Số điện thoại cần ít nhất 7 chữ số.'],
  ['Email looks invalid.', 'Email không hợp lệ.'],
  ['A-Number must look like A123456789 (A and 8–9 digits).', 'A-Number phải có dạng A123456789 (chữ A và 8–9 chữ số).'],
  ['Employer is too long (at most 120 characters).', 'Tên nhà tuyển dụng quá dài (tối đa 120 ký tự).'],
  ['Priority date must be a real date (YYYY-MM-DD).', 'Priority date phải là ngày có thật (YYYY-MM-DD).'],
  ['Receipt # must look like IOE0912345678 (3 letters, 10 digits).', 'Receipt # phải có dạng IOE0912345678 (3 chữ cái, 10 chữ số).'],
  ['Client not found or not editable.', 'Không tìm thấy khách hàng hoặc bạn không có quyền sửa.'],
  ['Form not found or not editable.', 'Không tìm thấy đơn hoặc bạn không có quyền sửa.'],
  ['Case not found or not editable.', 'Không tìm thấy hồ sơ hoặc bạn không có quyền sửa.'],
  ['Only an admin can delete clients.', 'Chỉ quản trị viên mới xóa được khách hàng.'],
  ['Only an admin can delete cases.', 'Chỉ quản trị viên mới xóa được hồ sơ.'],
  ['Only an admin can hide leads.', 'Chỉ quản trị viên mới ẩn được khách tiềm năng.'],
  ['Only an admin can delete notes.', 'Chỉ quản trị viên mới xóa được ghi chú.'],
  ['Only an admin can approve requests.', 'Chỉ quản trị viên mới duyệt được yêu cầu.'],
  ['Only an admin can reject requests.', 'Chỉ quản trị viên mới từ chối được yêu cầu.'],
  ['Only an admin can disconnect the portal.', 'Chỉ quản trị viên mới ngắt được cổng khách hàng.'],
  ['Only an admin can change categories.', 'Chỉ quản trị viên mới đổi được loại giấy tờ.'],
  ['Only an admin can delete a request.', 'Chỉ quản trị viên mới xóa được yêu cầu.'],
  ['Only an admin can delete a document that already has files.', 'Chỉ quản trị viên mới xóa được giấy tờ đã có tệp.'],
  ['Payment not found, or only an admin can delete it.', 'Không tìm thấy khoản thanh toán, hoặc chỉ quản trị viên mới xóa được.'],
  ['Case not found or not deletable.', 'Không tìm thấy hồ sơ hoặc không xóa được.'],
  ['Client not found or not deletable.', 'Không tìm thấy khách hàng hoặc không xóa được.'],
  ['EB-3 case not found or not deletable.', 'Không tìm thấy hồ sơ EB-3 hoặc không xóa được.'],

  // Tasks and notes
  ['Title is required.', 'Cần nhập tiêu đề.'],
  ['Title is too long (at most 200 characters).', 'Tiêu đề quá dài (tối đa 200 ký tự).'],
  ['Due date must be a real date (YYYY-MM-DD).', 'Ngày đến hạn phải là ngày có thật (YYYY-MM-DD).'],
  ['Could not add the task.', 'Không thêm được việc này.'],
  ['Task not found or not editable.', 'Không tìm thấy việc này hoặc bạn không có quyền sửa.'],
  ['Write something first.', 'Hãy viết nội dung trước.'],
  ['Note is too long (at most 5000 characters).', 'Ghi chú quá dài (tối đa 5000 ký tự).'],
  ['Could not save the note.', 'Không lưu được ghi chú.'],
  ['Note not found or not deletable.', 'Không tìm thấy ghi chú hoặc không xóa được.'],

  // Jobs
  ['Fee must be a dollar amount with at most 2 decimals, for example 1500 or 1,500.50.', 'Phí phải là số tiền đô la, tối đa 2 chữ số thập phân, ví dụ 1500 hoặc 1,500.50.'],
  ['Fee is too large.', 'Phí quá lớn.'],
  ['Deadline must be a real date (YYYY-MM-DD).', 'Hạn chót phải là ngày có thật (YYYY-MM-DD).'],
  ['Choose a client.', 'Hãy chọn khách hàng.'],
  ['Choose a service template.', 'Hãy chọn mẫu dịch vụ.'],
  ['That service template is not available.', 'Mẫu dịch vụ này không dùng được.'],
  ['That step no longer exists, or you do not have access to it.', 'Bước này không còn nữa, hoặc bạn không có quyền truy cập.'],
  ['This step is not visible to the client.', 'Khách không thấy bước này.'],
  ['Only a step that is done or waiting on the client can be emailed.', 'Chỉ gửi email được cho bước đã xong hoặc đang chờ khách.'],
  ['This client has no email address on file.', 'Khách hàng này chưa có email.'],
  ['The client email address looks invalid.', 'Email của khách không hợp lệ.'],
  ['Email is not configured (RESEND_API_KEY is missing).', 'Chưa cấu hình gửi email (thiếu RESEND_API_KEY).'],
  ['A document with files cannot be deleted.', 'Không xóa được giấy tờ đã có tệp.'],
  ['Could not create the job: {0}', 'Không tạo được dịch vụ: {0}'],
  ['Could not save the step: {0}', 'Không lưu được bước: {0}'],
  ['The email could not be sent: {0}', 'Không gửi được email: {0}'],
  ['{0} must be text.', '{0} phải là văn bản.'],
  ['{0} is too long (at most {1} characters).', '{0} quá dài (tối đa {1} ký tự).'],

  // Documents (EB-3 and jobs)
  ['Pick a category.', 'Hãy chọn loại giấy tờ.'],
  ['Document name is required.', 'Cần nhập tên giấy tờ.'],
  ['Document name is too long (at most {0} characters).', 'Tên giấy tờ quá dài (tối đa {0} ký tự).'],
  ['Vietnamese name is too long (at most {0} characters).', 'Tên tiếng Việt quá dài (tối đa {0} ký tự).'],
  ['Due date must be a real date.', 'Ngày đến hạn phải là ngày có thật.'],
  ['Instructions are too long (at most {0} characters).', 'Hướng dẫn quá dài (tối đa {0} ký tự).'],
  ['The note for the client is too long (at most {0} characters).', 'Ghi chú cho khách quá dài (tối đa {0} ký tự).'],
  ['The internal note is too long (at most {0} characters).', 'Ghi chú nội bộ quá dài (tối đa {0} ký tự).'],
  ['Tell the client what to fix.', 'Hãy ghi rõ khách cần sửa gì.'],
  ['English name is required.', 'Cần nhập tên tiếng Anh.'],
  ['Vietnamese name is required.', 'Cần nhập tên tiếng Việt.'],
  ['Names are at most {0} characters.', 'Mỗi tên tối đa {0} ký tự.'],
  ['Order must be a whole number from 0 to 9999.', 'Thứ tự phải là số nguyên từ 0 đến 9999.'],
  ['Only PDF, JPG or PNG files.', 'Chỉ nhận tệp PDF, JPG hoặc PNG.'],
  ['The file is empty.', 'Tệp trống.'],
  ['The file is larger than 10 MB.', 'Tệp lớn hơn 10 MB.'],
  ['The Personal Identity category is missing.', 'Thiếu loại giấy tờ Personal Identity.'],
  ['Saved, but the history line failed: {0}', 'Đã lưu, nhưng không ghi được dòng lịch sử: {0}'],
  ['Deleted, but the files could not be removed: {0}', 'Đã xóa, nhưng không gỡ được các tệp: {0}'],
  ['Upload failed: {0}', 'Tải lên thất bại: {0}'],
  ['The document was added but not marked done: {0}', 'Đã thêm giấy tờ nhưng chưa đánh dấu xong: {0}'],
  ['Choose Vietnamese or English.', 'Hãy chọn tiếng Việt hoặc tiếng Anh.'],
  ['Write a subject (up to 200 characters).', 'Hãy nhập tiêu đề (tối đa 200 ký tự).'],
  ['Write the email (up to 10,000 characters).', 'Hãy viết nội dung email (tối đa 10.000 ký tự).'],
  ['Could not prepare the email. Try again.', 'Không soạn được email. Hãy thử lại.'],
  ['Could not send the email. Try again.', 'Không gửi được email. Hãy thử lại.'],
  ['Nothing is outstanding.', 'Không còn giấy tờ nào cần nhắc.'],

  // EB-3 case
  ['EB-3 case not found.', 'Không tìm thấy hồ sơ EB-3.'],
  ['EB-3 case not found or not editable.', 'Không tìm thấy hồ sơ EB-3 hoặc bạn không có quyền sửa.'],
  ["{0@stage} is not a stage on this case's path.", '{0} không thuộc diện xử lý của hồ sơ này.'],
  ["{0@stage} is not a milestone on this case's path.", '{0} không phải là mốc thuộc diện xử lý của hồ sơ này.'],
  ['Move the case back to a shared stage (before NVC or I-485) to change its path.', 'Hãy đưa hồ sơ về giai đoạn chung (trước NVC hoặc I-485) rồi mới đổi được diện xử lý.'],
  ['Person not found.', 'Không tìm thấy người này.'],
  ['This person has documents. Remove their documents first, then remove the person.', 'Người này còn giấy tờ. Hãy xóa giấy tờ của họ trước, rồi mới xóa người.'],
  ['Request not found.', 'Không tìm thấy yêu cầu.'],
  ['The reply is too long (at most 1000 characters).', 'Câu trả lời quá dài (tối đa 1000 ký tự).'],
  ['Write a message first.', 'Hãy viết tin nhắn trước.'],
  ['The message is too long (at most {0} characters).', 'Tin nhắn quá dài (tối đa {0} ký tự).'],
  ['Could not save the message.', 'Không lưu được tin nhắn.'],
  ['Message not found.', 'Không tìm thấy tin nhắn.'],
  ['Client had unread messages', 'Khách còn tin nhắn chưa đọc'],
  ['No email on file', 'Chưa có email'],
  ['{0} must be a dollar amount like 1500 or 1,500.50 (at most $99,999,999.99).', '{0} phải là số tiền đô la như 1500 hoặc 1,500.50 (tối đa $99,999,999.99).'],
  ['{0} must be a real date.', '{0} phải là ngày có thật.'],
  ['{0} must look like IOE0912345678 (3 letters, 10 digits).', '{0} phải có dạng IOE0912345678 (3 chữ cái, 10 chữ số).'],
  ['Wage unit must be per hour or per year.', 'Đơn vị lương phải là theo giờ hoặc theo năm.'],
  ['Hours per week must be a number like 40 or 37.5.', 'Số giờ mỗi tuần phải là số như 40 hoặc 37.5.'],
  ['Hours per week must be more than 0 and at most 168.', 'Số giờ mỗi tuần phải lớn hơn 0 và tối đa 168.'],
  ['Choose per hour or per year for the wage.', 'Hãy chọn lương theo giờ hay theo năm.'],
  ['Choose a path.', 'Hãy chọn diện xử lý.'],
  ['Choose an EB-3 category.', 'Hãy chọn diện EB-3.'],
  ['Write a note first.', 'Hãy viết ghi chú trước.'],
  ['The note is too long (at most {0} characters).', 'Ghi chú quá dài (tối đa {0} ký tự).'],
  ['Enter a first name.', 'Hãy nhập tên.'],
  ['Enter a last name.', 'Hãy nhập họ.'],
  ['Passport number must be 5 to 20 letters or digits.', 'Số hộ chiếu phải gồm 5 đến 20 chữ cái hoặc chữ số.'],
  ['Choose spouse or child.', 'Hãy chọn vợ/chồng hoặc con.'],
  ['Choose an applicant status.', 'Hãy chọn tình trạng người nộp đơn.'],
  ['Amount must be more than $0.', 'Số tiền phải lớn hơn $0.'],
  ['Enter the payment date.', 'Hãy nhập ngày thanh toán.'],
  ['Choose how the client paid.', 'Hãy chọn hình thức khách đã trả.'],
  ['The {0} is too long (at most {1} characters).', '{0} quá dài (tối đa {1} ký tự).'],
  ['Completed date must be a real date.', 'Ngày hoàn thành phải là ngày có thật.'],

  // Deletion requests, bulk, views, search
  ['Say why this should be deleted.', 'Hãy ghi lý do cần xóa.'],
  ['Keep the reason under {0} characters.', 'Lý do cần ngắn hơn {0} ký tự.'],
  ['Keep the note under {0} characters.', 'Ghi chú cần ngắn hơn {0} ký tự.'],
  ['That item no longer exists.', 'Mục này không còn nữa.'],
  ['This request was already handled.', 'Yêu cầu này đã được xử lý.'],
  ['This lead is already hidden.', 'Khách tiềm năng này đã được ẩn.'],
  ['A request for this is already pending.', 'Đã có một yêu cầu đang chờ cho mục này.'],
  ['{0} The request could not be reset to pending and now shows as approved although nothing was deleted; ask for it to be filed again.', '{0} Không đưa được yêu cầu về trạng thái đang chờ, nên yêu cầu hiện ghi là đã duyệt dù chưa xóa gì; hãy gửi yêu cầu lại.'],
  ['This client still has {0}. Delete {1} first.', 'Khách hàng này vẫn còn {0}. Hãy xóa chúng trước.'],
  ['The admin email was not sent for {0} {1}.', 'Chưa gửi được email cho quản trị viên với {0} {1}.'],
  ['Select at least one row.', 'Hãy chọn ít nhất một dòng.'],
  ['Select at most {0} rows at a time.', 'Mỗi lần chọn tối đa {0} dòng.'],
  ['Name must be 1–60 characters.', 'Tên phải dài từ 1 đến 60 ký tự.'],
  ['View not found or not yours to change.', 'Không tìm thấy chế độ xem hoặc đây không phải của bạn.'],
  ['Could not update favorites.', 'Không cập nhật được mục yêu thích.'],
  ['A view with these filters already exists.', 'Đã có chế độ xem với các bộ lọc này.'],
  ['Could not save the view.', 'Không lưu được chế độ xem.'],
  ['Could not rename the view.', 'Không đổi tên được chế độ xem.'],
  ['Could not delete the view.', 'Không xóa được chế độ xem.'],
  ['Search failed. Try again.', 'Tìm kiếm không thành công. Hãy thử lại.'],

  // Consultations
  ['Could not save — try again', 'Không lưu được, hãy thử lại'],
  ['Request not found or not allowed', 'Không tìm thấy yêu cầu hoặc bạn không có quyền'],
  ['Someone else updated this request — reload to see their changes', 'Người khác vừa cập nhật yêu cầu này. Hãy tải lại trang để xem thay đổi.'],

  // Portal access
  ["Portal invites aren't set up yet.", 'Chưa thiết lập lời mời vào cổng khách hàng.'],
  ['Add a valid email to this client first.', 'Hãy thêm email hợp lệ cho khách hàng này trước.'],
  ['This email belongs to a staff account.', 'Email này là của một tài khoản nhân viên.'],
  ['This client is already connected.', 'Khách hàng này đã được kết nối.'],
  ['This client is connected to another account. Disconnect it first.', 'Khách hàng này đang kết nối với tài khoản khác. Hãy ngắt kết nối trước.'],
  ["Couldn't send the invite. Try again.", 'Không gửi được lời mời. Hãy thử lại.'],
  ["Invite saved but the email didn't send. Try Resend.", 'Đã lưu lời mời nhưng email chưa gửi được. Hãy bấm Gửi lại.'],
  ["Couldn't disconnect. Try again.", 'Không ngắt kết nối được. Hãy thử lại.'],
  ["Disconnected, but old invite links couldn't be closed. Try again.", 'Đã ngắt kết nối, nhưng chưa vô hiệu hóa được các link mời cũ. Hãy thử lại.'],

  // Team accounts
  ['Enter a name.', 'Hãy nhập họ tên.'],
  ['Enter a valid email.', 'Hãy nhập email hợp lệ.'],
  ['Use a password of 8 to 72 characters.', 'Mật khẩu phải dài từ 8 đến 72 ký tự.'],
  ['Pick a role.', 'Hãy chọn vai trò.'],
  ["Account creation isn't set up on this server.", 'Máy chủ này chưa thiết lập tính năng tạo tài khoản.'],
  ['An account with this email already exists.', 'Email này đã có tài khoản.'],
  ['This password is too weak. Use a longer one with letters and numbers.', 'Mật khẩu này quá yếu. Hãy dùng mật khẩu dài hơn, có cả chữ và số.'],
  ["Couldn't create the account. Try again.", 'Không tạo được tài khoản. Hãy thử lại.'],
  ['Unknown account.', 'Không tìm thấy tài khoản này.'],
  ['Only staff and sales accounts can be changed here.', 'Ở đây chỉ đổi được tài khoản nhân viên và sale.'],
  ["Couldn't update the account. Try again.", 'Không cập nhật được tài khoản. Hãy thử lại.'],

  // AI
  ['AI is not set up on this server.', 'Máy chủ này chưa thiết lập AI.'],
  ['AI is not configured.', 'Chưa cấu hình AI.'],
  ['Paste a note first.', 'Hãy dán ghi chú trước.'],
  ['Daily AI limit reached. Try again tomorrow.', 'Đã hết lượt dùng AI trong ngày. Ngày mai hãy thử lại.'],
  ['Could not read the note right now. Try again, or fill the form by hand.', 'Lúc này chưa đọc được ghi chú. Hãy thử lại, hoặc điền biểu mẫu bằng tay.'],
  ['Type a question (at most 2000 characters).', 'Hãy nhập câu hỏi (tối đa 2000 ký tự).'],
  ['Type a message (at most 2000 characters).', 'Hãy nhập tin nhắn (tối đa 2000 ký tự).'],
  ['The assistant could not answer right now. Try again.', 'Trợ lý chưa trả lời được lúc này. Hãy thử lại.'],
  ['This change is no longer valid. Ask again.', 'Thay đổi này không còn hợp lệ. Hãy hỏi lại.'],
  ['This change is not valid.', 'Thay đổi này không hợp lệ.'],
  ['This change is not available.', 'Thay đổi này không có sẵn.'],
  ['Could not create the client. Try again.', 'Không tạo được khách hàng. Hãy thử lại.'],
  ['Could not create the case. Try again.', 'Không tạo được hồ sơ. Hãy thử lại.'],
  ['The AI service did not answer in time.', 'Dịch vụ AI không trả lời kịp.'],
  ['The AI service refused the request ({0}).', 'Dịch vụ AI từ chối yêu cầu ({0}).'],
  ['The AI answer was not valid JSON.', 'Câu trả lời của AI không đúng định dạng JSON.'],
  ['The AI answer was empty.', 'Câu trả lời của AI trống.'],
  ['The AI answer could not be read.', 'Không đọc được câu trả lời của AI.'],
  ['{0} is required.', 'Cần nhập {0}.'],
  ['{0} is not valid.', '{0} không hợp lệ.'],
  ['{0:Phone|Email|A-Number}: {1} Already saved: {2}.', '{0}: {1} Đã lưu: {2}.'],
  ['{0:Phone|Email|A-Number}: {1}', '{0}: {1}'],
]

const PLACEHOLDER = /^\{(\d+)(?::([^}@]*))?(?:@(\w+))?\}$/
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

interface Pattern {
  regex: RegExp
  slots: Array<{ n: number; kind: string | undefined }>
  vi: string
  weight: number
}

function compile(en: string, vi: string): Pattern {
  const slots: Pattern['slots'] = []
  const source = en
    .split(/(\{\d+[^}]*\})/)
    .map((part) => {
      const m = PLACEHOLDER.exec(part)
      if (!m) return escape(part)
      slots.push({ n: Number(m[1]), kind: m[3] })
      return m[2] ? `(${m[2].split('|').map(escape).join('|')})` : '(.+?)'
    })
    .join('')
  return { regex: new RegExp(`^${source}$`, 's'), slots, vi, weight: en.replace(/\{[^}]*\}/g, '').length }
}

const exact = new Map<string, string>()
const patterns: Pattern[] = []
for (const [en, vi] of MESSAGES) {
  if (/\{\d+/.test(en)) patterns.push(compile(en, vi))
  else exact.set(en, vi)
}
patterns.sort((a, b) => b.weight - a.weight)

const terms = new Map<string, string>(TERMS)
const stages = new Map<string, string>(STAGE_TERMS)

const COUNT_WORDS: Array<[RegExp, string]> = [
  [/(\d+) EB-3 cases?/g, '$1 hồ sơ EB-3'],
  [/(\d+) cases?/g, '$1 hồ sơ'],
  [/(\d+) jobs?/g, '$1 dịch vụ'],
]

/** "2 cases and 1 job" in the client delete guard. */
function translateCounts(text: string): string | null {
  let changed = false
  let out = text
  for (const [re, to] of COUNT_WORDS) {
    const next = out.replace(re, to)
    if (next !== out) changed = true
    out = next
  }
  return changed ? out.replace(/ and /g, ' và ') : null
}

function translateCapture(text: string, kind: string | undefined): string {
  const table = kind === 'stage' ? stages : terms
  const hit = table.get(text)
  if (hit !== undefined) return hit
  const whole = translateMessage(text)
  if (whole !== text) return whole
  const counted = translateCounts(text)
  if (counted !== null) return counted
  // "Phone, Email" and the like.
  if (text.includes(', ')) return text.split(', ').map((part) => table.get(part) ?? part).join(', ')
  return text
}

/** The Vietnamese text for a message the server returned, or the message itself when there is no entry. */
export function translateMessage(message: string): string {
  const hit = exact.get(message)
  if (hit !== undefined) return hit
  for (const { regex, slots, vi } of patterns) {
    const m = regex.exec(message)
    if (!m) continue
    const parts: string[] = []
    slots.forEach(({ n, kind }, i) => {
      parts[n] = translateCapture(m[i + 1], kind)
    })
    const out = vi.replace(/\{(\d+)\}/g, (_, n: string) => parts[Number(n)] ?? '')
    return vi.startsWith('{') ? out.charAt(0).toUpperCase() + out.slice(1) : out
  }
  return message
}
