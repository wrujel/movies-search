import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "./route";
import { omdbSearch } from "../../lib/omdb";

vi.mock("../../lib/omdb", () => ({ omdbSearch: vi.fn() }));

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

describe("GET /api/search", () => {
  it("forwards parsed params to omdbSearch and returns its data with CDN cache headers", async () => {
    const data = { movies: [{ id: "tt1", title: "Alien" }], totalResults: 1 };
    omdbSearch.mockResolvedValue(data);

    const res = await GET(
      makeRequest(
        "http://localhost/api/search?query=alien&page=2&type=movie&year=1979&validate=1",
      ),
    );

    expect(omdbSearch).toHaveBeenCalledWith({
      query: "alien",
      page: 2,
      type: "movie",
      year: "1979",
      validate: true,
      signal: expect.any(AbortSignal),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(data);
    expect(res.headers.get("cache-control")).toBe(
      "public, s-maxage=60, stale-while-revalidate=300",
    );
  });

  it("applies defaults when optional params are missing", async () => {
    omdbSearch.mockResolvedValue({ movies: [], totalResults: 0 });

    const res = await GET(makeRequest("http://localhost/api/search?query=a"));

    expect(omdbSearch).toHaveBeenCalledWith({
      query: "a",
      page: 1,
      type: undefined,
      year: undefined,
      validate: false,
      signal: expect.any(AbortSignal),
    });
    expect(res.status).toBe(200);
  });

  it("falls back to page 1 for a missing query or a non-numeric page", async () => {
    omdbSearch.mockResolvedValue({ movies: [], totalResults: 0 });

    await GET(makeRequest("http://localhost/api/search?page=abc"));
    expect(omdbSearch).toHaveBeenCalledWith(
      expect.objectContaining({ query: "", page: 1 }),
    );

    await GET(makeRequest("http://localhost/api/search?query=a&page=abc"));
    expect(omdbSearch).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1 }),
    );
  });

  it("answers 499 when the request is aborted upstream", async () => {
    omdbSearch.mockRejectedValue(abortError());

    const res = await GET(makeRequest("http://localhost/api/search?query=a"));

    expect(res.status).toBe(499);
    expect(await res.text()).toBe("");
  });

  it("maps upstream failures to 502 with the error message", async () => {
    omdbSearch.mockRejectedValue(new Error("Upstream OMDB request failed."));

    const res = await GET(makeRequest("http://localhost/api/search?query=a"));

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: "Upstream OMDB request failed.",
    });
  });
});
