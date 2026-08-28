import { afterEach, describe, it, expect } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import Spinner, { SkeletonCard } from "./Spinner";

afterEach(cleanup);

describe("Spinner", () => {
  it("renders a status with the default size and label", () => {
    render(<Spinner />);
    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-label")).toBe("Loading");
    expect(status.style.width).toBe("24px");
    expect(status.style.height).toBe("24px");
  });

  it("accepts a custom size, label and className", () => {
    render(<Spinner size={40} label="Searching" className="text-accent" />);
    const status = screen.getByRole("status", { name: "Searching" });
    expect(status.style.width).toBe("40px");
    expect(status.style.height).toBe("40px");
    expect(status.className).toContain("text-accent");
  });
});

describe("SkeletonCard", () => {
  it("renders three skeleton placeholders", () => {
    const { container } = render(<SkeletonCard />);
    expect(container.querySelectorAll(".skeleton")).toHaveLength(3);
  });
});
