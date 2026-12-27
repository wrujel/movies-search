import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";
import toast from "react-hot-toast";
import { useMovies } from "./useMovies";

vi.mock("react-hot-toast", () => ({ default: { error: vi.fn() } }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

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

// Fetch stub whose promise rejects when the request's signal aborts (like real
// fetch); `impl` decides when each request resolves — usually by storing the
// resolver in a map keyed by URL.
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

function pendingMapFetch() {
  const pending = new Map();
  const fetchMock = abortableFetch((url, resolve) => pending.set(url, resolve));
  return { pending, fetchMock };
}

const makeMovie = (id, year, poster = `https://img/${id}.jpg`) => ({
  id,
  title: `Movie ${id}`,
  year,
  poster,
  type: "movie",
});

const payload = (movies, totalResults = movies.length) => ({
  movies,
  totalResults,
});

// window.requestAnimationFrame is replaced with a manual queue so tests decide
// exactly when the coalesced broken-poster flush runs.
let rafQueue;
let originalRaf;

function flushRaf() {
  act(() => {
    const callbacks = rafQueue;
    rafQueue = [];
    for (const cb of callbacks) cb();
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  rafQueue = [];
  originalRaf = window.requestAnimationFrame;
  window.requestAnimationFrame = (cb) => {
    rafQueue.push(cb);
    return rafQueue.length;
  };
});

afterEach(() => {
  cleanup();
  window.requestAnimationFrame = originalRaf;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useMovies", () => {
  it("starts in an empty, idle state", () => {
    const { result } = renderHook(() =>
      useMovies({ query: "anything", sort: undefined, yearRange: undefined }),
    );
    expect(result.current.movies).toBeNull();
    expect(result.current.rawCount).toBe(0);
    expect(result.current.totalResults).toBe(0);
    expect(result.current.loading).toBe(false);
    expect(result.current.loadingMore).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.hasMore).toBe(false);
  });

  it("getMovies fetches page 1 and normalizes years", async () => {
    const fetchMock = vi.fn(async () =>
      okJson(payload([makeMovie("tt1", "2012"), makeMovie("tt2", "N/A")], 2)),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMovies({ query: "alpha" }));
    let returned;
    await act(async () => {
      returned = await result.current.getMovies({ query: "alpha" });
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toContain("query=alpha&page=1");
    expect(url).toContain("validate=1");
    expect(options.signal).toBeInstanceOf(AbortSignal);

    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.totalResults).toBe(2);
    expect(result.current.rawCount).toBe(2);
    expect(result.current.hasMore).toBe(false); // 2 of 2
    expect(result.current.movies.map((m) => m.id)).toEqual(["tt1", "tt2"]);
    expect(result.current.movies[0].yearNumber).toBe(2012);
    expect(result.current.movies[1].yearNumber).toBeNull();
    expect(returned.map((m) => m.id)).toEqual(["tt1", "tt2"]);
  });

  it("getMovies ignores a repeat of the same query+filters", async () => {
    const fetchMock = vi.fn(async () =>
      okJson(payload([makeMovie("tt1", "2000")], 1)),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMovies({ query: "bravo" }));
    await act(async () => {
      await result.current.getMovies({ query: "bravo" });
    });

    let second;
    await act(async () => {
      second = await result.current.getMovies({ query: "bravo" });
    });
    expect(second).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("includes year/type in the request and treats a type switch as a new search", async () => {
    const fetchMock = vi.fn(async () =>
      okJson(payload([makeMovie("tt1", "2008")], 1)),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(
      ({ year, type }) => useMovies({ query: "charlie", year, type }),
      { initialProps: { year: 2008, type: "movie" } },
    );
    await act(async () => {
      await result.current.getMovies({ query: "charlie" });
    });
    expect(fetchMock.mock.calls[0][0]).toContain("type=movie");
    expect(fetchMock.mock.calls[0][0]).toContain("year=2008");

    rerender({ year: 2008, type: "series" });
    await act(async () => {
      await result.current.getMovies({ query: "charlie" });
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toContain("type=series");
  });

  it("omits the type param when type is null", async () => {
    const fetchMock = vi.fn(async () =>
      okJson(payload([makeMovie("tt1", "2000")], 1)),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() =>
      useMovies({ query: "delta", type: null }),
    );
    await act(async () => {
      await result.current.getMovies({ query: "delta" });
    });
    expect(fetchMock.mock.calls[0][0]).not.toContain("type=");
  });

  it("surfaces request failures as error state + toast, with an empty list", async () => {
    const fetchMock = vi.fn(async () => errJson(400, { error: "Bad things." }));
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMovies({ query: "echo" }));
    let returned;
    await act(async () => {
      const p = result.current.getMovies({ query: "echo" });
      // The service layer retries failures (300ms + 600ms backoff) before
      // giving up with a generic network-error message.
      await vi.advanceTimersByTimeAsync(1000);
      returned = await p;
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(returned).toEqual([]);
    expect(result.current.error).toBe(
      "Network error. Check your connection and try again.",
    );
    expect(toast.error).toHaveBeenCalledWith(
      "Network error. Check your connection and try again.",
    );
    expect(result.current.movies).toEqual([]);
    expect(result.current.totalResults).toBe(0);
    expect(result.current.loading).toBe(false);
    expect(result.current.hasMore).toBe(false);
  });

  it("a superseded search resolves to undefined without error state", async () => {
    const { pending, fetchMock } = pendingMapFetch();
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMovies({ query: "foxtrot" }));
    let first;
    await act(async () => {
      first = result.current.getMovies({ query: "foxtrot" });
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    let second;
    await act(async () => {
      second = result.current.getMovies({ query: "golf" });
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await act(async () => {
      pending.get(fetchMock.mock.calls[1][0])(
        okJson(payload([makeMovie("tt9", "2020")], 1)),
      );
    });

    await expect(first).resolves.toBeUndefined();
    await expect(second).resolves.toHaveLength(1);
    expect(result.current.movies.map((m) => m.id)).toEqual(["tt9"]);
    expect(result.current.error).toBeNull();
    expect(toast.error).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);
  });

  it("stays loading when a filter change aborts the search in flight", async () => {
    const { pending, fetchMock } = pendingMapFetch();
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(
      ({ type }) => useMovies({ query: "golf two", type }),
      { initialProps: { type: "movie" } },
    );
    await act(async () => {
      result.current.getMovies({ query: "golf two" });
    });
    rerender({ type: "all" });
    let search;
    await act(async () => {
      search = result.current.getMovies({ query: "golf two" });
    });
    // The aborted "movie" search has settled; the "all" one has not.
    expect(result.current.loading).toBe(true);

    await act(async () => {
      pending.get(fetchMock.mock.calls[1][0])(
        okJson(payload([makeMovie("tt1", "2001")], 1)),
      );
      await search;
    });
    expect(result.current.loading).toBe(false);
    expect(result.current.movies.map((m) => m.id)).toEqual(["tt1"]);
  });

  it("loadMore before any search is a no-op", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMovies({ query: "hotel" }));
    await act(async () => {
      await result.current.loadMore();
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("loadMore while the first search is loading is a no-op", async () => {
    const { pending, fetchMock } = pendingMapFetch();
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMovies({ query: "india" }));
    await act(async () => {
      result.current.getMovies({ query: "india" });
    });
    expect(result.current.loading).toBe(true);

    await act(async () => {
      await result.current.loadMore();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1); // still only page 1

    await act(async () => {
      pending.get(fetchMock.mock.calls[0][0])(
        okJson(payload([makeMovie("tt1", "2001")], 1)),
      );
    });
  });

  it("loadMore in the same tick as the search sees no results yet and bails", async () => {
    const { pending, fetchMock } = pendingMapFetch();
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMovies({ query: "juliet" }));
    let search;
    act(() => {
      // previousSearch is a ref — set synchronously — while `movies` state is
      // still null in the loadMore closure: the guard bails without fetching.
      search = result.current.getMovies({ query: "juliet" });
      result.current.loadMore();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.get(fetchMock.mock.calls[0][0])(
        okJson(payload([makeMovie("tt1", "2001")], 1)),
      );
      await search;
    });
    expect(result.current.movies).toHaveLength(1);
  });

  it("loadMore while already loading more is a no-op", async () => {
    const { pending, fetchMock } = pendingMapFetch();
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMovies({ query: "kilo" }));
    await act(async () => {
      const search = result.current.getMovies({ query: "kilo" });
      pending.get(fetchMock.mock.calls[0][0])(
        okJson(payload([makeMovie("tt1", "2001"), makeMovie("tt2", "2002")], 10)),
      );
      await search;
    });
    expect(result.current.hasMore).toBe(true);

    let more;
    await act(async () => {
      more = result.current.loadMore();
    });
    expect(result.current.loadingMore).toBe(true);

    await act(async () => {
      await result.current.loadMore();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2); // page 1 + one page 2

    await act(async () => {
      pending.get(fetchMock.mock.calls[1][0])(
        okJson(payload([makeMovie("tt3", "2003")], 10)),
      );
      await more;
    });
    expect(result.current.movies.map((m) => m.id)).toEqual([
      "tt1",
      "tt2",
      "tt3",
    ]);
    expect(result.current.loadingMore).toBe(false);
  });

  it("loadMore appends the next page, skipping duplicates", async () => {
    const { pending, fetchMock } = pendingMapFetch();
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMovies({ query: "lima" }));
    await act(async () => {
      const search = result.current.getMovies({ query: "lima" });
      pending.get(fetchMock.mock.calls[0][0])(
        okJson(payload([makeMovie("tt1", "2001"), makeMovie("tt2", "2002")], 3)),
      );
      await search;
    });
    expect(result.current.hasMore).toBe(true); // 2 of 3

    await act(async () => {
      const more = result.current.loadMore();
      pending.get(fetchMock.mock.calls[1][0])(
        // tt1 is a duplicate of page 1 and must not be appended twice.
        okJson(payload([makeMovie("tt1", "2001"), makeMovie("tt3", "2003")], 3)),
      );
      await more;
    });

    expect(fetchMock.mock.calls[1][0]).toContain("page=2");
    expect(result.current.movies.map((m) => m.id)).toEqual([
      "tt1",
      "tt2",
      "tt3",
    ]);
    expect(result.current.movies[2].yearNumber).toBe(2003);
    expect(result.current.hasMore).toBe(false); // 3 of 3
    expect(result.current.loadingMore).toBe(false);
  });

  it("loadMore with only duplicates keeps the current list reference", async () => {
    const { pending, fetchMock } = pendingMapFetch();
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMovies({ query: "mike" }));
    await act(async () => {
      const search = result.current.getMovies({ query: "mike" });
      pending.get(fetchMock.mock.calls[0][0])(
        okJson(payload([makeMovie("tt1", "2001"), makeMovie("tt2", "2002")], 3)),
      );
      await search;
    });
    const before = result.current.movies;

    await act(async () => {
      const more = result.current.loadMore();
      pending.get(fetchMock.mock.calls[1][0])(
        okJson(payload([makeMovie("tt1", "2001")], 3)),
      );
      await more;
    });

    expect(result.current.movies).toBe(before);
    expect(result.current.hasMore).toBe(true); // still 2 of 3
  });

  it("discards a loadMore response that a newer search made stale", async () => {
    const { pending, fetchMock } = pendingMapFetch();
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMovies({ query: "november" }));
    await act(async () => {
      const search = result.current.getMovies({ query: "november" });
      pending.get(fetchMock.mock.calls[0][0])(
        okJson(payload([makeMovie("tt1", "2001"), makeMovie("tt2", "2002")], 10)),
      );
      await search;
    });

    let more;
    await act(async () => {
      more = result.current.loadMore();
    });

    let next;
    await act(async () => {
      // Resolve page 2 first, then start a new search in the same tick: the
      // abort lands on an already-settled promise, so loadMore reaches its
      // stale-response guard and drops the late page.
      pending.get(fetchMock.mock.calls[1][0])(
        okJson(payload([makeMovie("tt9", "2009")], 10)),
      );
      next = result.current.getMovies({ query: "oscar" });
    });

    await act(async () => {
      pending.get(fetchMock.mock.calls[2][0])(
        okJson(payload([makeMovie("tt5", "2005")], 1)),
      );
      await next;
    });
    await more;

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result.current.movies.map((m) => m.id)).toEqual(["tt5"]);
    expect(result.current.rawCount).toBe(1);
  });

  it("loadMore failure toasts but keeps the loaded movies", async () => {
    const { pending, fetchMock } = pendingMapFetch();
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMovies({ query: "papa" }));
    await act(async () => {
      const search = result.current.getMovies({ query: "papa" });
      pending.get(fetchMock.mock.calls[0][0])(
        okJson(payload([makeMovie("tt1", "2001")], 10)),
      );
      await search;
    });

    fetchMock.mockImplementation(async () => errJson(400, { error: "Boom." }));
    await act(async () => {
      const more = result.current.loadMore();
      await vi.advanceTimersByTimeAsync(1000); // retry backoffs
      await more;
    });

    expect(fetchMock).toHaveBeenCalledTimes(1 + 3);
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(result.current.movies.map((m) => m.id)).toEqual(["tt1"]);
    expect(result.current.loadingMore).toBe(false);
  });

  it("a new search aborts an in-flight loadMore silently", async () => {
    const { pending, fetchMock } = pendingMapFetch();
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMovies({ query: "quebec" }));
    await act(async () => {
      const search = result.current.getMovies({ query: "quebec" });
      pending.get(fetchMock.mock.calls[0][0])(
        okJson(payload([makeMovie("tt1", "2001")], 10)),
      );
      await search;
    });

    let more;
    await act(async () => {
      more = result.current.loadMore();
    });
    await act(async () => {
      result.current.getMovies({ query: "romeo" });
    });
    await act(async () => {
      pending.get(fetchMock.mock.calls[2][0])(
        okJson(payload([makeMovie("tt7", "2007")], 1)),
      );
    });
    await more;

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(toast.error).not.toHaveBeenCalled();
    expect(result.current.movies.map((m) => m.id)).toEqual(["tt7"]);
    expect(result.current.loadingMore).toBe(false);
  });

  it("unmount aborts an in-flight loadMore without toasting", async () => {
    const { pending, fetchMock } = pendingMapFetch();
    vi.stubGlobal("fetch", fetchMock);

    const { result, unmount } = renderHook(() =>
      useMovies({ query: "sierra" }),
    );
    await act(async () => {
      const search = result.current.getMovies({ query: "sierra" });
      pending.get(fetchMock.mock.calls[0][0])(
        okJson(payload([makeMovie("tt1", "2001")], 10)),
      );
      await search;
    });

    await act(async () => {
      result.current.loadMore();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    unmount();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("reset clears state and cancels an in-flight search", async () => {
    const { pending, fetchMock } = pendingMapFetch();
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMovies({ query: "tango" }));
    let search;
    await act(async () => {
      search = result.current.getMovies({ query: "tango" });
    });
    expect(result.current.loading).toBe(true);

    act(() => result.current.reset());
    expect(result.current.movies).toBeNull();
    expect(result.current.rawCount).toBe(0);
    expect(result.current.totalResults).toBe(0);
    expect(result.current.error).toBeNull();
    expect(result.current.loading).toBe(false);
    expect(result.current.loadingMore).toBe(false);
    expect(result.current.hasMore).toBe(false);

    await act(async () => {
      await expect(search).resolves.toBeUndefined(); // aborted, not an error
    });
    expect(toast.error).not.toHaveBeenCalled();
    expect(pending.size).toBe(1); // nothing new was requested
  });

  it("reset also aborts an in-flight loadMore", async () => {
    const { pending, fetchMock } = pendingMapFetch();
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMovies({ query: "umbrella" }));
    await act(async () => {
      const search = result.current.getMovies({ query: "umbrella" });
      pending.get(fetchMock.mock.calls[0][0])(
        okJson(payload([makeMovie("tt1", "2001")], 10)),
      );
      await search;
    });

    let more;
    await act(async () => {
      more = result.current.loadMore();
    });
    act(() => result.current.reset());
    await act(async () => {
      await more;
    });

    expect(toast.error).not.toHaveBeenCalled();
    expect(result.current.movies).toBeNull();
    expect(result.current.loadingMore).toBe(false);
  });

  it("reset drops pending broken posters so a scheduled flush finds nothing", async () => {
    const fetchMock = vi.fn(async () =>
      okJson(payload([makeMovie("tt1", "2001")], 1)),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMovies({ query: "victor" }));
    await act(async () => {
      await result.current.getMovies({ query: "victor" });
    });
    expect(result.current.movies).toHaveLength(1);

    act(() => result.current.markPosterBroken("tt1"));
    act(() => result.current.reset());
    flushRaf(); // the scheduled flush runs against an emptied pending set

    expect(result.current.movies).toBeNull();
    expect(rafQueue).toHaveLength(0);
  });

  it("filters poster-less and broken-poster movies unless includeNoPoster", async () => {
    const fetchMock = vi.fn(async () =>
      okJson(
        payload(
          [
            makeMovie("tt1", "2010"),
            makeMovie("tt2", "2011", null), // no poster
            makeMovie("tt3", "2012"),
          ],
          3,
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(
      ({ includeNoPoster }) =>
        useMovies({ query: "waltz", includeNoPoster }),
      { initialProps: { includeNoPoster: false } },
    );
    await act(async () => {
      await result.current.getMovies({ query: "waltz" });
    });
    // tt2 has no poster and is hidden optimistically.
    expect(result.current.movies.map((m) => m.id)).toEqual(["tt1", "tt3"]);

    // Garbage ids are ignored and never schedule a flush.
    act(() => result.current.markPosterBroken(null));
    expect(rafQueue).toHaveLength(0);

    // Two marks coalesce into one scheduled flush.
    act(() => result.current.markPosterBroken("tt1"));
    act(() => result.current.markPosterBroken("tt1"));
    expect(rafQueue).toHaveLength(1);
    flushRaf();
    expect(result.current.movies.map((m) => m.id)).toEqual(["tt3"]);

    // includeNoPoster bypasses poster filtering entirely.
    rerender({ includeNoPoster: true });
    expect(result.current.movies.map((m) => m.id)).toEqual([
      "tt1",
      "tt2",
      "tt3",
    ]);
  });

  it("falls back to a microtask flush when requestAnimationFrame is missing", async () => {
    const fetchMock = vi.fn(async () =>
      okJson(payload([makeMovie("tt1", "2001")], 1)),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMovies({ query: "xray" }));
    await act(async () => {
      await result.current.getMovies({ query: "xray" });
    });

    window.requestAnimationFrame = undefined;
    act(() => result.current.markPosterBroken("tt1"));
    await act(async () => {}); // flush the Promise.resolve().then() fallback

    expect(result.current.movies).toEqual([]);
  });

  it("falls back to a microtask flush when window itself is missing", async () => {
    const fetchMock = vi.fn(async () =>
      okJson(payload([makeMovie("tt1", "2001")], 1)),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMovies({ query: "yankee" }));
    await act(async () => {
      await result.current.getMovies({ query: "yankee" });
    });

    vi.stubGlobal("window", undefined); // SSR-style guard
    act(() => result.current.markPosterBroken("tt1"));
    vi.unstubAllGlobals();
    await act(async () => {}); // flush the fallback microtask

    expect(result.current.movies).toEqual([]);
  });

  it("filters by yearRange, keeping movies with unknown years", async () => {
    const fetchMock = vi.fn(async () =>
      okJson(
        payload(
          [
            makeMovie("tt1", "1990"),
            makeMovie("tt2", "2010"),
            makeMovie("tt3", "N/A"),
          ],
          3,
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(
      ({ yearRange }) => useMovies({ query: "zulu", yearRange }),
      { initialProps: { yearRange: undefined } },
    );
    await act(async () => {
      await result.current.getMovies({ query: "zulu" });
    });
    expect(result.current.movies.map((m) => m.id)).toEqual([
      "tt1",
      "tt2",
      "tt3",
    ]);

    rerender({ yearRange: [2000, null] });
    expect(result.current.movies.map((m) => m.id)).toEqual(["tt2", "tt3"]);

    rerender({ yearRange: [null, 2000] });
    expect(result.current.movies.map((m) => m.id)).toEqual(["tt1", "tt3"]);

    rerender({ yearRange: [null, null] });
    expect(result.current.movies.map((m) => m.id)).toEqual([
      "tt1",
      "tt2",
      "tt3",
    ]);
  });

  it("sorts by year asc/desc, treating unknown years as 0", async () => {
    const fetchMock = vi.fn(async () =>
      okJson(
        payload(
          [
            makeMovie("tt0", "N/A"), // unknown year first: it anchors the sorted prefix
            makeMovie("tt1", "2010"),
            makeMovie("tt2", "1990"),
            makeMovie("tt3", "N/A"),
          ],
          4,
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(
      ({ sort }) => useMovies({ query: "zeta", sort }),
      { initialProps: { sort: undefined } },
    );
    await act(async () => {
      await result.current.getMovies({ query: "zeta" });
    });
    expect(result.current.movies.map((m) => m.id)).toEqual([
      "tt0",
      "tt1",
      "tt2",
      "tt3",
    ]);

    rerender({ sort: "asc" });
    expect(result.current.movies.map((m) => m.id)).toEqual([
      "tt0",
      "tt3",
      "tt2",
      "tt1",
    ]);

    rerender({ sort: "desc" });
    expect(result.current.movies.map((m) => m.id)).toEqual([
      "tt1",
      "tt2",
      "tt0",
      "tt3",
    ]);
  });

  it("sorts an empty result list without crashing", async () => {
    const fetchMock = vi.fn(async () => okJson(payload([], 0)));
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() =>
      useMovies({ query: "atomic", sort: "asc" }),
    );
    await act(async () => {
      await result.current.getMovies({ query: "atomic" });
    });
    expect(result.current.movies).toEqual([]);
    expect(result.current.rawCount).toBe(0);
    expect(result.current.hasMore).toBe(false);
  });

  it("loadMore follows the current year/type props, not the search's", async () => {
    const { pending, fetchMock } = pendingMapFetch();
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(
      ({ type }) => useMovies({ query: "bridge", type }),
      { initialProps: { type: "movie" } },
    );
    await act(async () => {
      const search = result.current.getMovies({ query: "bridge" });
      pending.get(fetchMock.mock.calls[0][0])(
        okJson(payload([makeMovie("tt1", "2001")], 10)),
      );
      await search;
    });
    expect(fetchMock.mock.calls[0][0]).toContain("type=movie");

    rerender({ type: "series" });
    await act(async () => {
      const more = result.current.loadMore();
      pending.get(fetchMock.mock.calls[1][0])(
        okJson(payload([makeMovie("tt2", "2002")], 10)),
      );
      await more;
    });
    expect(fetchMock.mock.calls[1][0]).toContain("page=2");
    expect(fetchMock.mock.calls[1][0]).toContain("type=series");
    expect(result.current.movies.map((m) => m.id)).toEqual(["tt1", "tt2"]);
  });
});
