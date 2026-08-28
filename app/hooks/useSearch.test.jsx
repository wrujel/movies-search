import { describe, it, expect, afterEach } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useSearch } from "./useSearch";

afterEach(cleanup);

describe("useSearch", () => {
  it("starts with an empty query and no error", () => {
    const { result } = renderHook(() => useSearch());
    expect(result.current.query).toBe("");
    expect(result.current.error).toBeNull();
  });

  it("updates the query and derives the validation error", () => {
    const { result } = renderHook(() => useSearch());

    act(() => result.current.setQuery("ba"));
    expect(result.current.query).toBe("ba");
    expect(result.current.error).toBe("Please enter at least 3 characters");

    act(() => result.current.setQuery("ba$t"));
    expect(result.current.error).toBe("Please remove special characters");

    act(() => result.current.setQuery("batman"));
    expect(result.current.query).toBe("batman");
    expect(result.current.error).toBeNull();
  });
});
