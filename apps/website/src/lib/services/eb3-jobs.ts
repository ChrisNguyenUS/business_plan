// EB-3 job list: types, admin input validation and what the public page shows.
// Pure: no React, no database.
import { US_STATE_NAMES } from "./eb3-state-names";

export const EB3_INDUSTRIES = ["food", "restaurant", "hotel", "manufacturing", "warehouse", "farm", "care", "other"] as const;
export const EB3_JOB_STATUSES = ["listed", "open", "soon", "closed"] as const;
export const EB3_JOB_ENGLISH = ["unknown", "none", "basic", "conversational"] as const;
export const EB3_JOB_HOUSING = ["unknown", "none", "help", "provided"] as const;
export const EB3_FEE_COVERS = ["principal", "family"] as const;

export type Eb3Industry = (typeof EB3_INDUSTRIES)[number];
/** "listed" = shown without any hiring claim: nobody has confirmed openings. */
export type Eb3JobStatus = (typeof EB3_JOB_STATUSES)[number];
export type Eb3FeeCovers = (typeof EB3_FEE_COVERS)[number];

/** A row of eb3_jobs. */
export interface Eb3JobRow {
  id: string;
  title_vi: string;
  title_en: string;
  employer_name: string;
  city: string | null;
  state: string;
  /** Other states with the same job */
  more_states: string[];
  industry: Eb3Industry;
  wage_hourly: number | null;
  /** Top of the range; null when there is one wage */
  wage_max: number | null;
  /** USD, whole dollars */
  program_fee: number | null;
  fee_covers: Eb3FeeCovers;
  /** Per dependent: null = not stated, 0 = no extra fee */
  dependent_fee: number | null;
  /** One line per point */
  summary_vi: string | null;
  summary_en: string | null;
  english: (typeof EB3_JOB_ENGLISH)[number];
  housing: (typeof EB3_JOB_HOUSING)[number];
  openings: number | null;
  status: Eb3JobStatus;
  image_url: string | null;
  logo_url: string | null;
  sort_order: number;
  published: boolean;
  updated_at: string;
}

export type Eb3JobInput = Omit<Eb3JobRow, "id" | "updated_at">;

export const EB3_JOB_COLUMNS =
  "id,title_vi,title_en,employer_name,city,state,more_states,industry,wage_hourly,wage_max,program_fee,fee_covers,dependent_fee,summary_vi,summary_en,english,housing,openings,status,image_url,logo_url,sort_order,published,updated_at";

/** Default photo per industry, used when a job has no photo of its own. */
const INDUSTRY_PHOTO: Partial<Record<Eb3Industry, string>> = {
  food: "/images/eb3/food.jpg",
  restaurant: "/images/eb3/restaurant.jpg",
  hotel: "/images/eb3/hotel.jpg",
  manufacturing: "/images/eb3/manufacturing.jpg",
  warehouse: "/images/eb3/warehouse.jpg",
  farm: "/images/eb3/farm.jpg",
};

/** What the public page shows for one job, in one language. */
export interface Eb3JobView {
  id: string;
  title: string;
  employer: string;
  /** "Dalton, Georgia", "Georgia" or "Georgia / Texas" */
  place: string;
  states: string[];
  industry: Eb3Industry;
  /** "$18" or "$16–$19" */
  wage: string | null;
  fee: string | null;
  feeCovers: Eb3FeeCovers;
  /** "$1,500", "none" for no extra fee, null when not stated */
  dependentFee: string | null;
  points: string[];
  english: Eb3JobRow["english"];
  housing: Eb3JobRow["housing"];
  openings: number | null;
  status: Eb3JobStatus;
  photo: string | null;
  /** true when the photo is the industry default, not this workplace */
  stockPhoto: boolean;
  logo: string | null;
  /** ISO day the job was last edited */
  updated: string;
}

