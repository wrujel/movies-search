import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "./route";
import { omdbDetail } from "../../../lib/omdb";

vi.mock("../../../lib/omdb", () => ({ omdbDetail: vi.fn() }));

function abortError() {
  const err = new Error("Aborted");
  err.name = "AbortError";
  return err;
}

// Next 15+: route params arrive as a promise on the second-arg context.
function contextWithId(id) {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/movie/[id]", () => {
  it("returns the detail with long-lived cache headers", async () => {
    const detail = { id: "tt123", title: "Alien" };
    omdbDetail.mockResolvedValue(detail);

    const res = await GET(
      new Request("http://localhost/api/movie/tt123"),
      contextWithId("tt123"),
    );

    expect(omdbDetail).toHaveBeenCalledWith({
      id: "tt123",
      signal: expect.any(AbortSignal),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(detail);
    expect(res.headers.get("cache-control")).toBe(
      "public, s-maxage=3600, stale-while-revalidate=86400",
    );
  });

  it("answers 404 when the movie does not exist", async () => {
    omdbDetail.mockResolvedValue(null);

    const res = await GET(
      new Request("http://localhost/api/movie/tt000"),
      contextWithId("tt000"),
    );

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not found" });
  });

  it("answers 499 when the request is aborted upstream", async () => {
    omdbDetail.mockRejectedValue(abortError());

    const res = await GET(
      new Request("http://localhost/api/movie/tt123"),
      contextWithId("tt123"),
    );

    expect(res.status).toBe(499);
    expect(await res.text()).toBe("");
  });

  it("maps upstream failures to 502 with the error message", async () => {
    omdbDetail.mockRejectedValue(new Error("Request failed (500)."));

    const res = await GET(
      new Request("http://localhost/api/movie/tt123"),
      contextWithId("tt123"),
    );

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "Request failed (500)." });
  });
});
