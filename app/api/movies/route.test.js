import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "./route";
import { omdbDetailsBatch } from "../../lib/omdb";

vi.mock("../../lib/omdb", () => ({ omdbDetailsBatch: vi.fn() }));

// Route handlers receive a NextRequest; a plain web Request plus a `nextUrl`
// URL stand-in is enough for the `nextUrl.searchParams` / `signal` usage here.
function makeRequest(url) {
  const request = new Request(url);
  request.nextUrl = new URL(url);
  return request;
}

function abortError() {
  const err = new Error("Aborted");
  err.name = "AbortError";
  return err;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/movies", () => {
  it("parses and trims the ids list, dropping empty entries", async () => {
    const movies = [{ id: "tt1", title: "Alien" }];
    omdbDetailsBatch.mockResolvedValue(movies);

    const res = await GET(
      makeRequest("http://localhost/api/movies?ids=tt1,%20tt2%20,,tt3"),
    );

    expect(omdbDetailsBatch).toHaveBeenCalledWith({
      ids: ["tt1", "tt2", "tt3"],
      signal: expect.any(AbortSignal),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ movies });
    expect(res.headers.get("cache-control")).toBe(
      "public, s-maxage=600, stale-while-revalidate=3600",
    );
  });

  it("defaults to an empty id list when the param is missing", async () => {
    omdbDetailsBatch.mockResolvedValue([]);

    const res = await GET(makeRequest("http://localhost/api/movies"));

    expect(omdbDetailsBatch).toHaveBeenCalledWith({
      ids: [],
      signal: expect.any(AbortSignal),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ movies: [] });
  });

  it("answers 499 when the request is aborted upstream", async () => {
    omdbDetailsBatch.mockRejectedValue(abortError());

    const res = await GET(makeRequest("http://localhost/api/movies?ids=tt1"));

    expect(res.status).toBe(499);
    expect(await res.text()).toBe("");
  });

  it("maps upstream failures to 502 with the error message", async () => {
    omdbDetailsBatch.mockRejectedValue(new Error("OMDB API is not configured."));

    const res = await GET(makeRequest("http://localhost/api/movies?ids=tt1"));

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: "OMDB API is not configured.",
    });
  });
});