/** US style in both languages: "$11,20" next to "$19,500" would be misread. */
export function formatUsd(amount: number): string {
  return `$${amount.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

export function toJobView(r: Eb3JobRow, locale: "vi" | "en"): Eb3JobView {
  const states = [r.state, ...r.more_states];
  const stateName = states.map((s) => US_STATE_NAMES[s] ?? s).join(" / ");
  // numeric columns can arrive as strings from PostgREST
  const wages = [r.wage_hourly, r.wage_max].flatMap((w) => (w === null ? [] : [formatUsd(Number(w))]));
  const summary = locale === "vi" ? r.summary_vi : r.summary_en;
  return {
    id: r.id,
    title: locale === "vi" ? r.title_vi : r.title_en,
    employer: r.employer_name,
    place: r.city ? `${r.city}, ${stateName}` : stateName,
    states,
    industry: r.industry,
    wage: wages.length ? [...new Set(wages)].join("–") : null,
    fee: r.program_fee === null ? null : formatUsd(r.program_fee),
    feeCovers: r.fee_covers,
    dependentFee: r.dependent_fee === null ? null : r.dependent_fee === 0 ? "none" : formatUsd(r.dependent_fee),
    points: (summary ?? "").split("\n").map((l) => l.trim()).filter(Boolean),
    english: r.english,
    housing: r.housing,
    openings: r.openings,
    status: r.status,
    photo: r.image_url ?? INDUSTRY_PHOTO[r.industry] ?? null,
    stockPhoto: !r.image_url,
    logo: r.logo_url,
    updated: r.updated_at.slice(0, 10),
  };
}

const STATUS_RANK: Record<Eb3JobStatus, number> = { open: 0, listed: 1, soon: 2, closed: 3 };

/** Open first, then unconfirmed, coming soon and closed; the admin's order inside each. */
export function sortJobs<T extends { status: Eb3JobStatus; sort_order: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.sort_order - b.sort_order);
}

export type Eb3JobParse = { ok: true; value: Eb3JobInput } | { ok: false; errors: string[] };

const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T => list.includes(v as T);
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

const cents = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100);

/** Validates what the admin form sends. `storagePrefix` is where uploaded photos live. */
export function parseJobInput(raw: Record<string, unknown>, storagePrefix: string): Eb3JobParse {
  const errors: string[] = [];
  const required = (field: string, label: string) => {
    const v = text(raw[field]);
    if (!v || v.length > 120) errors.push(`${label}: bắt buộc, tối đa 120 ký tự.`);
    return v;
  };
  const optionalNumber = (field: string, label: string, ok: (n: number) => boolean) => {
    const v = raw[field];
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : Number(String(v).trim().replace(",", "."));
    if (!Number.isFinite(n) || !ok(n)) {
      errors.push(`${label}: số không hợp lệ.`);
      return null;
    }
    return n;
  };
  const image = (field: string, label: string) => {
    const v = text(raw[field]);
    if (!v) return null;
    if (!v.startsWith(storagePrefix) || v.length > 500) {
      errors.push(`${label}: phải tải lên từ trang này.`);
      return null;
    }
    return v;
  };

  const title_vi = required("title_vi", "Tên việc (tiếng Việt)");
  const title_en = required("title_en", "Tên việc (tiếng Anh)");
  const employer_name = required("employer_name", "Chủ lao động");
  const city = text(raw.city);
  if (city.length > 80) errors.push("Thành phố: tối đa 80 ký tự.");
  const state = text(raw.state);
  if (!Object.hasOwn(US_STATE_NAMES, state)) errors.push("Tiểu bang: chưa chọn.");
  const more = Array.isArray(raw.more_states) ? [...new Set(raw.more_states.map(text))].filter((s) => s && s !== state) : [];
  if (more.length > 10 || more.some((s) => !Object.hasOwn(US_STATE_NAMES, s))) errors.push("Bang khác: không hợp lệ.");
  const wage = optionalNumber("wage_hourly", "Lương mỗi giờ", (n) => n > 0 && n < 200);
  const wageMax = optionalNumber("wage_max", "Lương cao nhất", (n) => n > 0 && n < 200);
  if (wageMax !== null && (wage === null || wageMax < wage)) errors.push("Lương cao nhất: phải bằng hoặc lớn hơn lương mỗi giờ.");
  const program_fee = optionalNumber("program_fee", "Chi phí chương trình", (n) => Number.isInteger(n) && n >= 1 && n <= 200000);
  const dependent_fee = optionalNumber("dependent_fee", "Phí người đi cùng", (n) => Number.isInteger(n) && n >= 0 && n <= 100000);
  const summary = (field: string, label: string) => {
    const v = typeof raw[field] === "string" ? raw[field].split("\n").map(text).filter(Boolean).join("\n") : "";
    if (v.length > 600) errors.push(`${label}: tối đa 600 ký tự.`);
    return v || null;
  };
  const summary_vi = summary("summary_vi", "Mô tả (tiếng Việt)");
  const summary_en = summary("summary_en", "Mô tả (tiếng Anh)");
  const openings = optionalNumber("openings", "Số người cần tuyển", (n) => Number.isInteger(n) && n >= 1 && n <= 999);
  const sort = optionalNumber("sort_order", "Thứ tự", (n) => Number.isInteger(n) && Math.abs(n) <= 9999);
  const image_url = image("image_url", "Ảnh");
  const logo_url = image("logo_url", "Logo");
  const { industry, english, housing, status, fee_covers } = raw;
  if (
    !isOneOf(EB3_INDUSTRIES, industry) ||
    !isOneOf(EB3_JOB_ENGLISH, english) ||
    !isOneOf(EB3_JOB_HOUSING, housing) ||
    !isOneOf(EB3_JOB_STATUSES, status) ||
    !isOneOf(EB3_FEE_COVERS, fee_covers)
  ) {
    return { ok: false, errors: [...errors, "Ngành, tiếng Anh, chỗ ở, trạng thái hoặc loại phí không hợp lệ."] };
  }
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      title_vi, title_en, employer_name, city: city || null, state, more_states: more, industry,
      wage_hourly: cents(wage), wage_max: cents(wageMax),
      program_fee, fee_covers, dependent_fee, summary_vi, summary_en,
      english, housing, openings, status, image_url, logo_url,
      sort_order: sort ?? 0,
      published: raw.published === true,
    },
  };
}
