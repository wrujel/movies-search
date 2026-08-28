import { describe, it, expect, afterEach, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useDebouncedCallback } from "./useDebouncedCallback";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useDebouncedCallback", () => {
  it("debounces calls with the default 300ms delay, firing only the last one", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const { result } = renderHook(() => useDebouncedCallback(fn));

    act(() => {
      result.current("a");
      result.current("b");
      result.current("c");
    });
    expect(fn).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(299));
    expect(fn).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith("c");
  });

  it("honours a custom delay", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const { result } = renderHook(() => useDebouncedCallback(fn, 100));
    act(() => result.current());
    act(() => vi.advanceTimersByTime(99));
    expect(fn).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("keeps a stable identity for the same delay, re-creating only when delay changes", () => {
    const fn = vi.fn();
    const { result, rerender } = renderHook(
      ({ delay }) => useDebouncedCallback(fn, delay),
      { initialProps: { delay: 100 } },
    );
    const first = result.current;
    rerender({ delay: 100 });
    expect(result.current).toBe(first);
    rerender({ delay: 250 });
    expect(result.current).not.toBe(first);
  });

  it("always invokes the latest callback (no stale closures)", () => {
    vi.useFakeTimers();
    const first = vi.fn();
    const second = vi.fn();
    const { result, rerender } = renderHook(
      ({ cb }) => useDebouncedCallback(cb, 100),
      { initialProps: { cb: first } },
    );
    rerender({ cb: second });
    act(() => result.current("x"));
    act(() => vi.advanceTimersByTime(100));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith("x");
  });

  it("exposes cancel(), dropping the pending call", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const { result } = renderHook(() => useDebouncedCallback(fn, 100));
    act(() => result.current());
    act(() => result.current.cancel());
    act(() => vi.advanceTimersByTime(1000));
    expect(fn).not.toHaveBeenCalled();
  });

  it("cancels pending calls on unmount", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const { result, unmount } = renderHook(() => useDebouncedCallback(fn, 100));
    act(() => result.current());
    unmount();
    act(() => vi.advanceTimersByTime(1000));
    expect(fn).not.toHaveBeenCalled();
  });

  it("tolerates a missing callback", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useDebouncedCallback(undefined, 100));
    act(() => result.current());
    expect(() => act(() => vi.advanceTimersByTime(100))).not.toThrow();
  });

  it("tolerates a debounced fn without cancel() on unmount", () => {
    const fn = vi.fn();
    const { result, unmount } = renderHook(() => useDebouncedCallback(fn, 100));
    delete result.current.cancel;
    expect(() => unmount()).not.toThrow();
  });
});
