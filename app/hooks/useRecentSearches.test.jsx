import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useRecentSearches } from "./useRecentSearches";

const KEY = "movies-search:recent";

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(cleanup);

describe("useRecentSearches", () => {
  it("starts empty and adds trimmed terms to the front, persisting them", () => {
    const { result } = renderHook(() => useRecentSearches());
    expect(result.current.recents).toEqual([]);

    act(() => result.current.add("  Batman  "));
    expect(result.current.recents).toEqual(["Batman"]);
    expect(JSON.parse(window.localStorage.getItem(KEY))).toEqual(["Batman"]);

    act(() => result.current.add("Dune"));
    expect(result.current.recents).toEqual(["Dune", "Batman"]);
  });

  it("hydrates existing recents from storage", () => {
    window.localStorage.setItem(KEY, JSON.stringify(["Alien"]));
    const { result } = renderHook(() => useRecentSearches());
    expect(result.current.recents).toEqual(["Alien"]);
  });

  it("ignores empty, whitespace-only and non-string terms", () => {
    const { result } = renderHook(() => useRecentSearches());
    act(() => {
      result.current.add("");
      result.current.add("   ");
      result.current.add(null);
      result.current.add(42);
    });
    expect(result.current.recents).toEqual([]);
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it("dedupes case-insensitively and moves the term to the front", () => {
    const { result } = renderHook(() => useRecentSearches());
    act(() => {
      result.current.add("Batman");
      result.current.add("Dune");
      result.current.add("BATMAN");
    });
    expect(result.current.recents).toEqual(["BATMAN", "Dune"]);
  });

  it("caps the list at 8 entries", () => {
    const { result } = renderHook(() => useRecentSearches());
    act(() => {
      for (let i = 1; i <= 9; i += 1) result.current.add(`movie ${i}`);
    });
    expect(result.current.recents).toHaveLength(8);
    expect(result.current.recents[0]).toBe("movie 9");
    expect(result.current.recents).not.toContain("movie 1");
  });

  it("treats a non-array stored value as empty when adding", () => {
    window.localStorage.setItem(KEY, JSON.stringify(123));
    const { result } = renderHook(() => useRecentSearches());
    act(() => result.current.add("Dune"));
    expect(result.current.recents).toEqual(["Dune"]);
  });

  it("treats a non-array stored value as empty when removing", () => {
    window.localStorage.setItem(KEY, JSON.stringify("nope"));
    const { result } = renderHook(() => useRecentSearches());
    act(() => result.current.remove("x"));
    expect(result.current.recents).toEqual([]);
  });

  it("removes terms case-insensitively and ignores falsy input", () => {
    const { result } = renderHook(() => useRecentSearches());
    act(() => {
      result.current.add("Batman");
      result.current.add("Dune");
    });

    act(() => result.current.remove(""));
    expect(result.current.recents).toEqual(["Dune", "Batman"]);

    act(() => result.current.remove("BATMAN"));
    expect(result.current.recents).toEqual(["Dune"]);
  });

  it("clear empties the list and persists the empty array", () => {
    const { result } = renderHook(() => useRecentSearches());
    act(() => {
      result.current.add("Batman");
      result.current.add("Dune");
    });
    act(() => result.current.clear());
    expect(result.current.recents).toEqual([]);
    expect(JSON.parse(window.localStorage.getItem(KEY))).toEqual([]);
  });
});
