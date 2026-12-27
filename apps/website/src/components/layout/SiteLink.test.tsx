// @vitest-environment jsdom
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import SiteLink from "./SiteLink";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const href = () => screen.getByText("About").getAttribute("href");

describe("SiteLink", () => {
  it("is an ordinary link on the main site", () => {
    render(<SiteLink href="/vi/about">About</SiteLink>);
    expect(href()).toBe("/vi/about");
  });

  it("points to the main site when the page is open on the EB-3 subdomain", () => {
    vi.stubGlobal("location", { ...window.location, host: "eb3.mannaos.com" });
    render(<SiteLink href="/vi/about">About</SiteLink>);
    expect(href()).toBe("https://www.mannaos.com/vi/about");
  });

  // Both addresses share one prerendered page, so its HTML must not depend on the host.
  it("renders the same HTML on the server for both addresses", () => {
    vi.stubGlobal("location", { ...window.location, host: "eb3.mannaos.com" });
    expect(renderToString(<SiteLink href="/vi/about">About</SiteLink>)).toContain('href="/vi/about"');
  });
});
