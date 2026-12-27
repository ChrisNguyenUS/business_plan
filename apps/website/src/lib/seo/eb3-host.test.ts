import { describe, expect, it } from "vitest";
import { hrefOnEb3Host, isEb3Host, sitePathname } from "./eb3-host";

describe("isEb3Host", () => {
  it("is true for the EB-3 subdomain only", () => {
    expect(isEb3Host("eb3.mannaos.com")).toBe(true);
    expect(isEb3Host("eb3.localhost:3218")).toBe(true);
    for (const host of ["www.mannaos.com", "mannaos.com", "myeb3.mannaos.com", "", null, undefined]) {
      expect(isEb3Host(host)).toBe(false);
    }
  });
});

describe("hrefOnEb3Host", () => {
  it("keeps the EB-3 page on its short link, in both languages", () => {
    expect(hrefOnEb3Host("/en/services/immigration/eb3")).toBe("/en");
    expect(hrefOnEb3Host("/vi/services/immigration/eb3#eb3-jobs")).toBe("/vi#eb3-jobs");
  });

  it("sends every other page to the main site", () => {
    expect(hrefOnEb3Host("/vi")).toBe("https://www.mannaos.com/vi");
    expect(hrefOnEb3Host("/vi/about")).toBe("https://www.mannaos.com/vi/about");
    expect(hrefOnEb3Host("/vi/services/immigration")).toBe("https://www.mannaos.com/vi/services/immigration");
  });

  it("leaves anchors and full addresses alone", () => {
    expect(hrefOnEb3Host("#eb3-check")).toBe("#eb3-check");
    expect(hrefOnEb3Host("https://m.me/x")).toBe("https://m.me/x");
  });
});

describe("sitePathname", () => {
  it("names the page behind the short link", () => {
    expect(sitePathname("/vi", "eb3.mannaos.com")).toBe("/vi/services/immigration/eb3");
    expect(sitePathname("/vi/services/immigration/eb3", "eb3.mannaos.com")).toBe("/vi/services/immigration/eb3");
  });

  it("changes nothing on the main site or on the server", () => {
    expect(sitePathname("/vi", "www.mannaos.com")).toBe("/vi");
    expect(sitePathname("/vi", null)).toBe("/vi");
  });
});
