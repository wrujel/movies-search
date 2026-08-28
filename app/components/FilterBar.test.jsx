import { describe, it, expect, vi, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
  within,
} from "@testing-library/react";
import { useState } from "react";

import FilterBar from "./FilterBar";

afterEach(cleanup);

function Harness({
  initialSort = "off",
  initialYearRange = [null, null],
  initialType = "all",
  initialIncludeNoPoster = false,
  onSortChange,
  onYearRangeChange,
  onTypeChange,
  onIncludeNoPosterChange,
}) {
  const [sort, setSort] = useState(initialSort);
  const [yearRange, setYearRange] = useState(initialYearRange);
  const [type, setType] = useState(initialType);
  const [includeNoPoster, setIncludeNoPoster] = useState(initialIncludeNoPoster);
  return (
    <FilterBar
      sort={sort}
      onSortChange={(v) => {
        setSort(v);
        onSortChange?.(v);
      }}
      yearRange={yearRange}
      onYearRangeChange={(v) => {
        setYearRange(v);
        onYearRangeChange?.(v);
      }}
      type={type}
      onTypeChange={(v) => {
        setType(v);
        onTypeChange?.(v);
      }}
      includeNoPoster={includeNoPoster}
      onIncludeNoPosterChange={(v) => {
        setIncludeNoPoster(v);
        onIncludeNoPosterChange?.(v);
      }}
    />
  );
}

const sortToggle = () => screen.getByRole("button", { name: /sort/i });
const yearToggle = () => screen.getByRole("button", { name: /^year/i });
const typeToggle = () => screen.getByRole("button", { name: /type/i });
const posterToggle = () => screen.getByRole("button", { name: /no-poster/i });

describe("FilterBar default state", () => {
  it("renders inactive filters with no badge and no Clear button", () => {
    render(<Harness />);
    expect(sortToggle().textContent).toContain("None");
    expect(yearToggle().textContent).toContain("Any");
    expect(typeToggle().textContent).toContain("All");
    expect(posterToggle().getAttribute("aria-pressed")).toBe("false");
    expect(
      screen.queryByRole("button", { name: "Clear all filters" }),
    ).toBeNull();
  });

  it("tolerates missing optional callbacks", () => {
    render(<FilterBar sort="off" yearRange={[null, null]} onYearRangeChange={vi.fn()} />);
    fireEvent.click(sortToggle());
    fireEvent.click(screen.getByRole("option", { name: "Newest first" }));
    fireEvent.click(posterToggle());
    expect(posterToggle().getAttribute("aria-pressed")).toBe("false");
  });

  it("falls back to default labels for unknown sort/type values", () => {
    render(<Harness initialSort="bogus" initialType="bogus" />);
    expect(sortToggle().textContent).toContain("None");
    expect(typeToggle().textContent).toContain("All");
  });
});

