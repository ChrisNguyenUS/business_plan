// EB-3 Other Workers form: pure validation per step + the text block staff
// read in contact_submissions.message. No React, no fetch.
import { vnPhoneToE164 } from "@/lib/analytics/events";
import { EMAIL_RE } from "@/lib/contact/validate";

export type Eb3Location = "vn" | "us";
export type Eb3UsStatus = "b1b2" | "f1" | "other_valid" | "expired" | "unknown";

export interface Eb3Answers {
  /** Label of the job the visitor picked ("Phụ bếp, ABC Foods, Texas"), or "" */
  job: string;
  full_name: string;
  phone: string;
  /** Email or WhatsApp, whichever the visitor typed */
  contact: string;
  location: Eb3Location | "";
  us_status: Eb3UsStatus | "";
  companions: number | "";
  /** Free text: "5, 12" */
  children_ages: string;
  consent: boolean;
}

export type Eb3Field = keyof Eb3Answers;
export type Eb3ErrorCode = "required" | "invalid";
export type Eb3Errors = Partial<Record<Eb3Field, Eb3ErrorCode>>;

export interface Eb3ContactPayload {
  full_name: string;
  phone: string;
  email: string;
  service_type: "eb3";
  message: string;
}

export const EB3_COMPANIONS_MAX = 10;
export const EB3_AGES_MAX = 100;
export const EB3_STEPS = 3;
const MIN_PHONE_DIGITS = 9;

// Staff-facing labels (Vietnamese) — not user-facing copy, so they stay here
// rather than in messages/*.json.
const LOCATION_LABEL: Record<Eb3Location, string> = { vn: "Việt Nam", us: "Mỹ" };
const US_STATUS_LABEL: Record<Eb3UsStatus, string> = {
  b1b2: "Du lịch B1/B2",
  f1: "Du học F-1",
  other_valid: "Diện khác còn hạn",
  expired: "Đã hết hạn",
  unknown: "Không rõ",
};

const digits = (s: string) => s.replace(/\D/g, "").length;
const isPhone = (s: string) => /^[+\d\s().-]+$/.test(s) && digits(s) >= MIN_PHONE_DIGITS && digits(s) <= 15;

export function emptyEb3Answers(): Eb3Answers {
  return {
    job: "", full_name: "", phone: "", contact: "", location: "", us_status: "", companions: "", children_ages: "", consent: false,
  };
}

/** Errors of one step, in the order the fields appear. Empty when it may continue. */
export function eb3StepErrors(a: Eb3Answers, step: number): Eb3Errors {
  const errors: Eb3Errors = {};
  if (step === 1) {
    if (!a.full_name.trim()) errors.full_name = "required";
    if (!a.phone.trim()) errors.phone = "required";
    else if (!isPhone(a.phone.trim())) errors.phone = "invalid";
    const contact = a.contact.trim();
    if (contact && !(contact.includes("@") ? EMAIL_RE.test(contact) : isPhone(contact))) errors.contact = "invalid";
  }
  if (step === 2) {
    // The rest of this step is optional: staff ask for it later.
    if (a.location === "") errors.location = "required";
    if (a.companions !== "" && (!Number.isInteger(a.companions) || a.companions < 0 || a.companions > EB3_COMPANIONS_MAX)) {
      errors.companions = "invalid";
    }
    if (a.children_ages.length > EB3_AGES_MAX) errors.children_ages = "invalid";
  }
  if (step === 3 && !a.consent) errors.consent = "required";
  return errors;
}

/** Assumes every step passed. Name, phone and email have their own columns. */
export function formatEb3Message(a: Eb3Answers): string {
  const lines = ["[EB-3 Screening]"];
  if (a.job) lines.push(`Việc quan tâm: ${a.job}`);
  const contact = a.contact.trim();
  if (contact && !contact.includes("@")) lines.push(`WhatsApp: ${contact}`);
  if (a.location) lines.push(`Nơi ở: ${LOCATION_LABEL[a.location]}`);
  if (a.location === "us" && a.us_status) {
    lines.push(`Tình trạng visa: ${US_STATUS_LABEL[a.us_status]}`);
    if (a.us_status === "expired") lines.push("⚠️ Visa đã hết hạn — cần xem kỹ");
  }
  if (a.companions !== "") lines.push(`Số người đi cùng: ${a.companions}`);
  const ages = a.children_ages.replace(/\s+/g, " ").trim();
  if (ages && a.companions !== 0) lines.push(`Tuổi các con: ${ages}`);
  return lines.join("\n");
}

export function buildEb3Payload(a: Eb3Answers): Eb3ContactPayload {
  const phone = a.phone.trim();
  const contact = a.contact.trim();
  return {
    full_name: a.full_name.trim(),
    // "0912…" from Vietnam becomes +84912…, so staff and ad matching read the right country.
    phone: a.location === "vn" ? (vnPhoneToE164(phone) ?? phone) : phone,
    email: contact.includes("@") ? contact : "",
    service_type: "eb3",
    message: formatEb3Message(a),
  };
}
