import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// The service keeps a module-level response cache, so every test re-imports
// it for a clean slate.
let svc;
let fetchMock;

function jsonResponse(body, { ok = true, status = 200 } = {}) {
  return { ok, status, json: () => Promise.resolve(body) };
}

function errorResponse(body, status) {
  return { ok: false, status, json: () => Promise.resolve(body) };
}

function abortError() {
  const err = new Error("Aborted");
  err.name = "AbortError";
  return err;
}

beforeEach(async () => {
  vi.resetModules();
  svc = await import("./searchMovies");
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("searchMovies", () => {
  it("returns an empty result without a query", async () => {
    await expect(svc.searchMovies()).resolves.toEqual({
      movies: [],
      totalResults: 0,
    });
    await expect(svc.searchMovies({ query: "" })).resolves.toEqual({
      movies: [],
      totalResults: 0,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fetches the search route and returns its payload", async () => {
    const payload = { movies: [{ id: "tt1", title: "Alien" }], totalResults: 1 };
    fetchMock.mockResolvedValue(jsonResponse(payload));

    await expect(svc.searchMovies({ query: "alien" })).resolves.toEqual(
      payload,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/search?query=alien&page=1");
  });

  it("appends type, year and validate params when provided", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ movies: [], totalResults: 0 }));

    await svc.searchMovies({
      query: "x",
      page: 2,
      type: "movie",
      year: 1979,
      validate: true,
    });
    expect(fetchMock.mock.calls[0][0]).toBe(
      "/api/search?query=x&page=2&type=movie&year=1979&validate=1",
    );

    // "all" is not a real type filter
    await svc.searchMovies({ query: "x", type: "all" });
    expect(fetchMock.mock.calls[1][0]).toBe("/api/search?query=x&page=1");
  });

  it("forwards the abort signal to fetch", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ movies: [], totalResults: 0 }));
    const ctrl = new AbortController();

    await svc.searchMovies({ query: "x", signal: ctrl.signal });

    expect(fetchMock.mock.calls[0][1].signal).toBe(ctrl.signal);
  });

  it("defaults missing payload fields", async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));

    await expect(svc.searchMovies({ query: "x" })).resolves.toEqual({
      movies: [],
      totalResults: 0,
    });
  });

  it("serves repeat queries from the cache", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ movies: [], totalResults: 0 }));

    await svc.searchMovies({ query: "x" });
    await svc.searchMovies({ query: "x" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refetches once the cache entry expires", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(jsonResponse({ movies: [], totalResults: 0 }));

    await svc.searchMovies({ query: "x" });
    await vi.advanceTimersByTimeAsync(60_001);
    await svc.searchMovies({ query: "x" });

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("evicts the oldest entry once the cache grows past 100 urls", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ movies: [], totalResults: 0 }));

    for (let i = 0; i <= 100; i++) await svc.searchMovies({ query: `q${i}` });
    expect(fetchMock).toHaveBeenCalledTimes(101);

    await svc.searchMovies({ query: "q0" }); // evicted -> refetch
    expect(fetchMock).toHaveBeenCalledTimes(102);
    await svc.searchMovies({ query: "q100" }); // still cached
    expect(fetchMock).toHaveBeenCalledTimes(102);
  });

  it("retries a 5xx response and succeeds", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(errorResponse({}, 500))
      .mockResolvedValueOnce(jsonResponse({ movies: [], totalResults: 0 }));

    const promise = svc.searchMovies({ query: "x" });
    await vi.advanceTimersByTimeAsync(300);

    await expect(promise).resolves.toEqual({ movies: [], totalResults: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("fails after repeated 5xx responses", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(errorResponse({}, 503));

    const promise = svc.searchMovies({ query: "x" });
    const assertion = expect(promise).rejects.toThrow(
      "Network error. Check your connection and try again.",
    );
    await vi.advanceTimersByTimeAsync(300);
    await vi.advanceTimersByTimeAsync(600);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  // A 4xx is parsed for a better message, but the throw lands in getJson's own
  // catch, so it is retried like a network error and ends with the generic
  // network message — these tests pin that current behavior.
  it("reads the error field of a 4xx body, then retries and fails generically", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(errorResponse({ error: "bad query" }, 400));

    const promise = svc.searchMovies({ query: "x" });
    const assertion = expect(promise).rejects.toThrow(
      "Network error. Check your connection and try again.",
    );
    await vi.advanceTimersByTimeAsync(300);
    await vi.advanceTimersByTimeAsync(600);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("keeps the generic message when the 4xx body has no error field", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(errorResponse({}, 400));

    const promise = svc.searchMovies({ query: "x" });
    const assertion = expect(promise).rejects.toThrow(
      "Network error. Check your connection and try again.",
    );
    await vi.advanceTimersByTimeAsync(300);
    await vi.advanceTimersByTimeAsync(600);
    await assertion;
  });

  it("keeps the generic message when the 4xx body is null", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(errorResponse(null, 400));

    const promise = svc.searchMovies({ query: "x" });
    const assertion = expect(promise).rejects.toThrow(
      "Network error. Check your connection and try again.",
    );
    await vi.advanceTimersByTimeAsync(300);
    await vi.advanceTimersByTimeAsync(600);
    await assertion;
  });

  it("keeps the generic message when the 4xx body is not JSON", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue({
      ok: false,
      status: 400,
      json: () => Promise.reject(new Error("unexpected token")),
    });

    const promise = svc.searchMovies({ query: "x" });
    const assertion = expect(promise).rejects.toThrow(
      "Network error. Check your connection and try again.",
    );
    await vi.advanceTimersByTimeAsync(300);
    await vi.advanceTimersByTimeAsync(600);
    await assertion;
  });

  it("recovers from a transient network error", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockRejectedValueOnce(new TypeError("socket hang up"))
      .mockResolvedValueOnce(jsonResponse({ movies: [], totalResults: 0 }));

    const promise = svc.searchMovies({ query: "x" });
    await vi.advanceTimersByTimeAsync(300);

    await expect(promise).resolves.toEqual({ movies: [], totalResults: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("fails after repeated network errors", async () => {
    vi.useFakeTimers();
    fetchMock.mockRejectedValue(new TypeError("socket hang up"));

    const promise = svc.searchMovies({ query: "x" });
    const assertion = expect(promise).rejects.toThrow(
      "Network error. Check your connection and try again.",
    );
    await vi.advanceTimersByTimeAsync(300);
    await vi.advanceTimersByTimeAsync(600);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("rethrows an abort from fetch without retrying", async () => {
    fetchMock.mockRejectedValue(abortError());

    await expect(svc.searchMovies({ query: "x" })).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("aborts before the first attempt when the signal is already aborted", async () => {
    const ctrl = new AbortController();
    ctrl.abort();

    await expect(
      svc.searchMovies({ query: "x", signal: ctrl.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("aborts while backing off between retries", async () => {
    vi.useFakeTimers();
    fetchMock.mockRejectedValue(new TypeError("down"));
    const ctrl = new AbortController();

    const promise = svc.searchMovies({ query: "x", signal: ctrl.signal });
    const assertion = expect(promise).rejects.toMatchObject({
      name: "AbortError",
    });
    await vi.advanceTimersByTimeAsync(1); // first attempt fails, backoff scheduled
    ctrl.abort();
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("getMovieDetail", () => {
  it("returns null without an id", async () => {
    await expect(svc.getMovieDetail()).resolves.toBeNull();
    await expect(svc.getMovieDetail({})).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fetches the movie route with an encoded id", async () => {
    const payload = { id: "tt 1", title: "Alien" };
    fetchMock.mockResolvedValue(jsonResponse(payload));

    await expect(svc.getMovieDetail({ id: "tt 1" })).resolves.toEqual(payload);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/movie/tt%201");
  });
});

describe("getMovieDetails", () => {
  it("returns [] without usable ids", async () => {
    await expect(svc.getMovieDetails()).resolves.toEqual([]);
    await expect(svc.getMovieDetails({ ids: ["", null] })).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fetches the batch route with the joined ids", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ movies: [{ id: "tt1" }] }));

    await expect(
      svc.getMovieDetails({ ids: ["tt1", "tt2"] }),
    ).resolves.toEqual([{ id: "tt1" }]);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/movies?ids=tt1%2Ctt2");
  });

  it("defaults a missing movies field", async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));

    await expect(svc.getMovieDetails({ ids: ["tt1"] })).resolves.toEqual([]);
  });
});