describe("Sort dropdown", () => {
  it("opens, selects an option and reflects the active state", () => {
    const onSortChange = vi.fn();
    render(<Harness onSortChange={onSortChange} />);
    fireEvent.click(sortToggle());
    const dialog = screen.getByRole("dialog", { name: "Sort filter" });
    expect(dialog.style.width).toBe("220px");
    expect(sortToggle().getAttribute("aria-expanded")).toBe("true");
    expect(
      screen.getByRole("option", { name: "Newest first" }).getAttribute("aria-selected"),
    ).toBe("false");
    fireEvent.click(screen.getByRole("option", { name: "Newest first" }));
    expect(onSortChange).toHaveBeenCalledWith("desc");
    // dropdown stays open, selection and toggle label update
    expect(
      screen.getByRole("option", { name: "Newest first" }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(sortToggle().textContent).toContain("Newest first");
    expect(screen.getByText("1")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Clear all filters" })).toBeTruthy();
  });

  it("closes when the toggle is clicked again", async () => {
    render(<Harness />);
    fireEvent.click(sortToggle());
    expect(screen.getByRole("dialog", { name: "Sort filter" })).toBeTruthy();
    fireEvent.click(sortToggle());
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Sort filter" })).toBeNull(),
    );
    expect(sortToggle().getAttribute("aria-expanded")).toBe("false");
  });

  it("closes on outside pointer-down", async () => {
    render(<Harness />);
    fireEvent.click(sortToggle());
    expect(screen.getByRole("dialog", { name: "Sort filter" })).toBeTruthy();
    fireEvent.mouseDown(document.body);
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Sort filter" })).toBeNull(),
    );
  });
});

describe("Type dropdown", () => {
  it("selects a type filter", () => {
    const onTypeChange = vi.fn();
    render(<Harness onTypeChange={onTypeChange} />);
    fireEvent.click(typeToggle());
    fireEvent.click(screen.getByRole("option", { name: "Movies" }));
    expect(onTypeChange).toHaveBeenCalledWith("movie");
    expect(typeToggle().textContent).toContain("Movies");
    expect(
      screen.getByRole("option", { name: "Movies" }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByText("1")).toBeTruthy();
  });
});

describe("Year dropdown", () => {
  it("applies a decade preset and marks it active", () => {
    const onYearRangeChange = vi.fn();
    render(<Harness onYearRangeChange={onYearRangeChange} />);
    fireEvent.click(yearToggle());
    const dialog = screen.getByRole("dialog", { name: "Year filter" });
    expect(dialog.style.width).toBe("296px");
    // no range yet: panel-level Clear hidden, "All years" active
    expect(within(dialog).queryByRole("button", { name: "Clear" })).toBeNull();
    expect(
      within(dialog).getByRole("button", { name: "All years" }).getAttribute("aria-pressed"),
    ).toBe("true");
    fireEvent.click(within(dialog).getByRole("button", { name: "2020s" }));
    expect(onYearRangeChange).toHaveBeenCalledWith([2020, 2029]);
    expect(yearToggle().textContent).toContain("2020s");
    expect(
      within(dialog).getByRole("button", { name: "2020s" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      within(dialog).getByRole("button", { name: "All years" }).getAttribute("aria-pressed"),
    ).toBe("false");
    expect(within(dialog).getByRole("button", { name: "Clear" })).toBeTruthy();
  });

  it("resets the range via the All years preset", () => {
    const onYearRangeChange = vi.fn();
    render(
      <Harness initialYearRange={[2020, 2029]} onYearRangeChange={onYearRangeChange} />,
    );
    fireEvent.click(yearToggle());
    const dialog = screen.getByRole("dialog", { name: "Year filter" });
    fireEvent.click(within(dialog).getByRole("button", { name: "All years" }));
    expect(onYearRangeChange).toHaveBeenCalledWith([null, null]);
    expect(yearToggle().textContent).toContain("Any");
    expect(
      within(dialog).getByRole("button", { name: "All years" }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("shows a custom range label and clears it from the panel", () => {
    const onYearRangeChange = vi.fn();
    render(
      <Harness initialYearRange={[2000, 2010]} onYearRangeChange={onYearRangeChange} />,
    );
    expect(yearToggle().textContent).toContain("2000–2010");
    fireEvent.click(yearToggle());
    const dialog = screen.getByRole("dialog", { name: "Year filter" });
    // a custom range activates no preset
    for (const label of ["All years", "2020s", "2010s", "2000s", "90s", "80s"]) {
      expect(
        within(dialog).getByRole("button", { name: label }).getAttribute("aria-pressed"),
      ).toBe("false");
    }
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear" }));
    expect(onYearRangeChange).toHaveBeenCalledWith([null, null]);
    expect(yearToggle().textContent).toContain("Any");
  });

  it("edits the range through the custom From/To inputs", () => {
    const onYearRangeChange = vi.fn();
    render(<Harness onYearRangeChange={onYearRangeChange} />);
    fireEvent.click(yearToggle());
    const dialog = screen.getByRole("dialog", { name: "Year filter" });
    fireEvent.change(within(dialog).getByLabelText("From year"), {
      target: { value: "2001" },
    });
    expect(onYearRangeChange).toHaveBeenCalledWith([2001, null]);
    expect(yearToggle().textContent).toContain("From 2001");
    fireEvent.change(within(dialog).getByLabelText("To year"), {
      target: { value: "2005" },
    });
    expect(onYearRangeChange).toHaveBeenCalledWith([2001, 2005]);
    expect(yearToggle().textContent).toContain("2001–2005");
  });

  it("labels a to-only range", () => {
    render(<Harness initialYearRange={[null, 2005]} />);
    expect(yearToggle().textContent).toContain("Until 2005");
  });
});

describe("No-poster toggle", () => {
  it("toggles on and off", () => {
    const onIncludeNoPosterChange = vi.fn();
    render(<Harness onIncludeNoPosterChange={onIncludeNoPosterChange} />);
    fireEvent.click(posterToggle());
    expect(onIncludeNoPosterChange).toHaveBeenCalledWith(true);
    expect(posterToggle().getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(posterToggle());
    expect(onIncludeNoPosterChange).toHaveBeenCalledWith(false);
    expect(posterToggle().getAttribute("aria-pressed")).toBe("false");
  });
});

describe("Clear all", () => {
  it("resets every filter and reports each change", async () => {
    const spies = {
      onSortChange: vi.fn(),
      onYearRangeChange: vi.fn(),
      onTypeChange: vi.fn(),
      onIncludeNoPosterChange: vi.fn(),
    };
    render(
      <Harness
        initialSort="desc"
        initialYearRange={[2020, 2029]}
        initialType="movie"
        initialIncludeNoPoster={true}
        {...spies}
      />,
    );
    expect(screen.getByText("4")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear all filters" }));
    expect(spies.onYearRangeChange).toHaveBeenCalledWith([null, null]);
    expect(spies.onSortChange).toHaveBeenCalledWith("off");
    expect(spies.onTypeChange).toHaveBeenCalledWith("all");
    expect(spies.onIncludeNoPosterChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText("4")).toBeNull();
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Clear all filters" }),
      ).toBeNull(),
    );
  });

  it("works when only the year-range callback is provided", () => {
    const onYearRangeChange = vi.fn();
    render(
      <FilterBar sort="off" yearRange={[2000, 2010]} onYearRangeChange={onYearRangeChange} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Clear all filters" }));
    expect(onYearRangeChange).toHaveBeenCalledWith([null, null]);
  });
});
