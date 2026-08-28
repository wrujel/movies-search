import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import EmptyState from "./EmptyState";

afterEach(cleanup);

describe("EmptyState", () => {
  it("shows the idle variant by default, with all suggestions", () => {
    render(<EmptyState />);
    expect(screen.getByText("Find something to watch")).toBeTruthy();
    expect(screen.getAllByRole("button")).toHaveLength(5);
    expect(screen.getByRole("button", { name: "Inception" })).toBeTruthy();
  });

  it("calls onSuggestionClick with the clicked suggestion", () => {
    const onSuggestionClick = vi.fn();
    render(<EmptyState variant="idle" onSuggestionClick={onSuggestionClick} />);
    fireEvent.click(screen.getByRole("button", { name: "Dune" }));
    expect(onSuggestionClick).toHaveBeenCalledTimes(1);
    expect(onSuggestionClick).toHaveBeenCalledWith("Dune");
  });

  it("shows the no-results variant and tolerates clicks without a handler", () => {
    render(<EmptyState variant="no-results" />);
    expect(screen.getByText("No matches found")).toBeTruthy();
    expect(
      screen.getByText("Try different keywords or check the spelling."),
    ).toBeTruthy();
    // no onSuggestionClick provided: clicking must not throw
    fireEvent.click(screen.getByRole("button", { name: "Parasite" }));
  });

  it("hides the suggestions for the no-matches variant", () => {
    render(<EmptyState variant="no-matches" />);
    expect(screen.getByText("No items match your filters")).toBeTruthy();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("shows the provided error message in the error variant", () => {
    render(<EmptyState variant="error" error="API quota exceeded" />);
    expect(screen.getByText("Something went wrong")).toBeTruthy();
    expect(screen.getByText("API quota exceeded")).toBeTruthy();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("falls back to a generic message when no error detail is given", () => {
    render(<EmptyState variant="error" />);
    expect(screen.getByText("Please try again in a moment.")).toBeTruthy();
  });
});
