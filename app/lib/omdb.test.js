import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import searchResults from "../mocks/search-with-results.json";
import notFound from "../mocks/search-without-results.json";

// app/lib/omdb reads its config from process.env at import time and keeps a
// module-level response cache, so every test re-imports the module with a
// controlled environment (and therefore a fresh cache).
const ENV_KEYS = [
  "URL_PATH",
  "API_KEY",
  "NEXT_PUBLIC_URL_PATH",
  "NEXT_PUBLIC_API_KEY",
];
const URL_PATH = "https://omdb.test/?apikey=";
const API_KEY = "testkey";
const BASE = `${URL_PATH}${API_KEY}`;

let savedEnv;
let fetchMock;

async function loadOmdb(env = { URL_PATH, API_KEY }) {
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, env);
  vi.resetModules();
  return import("./omdb");
}

function jsonResponse(body, { ok = true, status = 200 } = {}) {
  return { ok, status, json: () => Promise.resolve(body) };
}

function abortError() {
  const err = new Error("Aborted");
  err.name = "AbortError";
  return err;
}

const detailJson = {
  imdbID: "tt0133093",
  Title: "The Matrix",
  Year: "1999",
  Poster: "https://img/matrix._V1_SX300.jpg",
  Plot: "A hacker learns the truth.",
  Genre: "Action, Sci-Fi",
  Director: "Lana Wachowski, Lilly Wachowski",
  Actors: "Keanu Reeves, Laurence Fishburne",
  Runtime: "136 min",
  imdbRating: "8.7",
  Rated: "R",
  Type: "movie",
  Response: "True",
};

const detailMapped = {
  id: "tt0133093",
  title: "The Matrix",
  year: "1999",
  poster: "https://img/matrix._V1_SX300.jpg",
  plot: "A hacker learns the truth.",
  genre: "Action, Sci-Fi",
  director: "Lana Wachowski, Lilly Wachowski",
  actors: "Keanu Reeves, Laurence Fishburne",
  runtime: "136 min",
  rating: "8.7",
  rated: "R",
  type: "movie",
};

