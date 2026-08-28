import { afterEach, describe, it, expect } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import Hero from "./Hero";

afterEach(cleanup);

const SUBTITLE = /Search millions of films and TV shows/;

describe("Hero", () => {
  it("renders expanded by default, with the subtitle", () => {
    const { container } = render(<Hero />);
    expect(screen.getByText("Powered by OMDB")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    expect(screen.getByText(SUBTITLE)).toBeTruthy();
    expect(container.firstChild.className).toContain("pt-16 pb-8");
  });

  it("hides the subtitle and compacts the padding when collapsed", () => {
    const { container } = render(<Hero collapsed />);
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    expect(screen.queryByText(SUBTITLE)).toBeNull();
    expect(container.firstChild.className).toContain("pt-6 pb-2");
  });

  it("renders the subtitle again when expanded explicitly", () => {
    const { container } = render(<Hero collapsed={false} />);
    expect(screen.getByText(SUBTITLE)).toBeTruthy();
    expect(container.firstChild.className).toContain("pt-16 pb-8");
  });
});
