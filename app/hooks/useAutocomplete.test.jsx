import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";
import { useAutocomplete } from "./useAutocomplete";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const DEBOUNCE_MS = 200;

function okJson(json) {
  return { ok: true, status: 200, json: async () => json };
}

function errJson(status, body) {
  return { ok: false, status, json: async () => body };
}

function makeAbortError() {
  const err = new Error("Aborted");
  err.name = "AbortError";
  return err;
}

// Builds a fetch stub whose promise rejects if the request's signal aborts,
// mirroring real fetch; `impl` decides when each request resolves.
function abortableFetch(impl) {
  return vi.fn(
    (url, { signal } = {}) =>
      new Promise((resolve, reject) => {
        if (signal?.aborted) {
          reject(makeAbortError());
          return;
        }
        signal?.addEventListener("abort", () => reject(makeAbortError()), {
          once: true,
        });
        impl(url, resolve, reject);
      }),
  );
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function titlesPayload(titles) {
  return {
    movies: titles.map((title, i) => ({
      id: `tt${i}`,
      title,
      year: "2000",
      poster: null,
      type: "movie",
    })),
    totalResults: titles.length,
  };
}

async function advanceDebounce(ms = DEBOUNCE_MS) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useAutocomplete", () => {
  it.each(["", "ab", "a**"])(
    "never fetches for the invalid query %p",
    async (query) => {
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);

      const { result, unmount } = renderHook(() =>
        useAutocomplete({ query }),
      );
      expect(result.current.suggestions).toEqual([]);
      expect(result.current.loading).toBe(false);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(result.current.suggestions).toEqual([]);
      unmount();
    },
  );

  it("fetches after the debounce and builds suggestions from the titles", async () => {
    const fetchMock = vi.fn(async () =>
      okJson(
        titlesPayload([
          "The Avengers",
          "Avengers Assemble",
          "Avengers: Endgame",
          null, // falsy titles are dropped
        ]),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() =>
      useAutocomplete({ query: "avengers", limit: 2 }),
    );
    // Nothing fires before the debounce elapses.
    expect(result.current.suggestions).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();

    await advanceDebounce();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/search?");
    expect(url).toContain("query=avengers");
    expect(url).toContain("page=1");
    expect(url).not.toContain("type="); // default type "all" is omitted
    expect(result.current.loading).toBe(false);
    expect(result.current.suggestions).toEqual(["Avengers", "Avengers:"]);
  });

  it("passes type and year to the request", async () => {
    const fetchMock = vi.fn(async () => okJson(titlesPayload(["Batman"])));
    vi.stubGlobal("fetch", fetchMock);

    renderHook(() =>
      useAutocomplete({ query: "batman", type: "movie", year: 2008 }),
    );
    await advanceDebounce();

    const [url] = fetchMock.mock.calls[0];
    expect(url).toContain("type=movie");
    expect(url).toContain("year=2008");
  });

  it("is loading while the request is in flight", async () => {
    const d = deferred();
    vi.stubGlobal("fetch", vi.fn(() => d.promise));

    const { result } = renderHook(() => useAutocomplete({ query: "loading" }));
    await advanceDebounce();
    expect(result.current.loading).toBe(true);
    expect(result.current.suggestions).toEqual([]);

    await act(async () => {
      d.resolve(okJson(titlesPayload(["Loading"])));
    });
    expect(result.current.loading).toBe(false);
    expect(result.current.suggestions).toEqual(["Loading"]);
  });

  it("debounces rapid query changes into a single request", async () => {
    const fetchMock = vi.fn(async () => okJson(titlesPayload(["Debounce"])));
    vi.stubGlobal("fetch", fetchMock);

    const { rerender } = renderHook(
      ({ query }) => useAutocomplete({ query }),
      { initialProps: { query: "deb" } },
    );
    rerender({ query: "debounce" });
    await advanceDebounce();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain("query=debounce");
  });

  it("clears suggestions as soon as the query becomes invalid", async () => {
    const fetchMock = vi.fn(async () => okJson(titlesPayload(["Alpha"])));
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(
      ({ query }) => useAutocomplete({ query }),
      { initialProps: { query: "alpha" } },
    );
    await advanceDebounce();
    expect(result.current.suggestions).toEqual(["Alpha"]);

    rerender({ query: "ab" });
    expect(result.current.suggestions).toEqual([]);
    expect(result.current.loading).toBe(false);
  });

  it("aborts the previous request when a new one starts, keeping old titles", async () => {
    const pending = new Map();
    const fetchMock = abortableFetch((url, resolve) => {
      pending.set(url, resolve);
    });
    vi.stubGlobal("fetch", fetchMock);

    // Same query throughout — only `type` changes — so the titles a completed
    // request delivered stay visible while follow-up requests race.
    const { result, rerender } = renderHook(
      ({ type }) => useAutocomplete({ query: "echo", type }),
      { initialProps: { type: "all" } },
    );
    await advanceDebounce();
    await act(async () => {
      pending.get(fetchMock.mock.calls[0][0])(okJson(titlesPayload(["Echo"])));
    });
    expect(result.current.suggestions).toEqual(["Echo"]);

    // Second request goes in flight…
    rerender({ type: "movie" });
    await advanceDebounce();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // …and a third aborts it before it resolves. The AbortError path must not
    // wipe the titles the first request already delivered.
    rerender({ type: "series" });
    await advanceDebounce();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result.current.suggestions).toEqual(["Echo"]);

    await act(async () => {
      pending.get(fetchMock.mock.calls[2][0])(
        okJson(titlesPayload(["Echo Valley"])),
      );
    });
    expect(result.current.suggestions).toEqual(["Echo", "Echo Valley"]);
    expect(result.current.loading).toBe(false);
  });

  it("clears titles when the request fails", async () => {
    const fetchMock = vi.fn(async (url) =>
      url.includes("query=victor")
        ? okJson(titlesPayload(["Victor"]))
        : errJson(400, { error: "Nope." }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(
      ({ query }) => useAutocomplete({ query }),
      { initialProps: { query: "victor" } },
    );
    await advanceDebounce();
    expect(result.current.suggestions).toEqual(["Victor"]);

    rerender({ query: "whiskey" });
    // The service layer retries failed requests (300ms + 600ms backoff)
    // before the error reaches the hook.
    await advanceDebounce(1200);
    expect(fetchMock).toHaveBeenCalledTimes(1 + 3);
    expect(result.current.suggestions).toEqual([]);
    expect(result.current.loading).toBe(false);
  });

  it("aborts the in-flight request on unmount", async () => {
    // Never resolves on its own; only the unmount abort settles it.
    vi.stubGlobal("fetch", abortableFetch(() => {}));

    const { result, unmount } = renderHook(() =>
      useAutocomplete({ query: "yankee" }),
    );
    await advanceDebounce();
    expect(result.current.loading).toBe(true);

    // Unmount aborts the controller; nothing rejects unhandled or throws.
    unmount();
  });
});
