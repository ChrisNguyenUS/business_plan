// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import messages from "@/messages/vi.json";
import Eb3ScreeningForm from "./Eb3ScreeningForm";
import { JobPickProvider } from "./eb3/JobPick";

const copy = messages.eb3.form;
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  render(<JobPickProvider jobs={[]}><Eb3ScreeningForm copy={copy} locale="vi" /></JobPickProvider>);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const next = () => fireEvent.click(screen.getByText(copy.next));
const type = (id: string, value: string) => fireEvent.change(document.getElementById(id)!, { target: { value } });

function toReview() {
  type("eb3-name", "An"); type("eb3-phone", "0912345678"); next();
  fireEvent.click(screen.getByText(copy.location_vn)); next();
}

describe("Eb3ScreeningForm", () => {
  it("stays on a step until its required fields are filled", () => {
    next();
    expect(screen.getAllByText(copy.error_required)).toHaveLength(2);
    expect(document.activeElement?.id).toBe("eb3-name");
  });

  it("sends once, after consent on the last step", async () => {
    fetchMock.mockResolvedValue({ ok: true });
    toReview();
    fireEvent.click(screen.getByText(copy.submit));
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(document.getElementById("eb3-consent")!);
    fireEvent.click(screen.getByText(copy.submit));
    await waitFor(() => screen.getByText(copy.success_title));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ full_name: "An", phone: "+84912345678", service_type: "eb3", locale: "vi" });
  });

  it("keeps the answers and says so when sending fails", async () => {
    fetchMock.mockResolvedValue({ ok: false });
    toReview();
    fireEvent.click(document.getElementById("eb3-consent")!);
    fireEvent.click(screen.getByText(copy.submit));
    await waitFor(() => screen.getByText(copy.error_submit));
    expect(screen.getByText("0912345678")).toBeTruthy();
  });
});
