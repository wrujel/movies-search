import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useLocalStorage } from "./useLocalStorage";

const KEY = "useLocalStorage:test";

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("useLocalStorage", () => {
  it("starts from initialValue and only writes on explicit updates", () => {
    const { result } = renderHook(() => useLocalStorage(KEY, "initial"));
    expect(result.current[0]).toBe("initial");
    // First render must not wipe/overwrite storage.
    expect(window.localStorage.getItem(KEY)).toBeNull();

    act(() => result.current[1]("next"));
    expect(result.current[0]).toBe("next");
    expect(JSON.parse(window.localStorage.getItem(KEY))).toBe("next");
  });

  it("accepts a functional updater", () => {
    const { result } = renderHook(() => useLocalStorage(KEY, 1));
    act(() => result.current[1]((prev) => prev + 1));
    expect(result.current[0]).toBe(2);
    expect(JSON.parse(window.localStorage.getItem(KEY))).toBe(2);
  });

  it("hydrates from storage after mount", () => {
    window.localStorage.setItem(KEY, JSON.stringify(["a", "b"]));
    const { result } = renderHook(() => useLocalStorage(KEY, []));
    expect(result.current[0]).toEqual(["a", "b"]);
  });

  it("falls back to initialValue when storage holds corrupt JSON", () => {
    window.localStorage.setItem(KEY, "{not json");
    const { result } = renderHook(() => useLocalStorage(KEY, "fallback"));
    expect(result.current[0]).toBe("fallback");
  });

  it("still updates state when localStorage.setItem throws (quota/private mode)", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    const { result } = renderHook(() => useLocalStorage(KEY, "a"));
    act(() => result.current[1]("b"));
    expect(result.current[0]).toBe("b");
  });

  it("syncs state from other tabs via the storage event", () => {
    const { result } = renderHook(() => useLocalStorage(KEY, "initial"));
    act(() => {
      window.localStorage.setItem(KEY, JSON.stringify("from-other-tab"));
      window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    });
    expect(result.current[0]).toBe("from-other-tab");
  });

  it("ignores storage events for other keys", () => {
    const { result } = renderHook(() => useLocalStorage(KEY, "initial"));
    act(() => {
      window.localStorage.setItem("other-key", JSON.stringify("x"));
      window.dispatchEvent(new StorageEvent("storage", { key: "other-key" }));
    });
    expect(result.current[0]).toBe("initial");
  });

  it("falls back to initialValue when the key is removed in another tab", () => {
    window.localStorage.setItem(KEY, JSON.stringify("stored"));
    const { result } = renderHook(() => useLocalStorage(KEY, "initial"));
    expect(result.current[0]).toBe("stored");

    act(() => {
      window.localStorage.removeItem(KEY);
      window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    });
    expect(result.current[0]).toBe("initial");
  });

  it("returns the fallback from read() when window is undefined (SSR guard)", () => {
    const realWindow = window;
    const { result } = renderHook(() => useLocalStorage(KEY, "initial"));
    act(() => result.current[1]("stored"));
    expect(result.current[0]).toBe("stored");

    // Simulate SSR for exactly one global access: the first read of `window`
    // after arming (the `typeof window` check inside read()) gets undefined,
    // then the real window is restored so React's internals keep working.
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
    let ssr = false;
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      get() {
        if (ssr) {
          ssr = false;
          return undefined;
        }
        return realWindow;
      },
    });
    try {
      const event = new StorageEvent("storage", { key: KEY });
      act(() => {
        ssr = true;
        realWindow.dispatchEvent(event);
      });
      // read() hit the SSR guard, so the sync fell back to the initial value.
      expect(result.current[0]).toBe("initial");
    } finally {
      if (descriptor) Object.defineProperty(globalThis, "window", descriptor);
      else delete globalThis.window;
    }
  });

  it("stops listening for storage events after unmount", () => {
    const { result, unmount } = renderHook(() =>
      useLocalStorage(KEY, "initial"),
    );
    unmount();
    act(() => {
      window.localStorage.setItem(KEY, JSON.stringify("late"));
      window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    });
    expect(result.current[0]).toBe("initial");
  });
});
