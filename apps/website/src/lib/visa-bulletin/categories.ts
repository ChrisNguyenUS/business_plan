// Stable codes for Visa Bulletin rows (categories), columns (countries) and charts,
// plus the plain-language labels the tool shows. Codes are what the DB stores.

export type Chart = 'final_action' | 'dates_for_filing';
export type Group = 'family' | 'employment';
export type CutoffKind = 'date' | 'current' | 'unavailable';

export type FamilyCategory = 'F1' | 'F2A' | 'F2B' | 'F3' | 'F4';
export type EmploymentCategory =
  | 'EB1' | 'EB2' | 'EB3' | 'EB3_OW' | 'EB4' | 'EB4_RW'
  | 'EB5_UNRESERVED' | 'EB5_RURAL' | 'EB5_HIGH_UNEMP' | 'EB5_INFRA'
  // May 2022 only: unreserved split into C5/T5 (EB5_UNRESERVED) and I5/R5
  | 'EB5_UNRESERVED_RC'
  // before May 2022
  | 'EB5_NRC' | 'EB5_RC';
export type Category = FamilyCategory | EmploymentCategory;

/** Columns. SV = the shared El Salvador / Guatemala / Honduras column (2016–2023). */
export type Country = 'ALL' | 'CN' | 'SV' | 'IN' | 'MX' | 'PH' | 'VN';

/** Column order as printed in the bulletin. */
export const COUNTRY_ORDER: Country[] = ['ALL', 'CN', 'SV', 'IN', 'MX', 'PH', 'VN'];

export const FAMILY_ROWS: FamilyCategory[] = ['F1', 'F2A', 'F2B', 'F3', 'F4'];
export const EMPLOYMENT_BASE_ROWS: EmploymentCategory[] = ['EB1', 'EB2', 'EB3', 'EB3_OW', 'EB4', 'EB4_RW'];

export interface Cutoff {
  chart: Chart;
  category: Category;
  country: Country;
  kind: CutoffKind;
  /** ISO date when kind === 'date', otherwise null */
  cutoffDate: string | null;
}

export function groupOf(category: Category): Group {
  return category.startsWith('F') ? 'family' : 'employment';
}

interface Label { code: string; vi: string; en: string }

export const CATEGORY_LABELS: Record<Category, Label> = {
  F1: { code: 'F1', vi: 'Con độc thân trên 21 tuổi của công dân Mỹ', en: 'Unmarried sons and daughters of U.S. citizens' },
  F2A: { code: 'F2A', vi: 'Vợ/chồng và con dưới 21 tuổi của thường trú nhân', en: 'Spouses and children of permanent residents' },
  F2B: { code: 'F2B', vi: 'Con độc thân trên 21 tuổi của thường trú nhân', en: 'Unmarried sons and daughters (21+) of permanent residents' },
  F3: { code: 'F3', vi: 'Con đã lập gia đình của công dân Mỹ', en: 'Married sons and daughters of U.S. citizens' },
  F4: { code: 'F4', vi: 'Anh chị em ruột của công dân Mỹ', en: 'Brothers and sisters of adult U.S. citizens' },
  EB1: { code: 'EB-1', vi: 'Người có năng lực đặc biệt, giáo sư, quản lý đa quốc gia', en: 'Priority workers' },
  EB2: { code: 'EB-2', vi: 'Bằng cấp cao hoặc năng lực ngoại lệ', en: 'Advanced degree or exceptional ability' },
  EB3: { code: 'EB-3', vi: 'Lao động tay nghề và chuyên môn', en: 'Skilled workers and professionals' },
  EB3_OW: { code: 'EB-3', vi: 'Lao động phổ thông (Other Workers)', en: 'Other workers' },
  EB4: { code: 'EB-4', vi: 'Diện đặc biệt', en: 'Certain special immigrants' },
  EB4_RW: { code: 'EB-4', vi: 'Nhân sự tôn giáo', en: 'Certain religious workers' },
  EB5_UNRESERVED: { code: 'EB-5', vi: 'Đầu tư, không dành riêng', en: 'Investors, unreserved' },
  EB5_UNRESERVED_RC: { code: 'EB-5', vi: 'Đầu tư qua trung tâm vùng, không dành riêng', en: 'Investors, unreserved regional center' },
  EB5_RURAL: { code: 'EB-5', vi: 'Đầu tư, dành riêng vùng nông thôn', en: 'Investors, rural set-aside' },
  EB5_HIGH_UNEMP: { code: 'EB-5', vi: 'Đầu tư, dành riêng vùng thất nghiệp cao', en: 'Investors, high-unemployment set-aside' },
  EB5_INFRA: { code: 'EB-5', vi: 'Đầu tư, dành riêng dự án hạ tầng', en: 'Investors, infrastructure set-aside' },
  EB5_NRC: { code: 'EB-5', vi: 'Đầu tư, ngoài trung tâm vùng', en: 'Investors, non-regional center' },
  EB5_RC: { code: 'EB-5', vi: 'Đầu tư qua trung tâm vùng', en: 'Investors, regional center' },
};

export const COUNTRY_LABELS: Record<Country, { vi: string; en: string }> = {
  ALL: { vi: 'Các nước còn lại', en: 'All other areas' },
  CN: { vi: 'Trung Quốc (đại lục)', en: 'China (mainland)' },
  SV: { vi: 'El Salvador, Guatemala, Honduras', en: 'El Salvador, Guatemala, Honduras' },
  IN: { vi: 'Ấn Độ', en: 'India' },
  MX: { vi: 'Mexico', en: 'Mexico' },
  PH: { vi: 'Philippines', en: 'Philippines' },
  VN: { vi: 'Việt Nam', en: 'Vietnam' },
};