beforeEach(() => {
  savedEnv = { ...process.env };
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  process.env = savedEnv;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("configuration", () => {
  it("is configured from URL_PATH/API_KEY", async () => {
    const omdb = await loadOmdb();
    expect(omdb.isConfigured).toBe(true);
  });

  it("falls back to the legacy NEXT_PUBLIC_* variables", async () => {
    const omdb = await loadOmdb({
      NEXT_PUBLIC_URL_PATH: "https://legacy.test/?apikey=",
      NEXT_PUBLIC_API_KEY: "legacykey",
    });
    expect(omdb.isConfigured).toBe(true);

    fetchMock.mockResolvedValue(jsonResponse(searchResults));
    await omdb.omdbSearch({ query: "x" });
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://legacy.test/?apikey=legacykey&s=x&page=1",
    );
  });

  it("is not configured when the API key is missing", async () => {
    const omdb = await loadOmdb({ URL_PATH });
    expect(omdb.isConfigured).toBe(false);
  });

  it("rejects requests when unconfigured", async () => {
    const omdb = await loadOmdb({});
    expect(omdb.isConfigured).toBe(false);
    await expect(omdb.omdbSearch({ query: "x" })).rejects.toThrow(
      "OMDB API is not configured",
    );
    await expect(omdb.omdbDetail({ id: "tt1" })).rejects.toThrow(
      "OMDB API is not configured",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("short-circuits empty queries/ids before checking configuration", async () => {
    const omdb = await loadOmdb({});
    await expect(omdb.omdbSearch()).resolves.toEqual({
      movies: [],
      totalResults: 0,
    });
    await expect(omdb.omdbDetail()).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("omdbSearch", () => {
  it("maps OMDB search results to the app shape", async () => {
    const omdb = await loadOmdb();
    fetchMock.mockResolvedValue(jsonResponse(searchResults));

    const result = await omdb.omdbSearch({ query: "avengers" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}&s=avengers&page=1`);
    expect(result.totalResults).toBe(145);
    expect(result.movies).toHaveLength(10);
    expect(result.movies[0]).toEqual({
      id: "tt0848228",
      title: "The Avengers",
      year: "2012",
      poster: searchResults.Search[0].Poster,
      type: "movie",
    });
  });

  it("builds the query string from page/type/year and skips empty filters", async () => {
    const omdb = await loadOmdb();
    fetchMock.mockResolvedValue(jsonResponse(searchResults));

    await omdb.omdbSearch({ query: "x", page: 3, type: "movie", year: 2012 });
    expect(fetchMock.mock.calls[0][0]).toBe(
      `${BASE}&s=x&page=3&type=movie&y=2012`,
    );

    await omdb.omdbSearch({ query: "x", type: "all", year: "" });
    expect(fetchMock.mock.calls[1][0]).toBe(`${BASE}&s=x&page=1`);
  });

  it("uses the bare base url when every param is filtered out", async () => {
    const omdb = await loadOmdb();
    fetchMock.mockResolvedValue(
      jsonResponse({ Response: "True", Search: [], totalResults: "0" }),
    );

    // "all" is treated as no filter even for the search term, and a null page
    // is skipped too — nothing survives to build a query string.
    const result = await omdb.omdbSearch({ query: "all", page: null });

    expect(fetchMock.mock.calls[0][0]).toBe(BASE);
    expect(result).toEqual({ movies: [], totalResults: 0 });
  });

  it("returns an empty result without a query", async () => {
    const omdb = await loadOmdb();
    await expect(omdb.omdbSearch({ query: "" })).resolves.toEqual({
      movies: [],
      totalResults: 0,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps an N/A poster to null", async () => {
    const omdb = await loadOmdb();
    fetchMock.mockResolvedValue(
      jsonResponse({
        Response: "True",
        totalResults: "1",
        Search: [
          {
            Title: "X",
            Year: "2000",
            imdbID: "tt9",
            Type: "movie",
            Poster: "N/A",
          },
        ],
      }),
    );

    const result = await omdb.omdbSearch({ query: "x" });
    expect(result.totalResults).toBe(1);
    expect(result.movies[0].poster).toBeNull();
  });

  it("treats a null upstream body as an empty result", async () => {
    const omdb = await loadOmdb();
    fetchMock.mockResolvedValue(jsonResponse(null));

    await expect(omdb.omdbSearch({ query: "x" })).resolves.toEqual({
      movies: [],
      totalResults: 0,
    });
  });

  it("returns an empty result for 'Movie not found!' and caches it", async () => {
    const omdb = await loadOmdb();
    fetchMock.mockResolvedValue(jsonResponse(notFound));

    await expect(omdb.omdbSearch({ query: "nope" })).resolves.toEqual({
      movies: [],
      totalResults: 0,
    });
    await expect(omdb.omdbSearch({ query: "nope" })).resolves.toEqual({
      movies: [],
      totalResults: 0,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws other OMDB errors and does not cache them", async () => {
    const omdb = await loadOmdb();
    fetchMock.mockResolvedValue(
      jsonResponse({ Response: "False", Error: "Too many results." }),
    );

    await expect(omdb.omdbSearch({ query: "a" })).rejects.toThrow(
      "Too many results.",
    );
    await expect(omdb.omdbSearch({ query: "a" })).rejects.toThrow(
      "Too many results.",
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("falls back to a generic message when OMDB reports failure without an error", async () => {
    const omdb = await loadOmdb();
    fetchMock.mockResolvedValue(jsonResponse({ Response: "False" }));

    await expect(omdb.omdbSearch({ query: "a" })).rejects.toThrow(
      "Could not load results.",
    );
  });
});

describe("response cache", () => {
  it("serves repeat queries from memory", async () => {
    const omdb = await loadOmdb();
    fetchMock.mockResolvedValue(jsonResponse(searchResults));

    const first = await omdb.omdbSearch({ query: "avengers" });
    const second = await omdb.omdbSearch({ query: "avengers" });

    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refetches once the entry expires", async () => {
    vi.useFakeTimers();
    const omdb = await loadOmdb();
    fetchMock.mockResolvedValue(jsonResponse(searchResults));

    await omdb.omdbSearch({ query: "avengers" });
    await vi.advanceTimersByTimeAsync(60_001);
    await omdb.omdbSearch({ query: "avengers" });

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("evicts the oldest entry once the cache grows past 300 urls", async () => {
    const omdb = await loadOmdb();
    fetchMock.mockResolvedValue(
      jsonResponse({ Response: "True", Search: [], totalResults: "0" }),
    );

    for (let i = 0; i <= 300; i++) await omdb.omdbSearch({ query: `q${i}` });
    expect(fetchMock).toHaveBeenCalledTimes(301);

    await omdb.omdbSearch({ query: "q0" }); // evicted -> refetch
    expect(fetchMock).toHaveBeenCalledTimes(302);
    await omdb.omdbSearch({ query: "q300" }); // still cached
    expect(fetchMock).toHaveBeenCalledTimes(302);
  });
});

describe("retry and abort", () => {
  it("retries a 5xx response and succeeds", async () => {
    vi.useFakeTimers();
    const omdb = await loadOmdb();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({}, { ok: false, status: 500 }))
      .mockResolvedValueOnce(jsonResponse(searchResults));

    const promise = omdb.omdbSearch({ query: "x" });
    await vi.advanceTimersByTimeAsync(300);

    await expect(promise).resolves.toMatchObject({ totalResults: 145 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives up after repeated 5xx responses", async () => {
    vi.useFakeTimers();
    const omdb = await loadOmdb();
    fetchMock.mockResolvedValue(jsonResponse({}, { ok: false, status: 503 }));

    const promise = omdb.omdbSearch({ query: "x" });
    const assertion = expect(promise).rejects.toThrow(
      "Upstream OMDB request failed.",
    );
    await vi.advanceTimersByTimeAsync(300);
    await vi.advanceTimersByTimeAsync(600);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("fails after retrying a 4xx response", async () => {
    vi.useFakeTimers();
    const omdb = await loadOmdb();
    fetchMock.mockResolvedValue(jsonResponse({}, { ok: false, status: 404 }));

    const promise = omdb.omdbSearch({ query: "x" });
    const assertion = expect(promise).rejects.toThrow(
      "Upstream OMDB request failed.",
    );
    await vi.advanceTimersByTimeAsync(300);
    await vi.advanceTimersByTimeAsync(600);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("recovers from a transient network error", async () => {
    vi.useFakeTimers();
    const omdb = await loadOmdb();
    fetchMock
      .mockRejectedValueOnce(new TypeError("socket hang up"))
      .mockResolvedValueOnce(jsonResponse(searchResults));

    const promise = omdb.omdbSearch({ query: "x" });
    await vi.advanceTimersByTimeAsync(300);

    await expect(promise).resolves.toMatchObject({ totalResults: 145 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("fails after repeated network errors", async () => {
    vi.useFakeTimers();
    const omdb = await loadOmdb();
    fetchMock.mockRejectedValue(new TypeError("socket hang up"));

    const promise = omdb.omdbSearch({ query: "x" });
    const assertion = expect(promise).rejects.toThrow(
      "Upstream OMDB request failed.",
    );
    await vi.advanceTimersByTimeAsync(300);
    await vi.advanceTimersByTimeAsync(600);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("rethrows an abort from fetch without retrying", async () => {
    const omdb = await loadOmdb();
    fetchMock.mockRejectedValue(abortError());

    await expect(omdb.omdbSearch({ query: "x" })).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("aborts before the first attempt when the signal is already aborted", async () => {
    const omdb = await loadOmdb();
    const ctrl = new AbortController();
    ctrl.abort();

    await expect(
      omdb.omdbSearch({ query: "x", signal: ctrl.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("aborts while backing off between retries", async () => {
    vi.useFakeTimers();
    const omdb = await loadOmdb();
    fetchMock.mockRejectedValue(new TypeError("down"));
    const ctrl = new AbortController();

    const promise = omdb.omdbSearch({ query: "x", signal: ctrl.signal });
    const assertion = expect(promise).rejects.toMatchObject({
      name: "AbortError",
    });
    await vi.advanceTimersByTimeAsync(1); // first attempt fails, backoff scheduled
    ctrl.abort();
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("omdbDetail", () => {
  it("maps a full detail payload", async () => {
    const omdb = await loadOmdb();
    fetchMock.mockResolvedValue(jsonResponse(detailJson));

    const result = await omdb.omdbDetail({ id: "tt0133093" });

    expect(fetchMock.mock.calls[0][0]).toBe(
      `${BASE}&i=tt0133093&plot=full`,
    );
    expect(result).toEqual(detailMapped);
  });

  it("maps N/A detail fields to null", async () => {
    const omdb = await loadOmdb();
    fetchMock.mockResolvedValue(
      jsonResponse({
        imdbID: "tt1",
        Title: "X",
        Year: "2000",
        Poster: "N/A",
        Plot: "N/A",
        Genre: "N/A",
        Director: "N/A",
        Actors: "N/A",
        Runtime: "N/A",
        imdbRating: "N/A",
        Rated: "N/A",
        Type: "movie",
        Response: "True",
      }),
    );

    const result = await omdb.omdbDetail({ id: "tt1" });
    expect(result).toEqual({
      id: "tt1",
      title: "X",
      year: "2000",
      poster: null,
      plot: null,
      genre: null,
      director: null,
      actors: null,
      runtime: null,
      rating: null,
      rated: null,
      type: "movie",
    });
  });

  it("throws the OMDB error for a failed lookup", async () => {
    const omdb = await loadOmdb();
    fetchMock.mockResolvedValue(
      jsonResponse({ Response: "False", Error: "Incorrect IMDb ID." }),
    );

    await expect(omdb.omdbDetail({ id: "tt1" })).rejects.toThrow(
      "Incorrect IMDb ID.",
    );
  });

  it("falls back to 'Not found' without an error message", async () => {
    const omdb = await loadOmdb();
    fetchMock.mockResolvedValue(jsonResponse({ Response: "False" }));

    await expect(omdb.omdbDetail({ id: "tt1" })).rejects.toThrow("Not found");
  });
});

describe("omdbDetailsBatch", () => {
  it("returns [] without usable ids", async () => {
    const omdb = await loadOmdb();
    await expect(omdb.omdbDetailsBatch()).resolves.toEqual([]);
    await expect(omdb.omdbDetailsBatch({ ids: [] })).resolves.toEqual([]);
    await expect(omdb.omdbDetailsBatch({ ids: ["", null] })).resolves.toEqual(
      [],
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("dedupes ids and fetches each detail once", async () => {
    const omdb = await loadOmdb();
    fetchMock.mockImplementation((url) => {
      const id = new URL(url).searchParams.get("i");
      return Promise.resolve(jsonResponse({ ...detailJson, imdbID: id }));
    });

    const results = await omdb.omdbDetailsBatch({ ids: ["tt1", "tt1", "tt2"] });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(results.map((m) => m.id)).toEqual(["tt1", "tt2"]);
  });

  it("caps batches at 20 ids", async () => {
    const omdb = await loadOmdb();
    fetchMock.mockImplementation((url) => {
      const id = new URL(url).searchParams.get("i");
      return Promise.resolve(jsonResponse({ ...detailJson, imdbID: id }));
    });

    const ids = Array.from({ length: 25 }, (_, i) => `tt${i}`);
    const results = await omdb.omdbDetailsBatch({ ids });

    expect(fetchMock).toHaveBeenCalledTimes(20);
    expect(results).toHaveLength(20);
  });

  it("drops details that fail", async () => {
    const omdb = await loadOmdb();
    fetchMock.mockImplementation((url) => {
      const id = new URL(url).searchParams.get("i");
      if (id === "tt2") {
        return Promise.resolve(
          jsonResponse({ Response: "False", Error: "Incorrect IMDb ID." }),
        );
      }
      return Promise.resolve(jsonResponse({ ...detailJson, imdbID: id }));
    });

    const results = await omdb.omdbDetailsBatch({ ids: ["tt1", "tt2"] });

    expect(results.map((m) => m.id)).toEqual(["tt1"]);
  });
});

describe("poster validation", () => {
  const posterPayload = {
    Response: "True",
    totalResults: "4",
    Search: [
      {
        Title: "Not Found",
        Year: "2000",
        imdbID: "tt404",
        Type: "movie",
        Poster: "https://img/m404._V1_SX300.jpg",
      },
      {
        Title: "Gone",
        Year: "2001",
        imdbID: "tt410",
        Type: "movie",
        Poster: "https://img/m410._V1_SX300.jpg",
      },
      {
        Title: "Alive",
        Year: "2002",
        imdbID: "tt200",
        Type: "movie",
        Poster: "https://img/m200._V1_SX300.jpg",
      },
      {
        Title: "No Poster",
        Year: "2003",
        imdbID: "ttNA",
        Type: "movie",
        Poster: "N/A",
      },
    ],
  };

  // HEAD probes that hang until the per-poster timeout (or an outer abort)
  // cancels them, mirroring what fetch does when the signal fires.
  function hangingHead(url, opts = {}) {
    if (opts.method !== "HEAD") {
      return Promise.resolve(jsonResponse(posterPayload));
    }
    return new Promise((_, reject) => {
      opts.signal.addEventListener("abort", () => reject(abortError()));
    });
  }

  it("nulls posters that answer 404/410 and keeps the rest", async () => {
    vi.useFakeTimers();
    const omdb = await loadOmdb();
    fetchMock.mockImplementation((url, opts = {}) => {
      if (opts.method !== "HEAD") {
        return Promise.resolve(jsonResponse(posterPayload));
      }
      const status = url.includes("m404")
        ? 404
        : url.includes("m410")
          ? 410
          : 200;
      return Promise.resolve({
        ok: status < 400,
        status,
        json: () => Promise.resolve({}),
      });
    });

    const result = await omdb.omdbSearch({ query: "x", validate: true });

    expect(result.movies).toEqual([
      { id: "tt404", title: "Not Found", year: "2000", poster: null, type: "movie" },
      { id: "tt410", title: "Gone", year: "2001", poster: null, type: "movie" },
      {
        id: "tt200",
        title: "Alive",
        year: "2002",
        poster: "https://img/m200._V1_SX300.jpg",
        type: "movie",
      },
      { id: "ttNA", title: "No Poster", year: "2003", poster: null, type: "movie" },
    ]);
    // probes hit the downscaled thumbnail, not the full-size poster
    const heads = fetchMock.mock.calls.filter(
      ([, opts]) => opts.method === "HEAD",
    );
    expect(heads).toHaveLength(3);
    expect(heads.every(([url]) => url.includes("_SX120"))).toBe(true);
  });

  it("keeps every poster when all probes succeed", async () => {
    vi.useFakeTimers();
    const omdb = await loadOmdb();
    fetchMock.mockImplementation((url, opts = {}) =>
      opts.method === "HEAD"
        ? Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve({}),
          })
        : Promise.resolve(jsonResponse(posterPayload)),
    );

    const result = await omdb.omdbSearch({ query: "x", validate: true });

    expect(result.movies[0].poster).toBe("https://img/m404._V1_SX300.jpg");
    expect(result.movies[2].poster).toBe("https://img/m200._V1_SX300.jpg");
  });

  it("skips probing when no movie has a poster", async () => {
    vi.useFakeTimers();
    const omdb = await loadOmdb();
    fetchMock.mockResolvedValue(
      jsonResponse({
        Response: "True",
        totalResults: "1",
        Search: [
          {
            Title: "X",
            Year: "2000",
            imdbID: "tt9",
            Type: "movie",
            Poster: "N/A",
          },
        ],
      }),
    );

    const result = await omdb.omdbSearch({ query: "x", validate: true });

    expect(result.movies[0].poster).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1); // search only, no HEAD
  });

  it("keeps the poster when the probe fails with a network error", async () => {
    vi.useFakeTimers();
    const omdb = await loadOmdb();
    fetchMock.mockImplementation((url, opts = {}) =>
      opts.method === "HEAD"
        ? Promise.reject(new TypeError("network down"))
        : Promise.resolve(jsonResponse(posterPayload)),
    );

    const result = await omdb.omdbSearch({ query: "x", validate: true });

    expect(result.movies[0].poster).toBe("https://img/m404._V1_SX300.jpg");
  });

  it("stops probing and keeps posters when the request is aborted", async () => {
    vi.useFakeTimers();
    const omdb = await loadOmdb();
    const ctrl = new AbortController();
    fetchMock.mockImplementation(hangingHead);

    const promise = omdb.omdbSearch({
      query: "x",
      validate: true,
      signal: ctrl.signal,
    });
    await vi.advanceTimersByTimeAsync(0); // search resolves, probes start
    ctrl.abort();
    const result = await promise;

    expect(result.movies).toHaveLength(4);
    expect(result.movies[0].poster).toBe("https://img/m404._V1_SX300.jpg");
    await vi.advanceTimersByTimeAsync(2000); // flush the validation budget timer
  });

  it("ships unverified posters when the validation budget expires", async () => {
    vi.useFakeTimers();
    const omdb = await loadOmdb();
    const bigPayload = {
      Response: "True",
      totalResults: "20",
      Search: Array.from({ length: 20 }, (_, i) => ({
        Title: `M${i}`,
        Year: "2000",
        imdbID: `tt${i}`,
        Type: "movie",
        Poster: `https://img/m${i}._V1_SX300.jpg`,
      })),
    };
    fetchMock.mockImplementation((url, opts = {}) => {
      if (opts.method !== "HEAD") {
        return Promise.resolve(jsonResponse(bigPayload));
      }
      return new Promise((_, reject) => {
        opts.signal.addEventListener("abort", () => reject(abortError()));
      });
    });

    const promise = omdb.omdbSearch({ query: "x", validate: true });
    await vi.advanceTimersByTimeAsync(2000); // per-poster timeouts, then budget
    const result = await promise;

    // fail-open: nothing was definitively broken, so every poster survives
    expect(result.movies).toHaveLength(20);
    expect(result.movies.every((m) => m.poster)).toBe(true);
    await vi.advanceTimersByTimeAsync(2000); // remaining workers observe expiry
  });
});
