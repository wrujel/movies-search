import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup, waitFor, screen } from "@testing-library/react";
import { useEffect } from "react";
import { useMovies } from "./useMovies";
import { useInfiniteScroll } from "./useInfiniteScroll";

vi.mock("react-hot-toast", () => ({ default: { error: vi.fn() } }));

const TOTALS = { all: 40, movie: 20 };

// Like the browser's: observe() queues one entry, and after that only a change
// would. The sentinel here never leaves the root margin, so there is no change.
class AlwaysInRangeObserver {
  constructor(callback) {
    this.callback = callback;
  }
  observe() {
    this.timer = setTimeout(() => this.callback([{ isIntersecting: true }]), 1);
  }
  unobserve() {
    clearTimeout(this.timer);
  }
  disconnect() {
    clearTimeout(this.timer);
  }
}

function fetchPage(url) {
  const params = new URL(url, "http://localhost").searchParams;
  const type = params.get("type") ?? "all";
  const offset = (Number(params.get("page")) - 1) * 10;
  const length = Math.max(0, Math.min(10, TOTALS[type] - offset));
  const movies = Array.from({ length }, (_, i) => ({
    id: `${type}-${offset + i}`,
    year: "2000",
    poster: "p.jpg",
  }));
  const body = { movies, totalResults: TOTALS[type] };
  return new Promise((resolve) =>
    setTimeout(() => resolve({ ok: true, json: async () => body }), 5),
  );
}

function List({ type }) {
  const { rawCount, hasMore, loading, loadingMore, getMovies, loadMore } =
    useMovies({ query: "batman", type });
  const sentinelRef = useInfiniteScroll({
    onLoadMore: loadMore,
    enabled: hasMore && !loading && !loadingMore,
  });
  useEffect(() => {
    getMovies({ query: "batman" });
  }, [getMovies]);
  return (
    <>
      <output>{`${type}: ${rawCount}`}</output>
      {hasMore && <div ref={sentinelRef}>Loading more…</div>}
    </>
  );
}

beforeEach(() => {
  // act() would flush every update on its own and hide the batching that
  // caused the bug, so let React schedule renders as it does in the browser.
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false);
  vi.stubGlobal("IntersectionObserver", AlwaysInRangeObserver);
  vi.stubGlobal("fetch", vi.fn(fetchPage));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("keeps loading pages after a filter is cleared and results come from cache", async () => {
  const { rerender } = render(<List type="all" />);
  await waitFor(() => expect(screen.getByText("all: 40")).toBeTruthy());

  rerender(<List type="movie" />);
  await waitFor(() => expect(screen.getByText("movie: 20")).toBeTruthy());
  const requests = fetch.mock.calls.length;

  rerender(<List type="all" />);
  await waitFor(() => expect(screen.getByText("all: 40")).toBeTruthy());
  expect(screen.queryByText("Loading more…")).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(requests); // every page was cached
});
