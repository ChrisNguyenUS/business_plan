import { describe, expect, it } from "vitest";
import { buildEb3Payload, eb3StepErrors, emptyEb3Answers, formatEb3Message, type Eb3Answers } from "./eb3-screening";

const vn = (over: Partial<Eb3Answers> = {}): Eb3Answers => ({
  ...emptyEb3Answers(), full_name: "Nguyễn Văn An", phone: "0912 345 678", location: "vn", consent: true, ...over,
});
const us = (over: Partial<Eb3Answers> = {}) => vn({ phone: "(346) 555-0123", location: "us", us_status: "b1b2", ...over });

describe("eb3StepErrors", () => {
  it("accepts the shortest answer at every step", () => {
    for (const step of [1, 2, 3]) {
      expect(eb3StepErrors(vn(), step)).toEqual({});
      expect(eb3StepErrors(us({ us_status: "" }), step)).toEqual({});
    }
  });
  it("asks for the required fields of each step only", () => {
    const empty = emptyEb3Answers();
    expect(eb3StepErrors(empty, 1)).toEqual({ full_name: "required", phone: "required" });
    expect(eb3StepErrors(empty, 2)).toEqual({ location: "required" });
    expect(eb3StepErrors(empty, 3)).toEqual({ consent: "required" });
    expect(eb3StepErrors(vn({ full_name: " " }), 1)).toEqual({ full_name: "required" });
  });
  it("checks the phone number", () => {
    for (const phone of ["555-0123", "abc 0912345678", "1234567890123456"]) {
      expect(eb3StepErrors(vn({ phone }), 1)).toEqual({ phone: "invalid" });
    }
    expect(eb3StepErrors(vn({ phone: "+84 912.345.678" }), 1)).toEqual({});
  });
  it("takes an email or a WhatsApp number, not other text", () => {
    expect(eb3StepErrors(vn({ contact: "an@example.com" }), 1)).toEqual({});
    expect(eb3StepErrors(vn({ contact: "+84 912 345 678" }), 1)).toEqual({});
    expect(eb3StepErrors(vn({ contact: "an@" }), 1)).toEqual({ contact: "invalid" });
    expect(eb3StepErrors(vn({ contact: "an nguyen" }), 1)).toEqual({ contact: "invalid" });
  });
  it("bounds the family fields", () => {
    expect(eb3StepErrors(vn({ companions: 10 }), 2)).toEqual({});
    expect(eb3StepErrors(vn({ companions: 11 }), 2)).toEqual({ companions: "invalid" });
    expect(eb3StepErrors(vn({ children_ages: "1".repeat(101) }), 2)).toEqual({ children_ages: "invalid" });
  });
});

describe("formatEb3Message", () => {
  it("writes the answers in a fixed order", () => {
    expect(formatEb3Message(us({ job: "Phụ bếp, ABC Foods, Texas", contact: "346 555 0123", us_status: "expired", companions: 3, children_ages: " 5,  12 " }))).toBe(
      [
        "[EB-3 Screening]",
        "Việc quan tâm: Phụ bếp, ABC Foods, Texas",
        "WhatsApp: 346 555 0123",
        "Nơi ở: Mỹ",
        "Tình trạng visa: Đã hết hạn",
        "⚠️ Visa đã hết hạn — cần xem kỹ",
        "Số người đi cùng: 3",
        "Tuổi các con: 5, 12",
      ].join("\n"),
    );
  });
  it("leaves out what was not answered, and a stale US status", () => {
    expect(formatEb3Message(vn({ us_status: "expired" }))).toBe("[EB-3 Screening]\nNơi ở: Việt Nam");
  });
});

describe("buildEb3Payload", () => {
  it("gives a Vietnamese number its country code and puts an email in its column", () => {
    expect(buildEb3Payload(vn({ contact: " an@example.com " }))).toEqual({
      full_name: "Nguyễn Văn An", phone: "+84912345678", email: "an@example.com", service_type: "eb3",
      message: "[EB-3 Screening]\nNơi ở: Việt Nam",
    });
  });
  it("keeps a US number as typed", () => {
    expect(buildEb3Payload(us()).phone).toBe("(346) 555-0123");
  });
});
