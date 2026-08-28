import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { Film } from "lucide-react";
import { SelectChip, RemovableChip } from "./Chip";

afterEach(cleanup);

describe("SelectChip", () => {
  it("renders the label, reflects the unselected state and fires onClick", () => {
    const onClick = vi.fn();
    const { container } = render(
      <SelectChip label="Movies" selected={false} onClick={onClick} />,
    );
    const btn = screen.getByRole("button", { name: "Movies" });
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    // no check icon when unselected
    expect(container.querySelectorAll("svg")).toHaveLength(0);
    expect(btn.className).toContain("border-border/70");
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("shows the check icon and pressed state when selected", () => {
    const { container } = render(
      <SelectChip label="Movies" selected onClick={() => {}} />,
    );
    const btn = screen.getByRole("button", { name: "Movies" });
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(btn.className).toContain("border-accent");
  });

  it("renders the optional leading icon", () => {
    const { container } = render(
      <SelectChip label="Films" selected={false} icon={Film} onClick={() => {}} />,
    );
    expect(container.querySelectorAll("svg")).toHaveLength(1);
  });

  it("applies the small sizing", () => {
    render(<SelectChip label="S" selected={false} size="sm" onClick={() => {}} />);
    expect(screen.getByRole("button").className).toContain("px-2.5 py-1 text-xs");
  });

  it("applies the default sizing and styles the disabled state", () => {
    render(<SelectChip label="M" selected={false} disabled onClick={() => {}} />);
    const btn = screen.getByRole("button");
    expect(btn.disabled).toBe(true);
    expect(btn.className).toContain("px-3 py-1.5 text-xs");
    expect(btn.className).toContain("opacity-60");
  });
});

describe("RemovableChip", () => {
  it("renders the label and calls onRemove from the remove button", () => {
    const onRemove = vi.fn();
    render(<RemovableChip label="2020" onRemove={onRemove} />);
    expect(screen.getByText("2020")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove 2020" }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it("renders the optional icon next to the label", () => {
    const { container } = render(
      <RemovableChip label="Sci-Fi" icon={Film} onRemove={() => {}} />,
    );
    // leading icon + the X of the remove button
    expect(container.querySelectorAll("svg")).toHaveLength(2);
  });

  it("renders only the remove button icon without a leading icon", () => {
    const { container } = render(<RemovableChip label="Sci-Fi" onRemove={() => {}} />);
    expect(container.querySelectorAll("svg")).toHaveLength(1);
  });
});
