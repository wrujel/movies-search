import { describe, it, expect, vi, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import { useState } from "react";

import { YearRangeInput, YEAR_MIN, YEAR_MAX } from "./YearRangePicker";

afterEach(cleanup);

const TODAY = new Date().getFullYear();
const TODAY_DECADE = Math.floor(TODAY / 10) * 10;

function Harness({
  initialFrom = null,
  initialTo = null,
  disabled,
  onFromChange,
  onToChange,
}) {
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  return (
    <YearRangeInput
      from={from}
      to={to}
      onFromChange={(v) => {
        setFrom(v);
        onFromChange?.(v);
      }}
      onToChange={(v) => {
        setTo(v);
        onToChange?.(v);
      }}
      disabled={disabled}
    />
  );
}

/**
 * jsdom sanitizes type="number" values on assignment, so an invalid non-empty
 * string can never reach the handlers through the normal setter. Switch the
 * input to text and bypass React's value tracker (which wraps the instance
 * setter) to simulate what Firefox users can actually type.
 */
function setRawValue(input, value) {
  input.type = "text";
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(
    input,
    value,
  );
}

describe("YearRangeInput rendering", () => {
  it("renders empty fields with Any placeholder when both years are null", () => {
    render(<Harness />);
    const from = screen.getByLabelText("From year");
    const to = screen.getByLabelText("To year");
    expect(from.value).toBe("");
    expect(to.value).toBe("");
    expect(from.placeholder).toBe("Any");
  });

  it("renders the current values when set", () => {
    render(<Harness initialFrom={2001} initialTo={2005} />);
    expect(screen.getByLabelText("From year").value).toBe("2001");
    expect(screen.getByLabelText("To year").value).toBe("2005");
  });

  it("disables both fields and dims the group when disabled", () => {
    render(<Harness disabled />);
    const group = screen.getByRole("group", { name: "Filter by year range" });
    expect(group.className).toContain("opacity-60");
    expect(screen.getByLabelText("From year").disabled).toBe(true);
    expect(screen.getByLabelText("To year").disabled).toBe(true);
    const chevron = screen.getByLabelText("Open From year picker");
    expect(chevron.disabled).toBe(true);
    fireEvent.click(chevron);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("YearField text input", () => {
  it("commits a typed year as a number", () => {
    const onFromChange = vi.fn();
    render(<Harness onFromChange={onFromChange} />);
    fireEvent.change(screen.getByLabelText("From year"), {
      target: { value: "2007" },
    });
    expect(onFromChange).toHaveBeenCalledWith(2007);
    expect(screen.getByLabelText("From year").value).toBe("2007");
  });

  it("clears the value when the input is emptied", () => {
    const onFromChange = vi.fn();
    render(<Harness initialFrom={2007} onFromChange={onFromChange} />);
    fireEvent.change(screen.getByLabelText("From year"), {
      target: { value: "" },
    });
    expect(onFromChange).toHaveBeenCalledWith(null);
    expect(screen.getByLabelText("From year").value).toBe("");
  });

  it("ignores non-numeric input while typing", () => {
    const onFromChange = vi.fn();
    render(<Harness onFromChange={onFromChange} />);
    const from = screen.getByLabelText("From year");
    setRawValue(from, "abc");
    fireEvent.change(from);
    expect(onFromChange).not.toHaveBeenCalled();
  });

  it("does nothing on blur when the field is empty", () => {
    const onFromChange = vi.fn();
    render(<Harness onFromChange={onFromChange} />);
    fireEvent.blur(screen.getByLabelText("From year"));
    expect(onFromChange).not.toHaveBeenCalled();
  });

  it("clears the value on blur when the text is not a number", () => {
    const onFromChange = vi.fn();
    render(<Harness onFromChange={onFromChange} />);
    const from = screen.getByLabelText("From year");
    setRawValue(from, "abc");
    fireEvent.blur(from);
    expect(onFromChange).toHaveBeenCalledWith(null);
  });

  it("clamps to YEAR_MIN on blur", () => {
    const onFromChange = vi.fn();
    render(<Harness onFromChange={onFromChange} />);
    const from = screen.getByLabelText("From year");
    fireEvent.change(from, { target: { value: "1800" } });
    fireEvent.blur(from);
    expect(onFromChange).toHaveBeenLastCalledWith(YEAR_MIN);
    expect(from.value).toBe(String(YEAR_MIN));
  });

  it("clamps to YEAR_MAX on blur", () => {
    const onToChange = vi.fn();
    render(<Harness onToChange={onToChange} />);
    const to = screen.getByLabelText("To year");
    fireEvent.change(to, { target: { value: "9999" } });
    fireEvent.blur(to);
    expect(onToChange).toHaveBeenLastCalledWith(YEAR_MAX);
    expect(to.value).toBe(String(YEAR_MAX));
  });

  it("leaves an in-range year untouched on blur", () => {
    const onFromChange = vi.fn();
    render(<Harness onFromChange={onFromChange} />);
    const from = screen.getByLabelText("From year");
    fireEvent.change(from, { target: { value: "2007" } });
    onFromChange.mockClear();
    fireEvent.blur(from);
    expect(onFromChange).not.toHaveBeenCalled();
    expect(from.value).toBe("2007");
  });
});

describe("YearField picker dropdown", () => {
  it("toggles the picker open and closed via the chevron", async () => {
    render(<Harness initialFrom={2005} />);
    const chevron = screen.getByLabelText("Open From year picker");
    expect(chevron.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(chevron);
    expect(chevron.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("dialog").textContent).toContain("2000 – 2009");
    fireEvent.click(chevron);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(chevron.getAttribute("aria-expanded")).toBe("false");
  });

  it("closes on outside pointer-down", async () => {
    render(<Harness initialFrom={2005} />);
    fireEvent.click(screen.getByLabelText("Open From year picker"));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.mouseDown(document.body);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("marks the current value and selects another year", async () => {
    const onFromChange = vi.fn();
    render(<Harness initialFrom={2005} onFromChange={onFromChange} />);
    fireEvent.click(screen.getByLabelText("Open From year picker"));
    expect(
      screen.getByRole("button", { name: "2005" }).getAttribute("aria-pressed"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "2007" }));
    expect(onFromChange).toHaveBeenCalledWith(2007);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("seeds the decade from today when no value is set and hides Clear", () => {
    render(<Harness />);
    fireEvent.click(screen.getByLabelText("Open From year picker"));
    expect(screen.getByRole("dialog").textContent).toContain(
      `${TODAY_DECADE} – ${TODAY_DECADE + 9}`,
    );
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
  });

  it("clears the value from the picker", async () => {
    const onFromChange = vi.fn();
    render(<Harness initialFrom={2005} onFromChange={onFromChange} />);
    fireEvent.click(screen.getByLabelText("Open From year picker"));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(onFromChange).toHaveBeenCalledWith(null);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("navigates between decades", () => {
    render(<Harness initialFrom={2005} />);
    fireEvent.click(screen.getByLabelText("Open From year picker"));
    fireEvent.click(screen.getByLabelText("Next decade"));
    expect(screen.getByRole("dialog").textContent).toContain("2010 – 2019");
    fireEvent.click(screen.getByLabelText("Previous decade"));
    expect(screen.getByRole("dialog").textContent).toContain("2000 – 2009");
  });

  it("disables Previous decade at the minimum decade", () => {
    render(<Harness initialFrom={YEAR_MIN + 5} />);
    fireEvent.click(screen.getByLabelText("Open From year picker"));
    const prev = screen.getByLabelText("Previous decade");
    expect(prev.disabled).toBe(true);
    fireEvent.click(prev);
    expect(screen.getByRole("dialog").textContent).toContain("1900 – 1909");
  });

  it("disables Next decade at the maximum decade", () => {
    render(<Harness initialFrom={YEAR_MAX} />);
    fireEvent.click(screen.getByLabelText("Open From year picker"));
    const next = screen.getByLabelText("Next decade");
    expect(next.disabled).toBe(true);
    fireEvent.click(next);
    expect(screen.getByRole("dialog").textContent).toContain(
      `${TODAY_DECADE} – ${TODAY_DECADE + 9}`,
    );
  });

  it("caps the From picker at the To year", () => {
    const onFromChange = vi.fn();
    render(<Harness initialTo={2000} onFromChange={onFromChange} />);
    fireEvent.click(screen.getByLabelText("Open From year picker"));
    expect(screen.getByRole("dialog").textContent).toContain("2000 – 2009");
    const capped = screen.getByRole("button", { name: "2005" });
    expect(capped.disabled).toBe(true);
    fireEvent.click(capped);
    expect(onFromChange).not.toHaveBeenCalled();
    // in range but outside the displayed decade
    fireEvent.click(screen.getByRole("button", { name: "1999" }));
    expect(onFromChange).toHaveBeenCalledWith(1999);
  });

  it("floors the To picker at the From year", () => {
    const onToChange = vi.fn();
    render(<Harness initialFrom={2020} initialTo={2025} onToChange={onToChange} />);
    fireEvent.click(screen.getByLabelText("Open To year picker"));
    expect(screen.getByRole("dialog").textContent).toContain("2020 – 2029");
    const floored = screen.getByRole("button", { name: "2019" });
    expect(floored.disabled).toBe(true);
    fireEvent.click(floored);
    expect(onToChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "2021" }));
    expect(onToChange).toHaveBeenCalledWith(2021);
  });

  it("uses the full range in the To picker when From is unset", () => {
    const onToChange = vi.fn();
    render(<Harness onToChange={onToChange} />);
    fireEvent.click(screen.getByLabelText("Open To year picker"));
    const thisYear = screen.getByRole("button", { name: String(TODAY) });
    expect(thisYear.disabled).toBe(false);
    fireEvent.click(thisYear);
    expect(onToChange).toHaveBeenCalledWith(TODAY);
  });
});
