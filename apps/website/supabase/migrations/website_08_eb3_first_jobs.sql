-- website_08: the first three EB-3 jobs, as given by the owner on 2026-12-26.
-- Status "listed": shown without a hiring label, because openings are not
-- confirmed. English, housing and openings stay unknown, so the page skips them.
-- No program costs here on purpose: this table is public. Pictures are illustrations.

insert into public.eb3_jobs
  (title_vi, title_en, employer_name, state, more_states, industry, wage_hourly, wage_max,
   image_url, summary_vi, summary_en, status, sort_order, published)
values
  ('Nhân viên nhà hàng', 'Restaurant crew', 'Zaxby''s', 'SC', '{NC}', 'restaurant', 11.20, null,
   '/images/eb3/jobs/zaxbys.webp',
   E'Phục vụ, bếp và hỗ trợ vận hành nhà hàng\nLàm tại nhà hàng, theo yêu cầu của chủ lao động',
   E'Service, kitchen and restaurant operations support\nOn site, as the employer requires',
   'listed', 1, true),
  ('Sản xuất và lắp ráp trailer', 'Trailer production and assembly', 'Stoughton Trailer', 'WI', '{}', 'manufacturing', 18, null,
   '/images/eb3/jobs/stoughton.webp',
   E'Sản xuất và lắp ráp trailer\nLàm trong nhà máy',
   E'Building and assembling trailers\nWork inside a factory',
   'listed', 2, true),
  ('Housekeeping / front desk', 'Housekeeping / front desk', 'Best Western', 'WI', '{}', 'hotel', 16, 19,
   '/images/eb3/jobs/best-western.webp',
   E'Dọn phòng hoặc lễ tân khách sạn\nLàm tại khách sạn Best Western ở Wisconsin',
   E'Hotel housekeeping or front desk\nAt a Best Western hotel in Wisconsin',
   'listed', 3, true);
