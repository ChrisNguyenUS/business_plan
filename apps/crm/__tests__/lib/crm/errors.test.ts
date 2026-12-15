// apps/crm/__tests__/lib/crm/errors.test.ts
import { dbErrorMessage } from '@/lib/crm/errors'

describe('dbErrorMessage', () => {
  it.each([
    [{ message: 'crm_signed_only_by_convert' }, 'Muốn chuyển sang Đã ký, dùng nút Chuyển thành client.'],
    [{ message: 'crm_use_convert' }, 'Muốn chuyển sang Đã ký, dùng nút Chuyển thành client.'],
    [{ message: 'crm_unsign_admin_only' }, 'Chỉ admin được đưa khách ra khỏi Đã ký.'],
    [{ message: 'prospect_lost' }, 'Khách đang ở Không tiếp tục — đổi bước trước khi chuyển.'],
    [{ message: 'not_found' }, 'Không tìm thấy khách.'],
    [{ message: 'crm_not_found' }, 'Không tìm thấy khách.'],
    [{ code: '42501', message: 'crm_owner_admin_only' }, 'Chỉ admin được giao hoặc bỏ người phụ trách.'],
    [{ code: '23514', message: 'crm_already_claimed' }, 'Khách này vừa được người khác nhận.'],
    [{ code: '23503', message: 'insert or update violates foreign key constraint' }, 'Dữ liệu vừa thay đổi (khách hoặc người phụ trách không còn). Tải lại trang.'],
    [{ code: '22007', message: 'invalid input syntax for type date' }, 'Thông tin chưa hợp lệ.'],
    [{ code: '42501', message: 'new row violates row-level security policy' }, 'Bạn không có quyền làm việc này.'],
    [{ message: 'not_allowed' }, 'Bạn không có quyền làm việc này.'],
    [{ code: '23514', message: 'violates check constraint' }, 'Thông tin chưa hợp lệ.'],
    [{ message: 'bad_input' }, 'Thông tin chưa hợp lệ.'],
    [{ message: 'fetch failed' }, 'Có lỗi, thử lại.'],
    [null, 'Có lỗi, thử lại.'],
  ])('%p → %s', (err, msg) => {
    expect(dbErrorMessage(err)).toBe(msg)
  })
})
