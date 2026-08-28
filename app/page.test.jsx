import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";

// Shared, controllable fakes for every hook/service the page wires together.
const h = await vi.hoisted(async () => {
  const { createElement } = await import("react");
  return {
    el: createElement,
    state: {
      initialQuery: "",
      searchError: null,
      movies: null,
      rawCount: 0,
      totalResults: 0,
      loading: false,
      loadingMore: false,
      fetchError: null,
      hasMore: false,
      suggestions: [],
      loadingSuggestions: false,
      recentsList: [],
      debouncedHasCancel: true,
    },
    captured: {
      moviesOpts: null,
      autocompleteOpts: null,
      debouncedFn: null,
      infiniteScrollOpts: null,
    },
    getMovies: vi.fn(),
    loadMore: vi.fn(),
    reset: vi.fn(),
    markPosterBroken: vi.fn(),
    recentsAdd: vi.fn(),
    recentsRemove: vi.fn(),
    favoritesHas: vi.fn(),
    favoritesToggle: vi.fn(),
    debounced: vi.fn(),
    debouncedCancel: vi.fn(),
    getMovieDetail: vi.fn(),
  };
});

vi.mock("./hooks/useSearch", async () => {
  const { useState } = await import("react");
  return {
    useSearch: () => {
      const [query, setQuery] = useState(h.state.initialQuery);
      return { query, setQuery, error: h.state.searchError };
    },
  };
});

vi.mock("./hooks/useMovies", () => ({
  useMovies: (opts) => {
    h.captured.moviesOpts = opts;
    return {
      movies: h.state.movies,
      rawCount: h.state.rawCount,
      totalResults: h.state.totalResults,
      loading: h.state.loading,
      loadingMore: h.state.loadingMore,
      error: h.state.fetchError,
      hasMore: h.state.hasMore,
      getMovies: h.getMovies,
      loadMore: h.loadMore,
      reset: h.reset,
      markPosterBroken: h.markPosterBroken,
    };
  },
}));

vi.mock("./hooks/useAutocomplete", () => ({
  useAutocomplete: (opts) => {
    h.captured.autocompleteOpts = opts;
    return {
      suggestions: h.state.suggestions,
      loading: h.state.loadingSuggestions,
    };
  },
}));

vi.mock("./hooks/useFavorites", () => ({
  useFavorites: () => ({ has: h.favoritesHas, toggle: h.favoritesToggle }),
}));

vi.mock("./hooks/useRecentSearches", () => ({
  useRecentSearches: () => ({
    recents: h.state.recentsList,
    add: h.recentsAdd,
    remove: h.recentsRemove,
  }),
}));

vi.mock("./hooks/useInfiniteScroll", () => ({
  useInfiniteScroll: (opts) => {
    h.captured.infiniteScrollOpts = opts;
    return () => {};
  },
}));

vi.mock("./hooks/useDebouncedCallback", () => ({
  useDebouncedCallback: (fn) => {
    h.captured.debouncedFn = fn;
    if (h.state.debouncedHasCancel) h.debounced.cancel = h.debouncedCancel;
    else delete h.debounced.cancel;
    return h.debounced;
  },
}));

vi.mock("./services/searchMovies", () => ({
  getMovieDetail: h.getMovieDetail,
}));

// --- Component stubs: expose the props the page passes via DOM + buttons ---

vi.mock("./components/Hero", () => ({
  default: (props) =>
    h.el("div", {
      "data-testid": "hero",
      "data-collapsed": String(props.collapsed),
    }),
}));

vi.mock("./components/Toaster", () => ({
  default: () => h.el("div", { "data-testid": "toaster" }),
}));

vi.mock("./components/Spinner", () => ({
  default: () => h.el("div", { "data-testid": "spinner" }),
  SkeletonCard: () => h.el("div", { "data-testid": "skeleton-card" }),
}));

vi.mock("./components/SearchBar", () => ({
  default: (props) =>
    h.el(
      "div",
      { "data-testid": "search-bar" },
      h.el("input", {
        "data-testid": "search-input",
        value: props.value,
        onChange: props.onChange,
      }),
      props.error
        ? h.el("span", { "data-testid": "search-error" }, props.error)
        : null,
      h.el(
        "span",
        { "data-testid": "sb-suggestions" },
        String(props.suggestions?.length),
      ),
      h.el(
        "span",
        { "data-testid": "sb-recents" },
        String(props.recents?.length),
      ),
      h.el(
        "span",
        { "data-testid": "sb-loading-suggestions" },
        String(props.loadingSuggestions),
      ),
      h.el("button", { "data-testid": "sb-clear", onClick: props.onClear }),
      h.el("button", {
        "data-testid": "sb-select-valid",
        onClick: () => props.onSelect("batman"),
      }),
      h.el("button", {
        "data-testid": "sb-select-invalid",
        onClick: () => props.onSelect("ab"),
      }),
      h.el("button", {
        "data-testid": "sb-select-blank",
        onClick: () => props.onSelect("   "),
      }),
      h.el("button", {
        "data-testid": "sb-select-nonstring",
        onClick: () => props.onSelect(null),
      }),
      h.el("button", {
        "data-testid": "sb-remove-recent",
        onClick: () => props.onRemoveRecent("batman"),
      }),
    ),
}));

vi.mock("./components/FilterBar", () => ({
  default: (props) =>
    h.el(
      "div",
      { "data-testid": "filter-bar" },
      h.el(
        "span",
        { "data-testid": "fb-state" },
        JSON.stringify({
          sort: props.sort,
          type: props.type,
          yearRange: props.yearRange,
          includeNoPoster: props.includeNoPoster,
        }),
      ),
      h.el("button", {
        "data-testid": "fb-type-movie",
        onClick: () => props.onTypeChange("movie"),
      }),
      h.el("button", {
        "data-testid": "fb-sort-desc",
        onClick: () => props.onSortChange("desc"),
      }),
      h.el("button", {
        "data-testid": "fb-year-equal",
        onClick: () => props.onYearRangeChange([2020, 2020]),
      }),
      h.el("button", {
        "data-testid": "fb-year-range",
        onClick: () => props.onYearRangeChange([2020, 2021]),
      }),
      h.el("button", {
        "data-testid": "fb-year-from",
        onClick: () => props.onYearRangeChange([2020, null]),
      }),
      h.el("button", {
        "data-testid": "fb-year-to",
        onClick: () => props.onYearRangeChange([null, 2021]),
      }),
      h.el("button", {
        "data-testid": "fb-noposter",
        onClick: () => props.onIncludeNoPosterChange(true),
      }),
    ),
}));

vi.mock("./components/EmptyState", () => ({
  default: (props) =>
    h.el(
      "div",
      {
        "data-testid": "empty-state",
        "data-variant": props.variant,
        "data-error": props.error ?? "",
      },
      h.el("button", {
        "data-testid": "es-suggest-valid",
        onClick: () => props.onSuggestionClick("batman"),
      }),
      h.el("button", {
        "data-testid": "es-suggest-invalid",
        onClick: () => props.onSuggestionClick("ab"),
      }),
    ),
}));

vi.mock("./components/Movies", () => ({
  Movies: (props) =>
    h.el(
      "div",
      { "data-testid": "movies", "data-count": props.movies.length },
      h.el("button", {
        "data-testid": "mv-select",
        onClick: () => props.onSelect({ id: "tt1", title: "Batman" }),
      }),
      h.el("button", {
        "data-testid": "mv-prefetch",
        onClick: () => props.onPrefetch("tt1"),
      }),
      h.el("button", {
        "data-testid": "mv-fav",
        onClick: () => props.onFavoriteToggle("tt1"),
      }),
      h.el("button", {
        "data-testid": "mv-poster",
        onClick: () => props.onPosterError("tt1"),
      }),
    ),
}));

vi.mock("./components/MovieModal", () => ({
  default: (props) =>
    h.el(
      "div",
      {
        "data-testid": "movie-modal",
        "data-movie": props.movie ? props.movie.id : "",
        "data-favorite": String(props.isFavorite),
      },
      h.el("button", { "data-testid": "mm-close", onClick: props.onClose }),
      h.el("button", {
        "data-testid": "mm-fav",
        onClick: () => props.onFavoriteToggle("tt1"),
      }),
    ),
}));

import Home from "./page";

const movie = { id: "tt1", title: "Batman" };
const movie2 = { id: "tt2", title: "Batman Returns" };

function renderHome() {
  return render(h.el(Home));
}

function changeQuery(value) {
  fireEvent.change(screen.getByTestId("search-input"), {
    target: { value },
  });
}

beforeEach(() => {
  Object.assign(h.state, {
    initialQuery: "",
    searchError: null,
    movies: null,
    rawCount: 0,
    totalResults: 0,
    loading: false,
    loadingMore: false,
    fetchError: null,
    hasMore: false,
    suggestions: [],
    loadingSuggestions: false,
    recentsList: [],
    debouncedHasCancel: true,
  });
  vi.clearAllMocks();
  h.favoritesHas.mockReturnValue(false);
  h.getMovieDetail.mockResolvedValue({});
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe("Home — initial render", () => {
  it("renders the idle empty state with the toolbar hidden", () => {
    renderHome();
    expect(screen.getByTestId("toaster")).not.toBeNull();
    expect(screen.getByTestId("hero").dataset.collapsed).toBe("false");
    expect(screen.getByTestId("empty-state").dataset.variant).toBe("idle");
    expect(screen.queryByTestId("filter-bar")).toBeNull();
    expect(screen.queryByTestId("movies")).toBeNull();
    expect(screen.queryByTestId("spinner")).toBeNull();
    expect(screen.getByTestId("search-input").value).toBe("");
    expect(screen.getByTestId("movie-modal").dataset.movie).toBe("");
    expect(h.captured.infiniteScrollOpts.enabled).toBe(false);
    expect(h.captured.infiniteScrollOpts.rootMargin).toBe("1000px");
    expect(h.captured.infiniteScrollOpts.onLoadMore).toBe(h.loadMore);
  });

  it("renders no empty state when idle with an empty movie list", () => {
    h.state.movies = [];
    renderHome();
    expect(screen.queryByTestId("empty-state")).toBeNull();
    expect(screen.queryByTestId("movies")).toBeNull();
  });

  it("renders nothing while a valid search is still pending", () => {
    h.state.initialQuery = "batman";
    renderHome();
    expect(screen.queryByTestId("empty-state")).toBeNull();
    expect(screen.queryByTestId("movies")).toBeNull();
    expect(screen.queryByTestId("skeleton-card")).toBeNull();
  });
});

describe("Home — handleChange", () => {
  it("ignores input that starts with a space", () => {
    renderHome();
    changeQuery(" batman");
    expect(screen.getByTestId("search-input").value).toBe("");
    expect(h.debounced).not.toHaveBeenCalled();
    expect(h.debouncedCancel).not.toHaveBeenCalled();
  });

  it("debounces the search for a valid query", () => {
    renderHome();
    changeQuery("batman");
    expect(screen.getByTestId("search-input").value).toBe("batman");
    expect(h.debounced).toHaveBeenCalledWith("batman");
    expect(h.debouncedCancel).not.toHaveBeenCalled();
  });

  it("cancels the pending debounce for an invalid query", () => {
    renderHome();
    changeQuery("ab");
    expect(screen.getByTestId("search-input").value).toBe("ab");
    expect(h.debounced).not.toHaveBeenCalled();
    expect(h.debouncedCancel).toHaveBeenCalledTimes(1);
  });

  it("tolerates a debounced helper without cancel()", () => {
    h.state.debouncedHasCancel = false;
    renderHome();
    changeQuery("ab");
    expect(screen.getByTestId("search-input").value).toBe("ab");
  });
});

describe("Home — handleClear", () => {
  it("clears the query, cancels the debounce and resets results", () => {
    h.state.initialQuery = "batman";
    h.state.movies = [movie];
    h.state.rawCount = 1;
    h.state.totalResults = 1;
    renderHome();
    vi.clearAllMocks();
    fireEvent.click(screen.getByTestId("sb-clear"));
    expect(screen.getByTestId("search-input").value).toBe("");
    expect(h.debouncedCancel).toHaveBeenCalledTimes(1);
    expect(h.reset).toHaveBeenCalledTimes(1);
  });

  it("tolerates a debounced helper without cancel()", () => {
    h.state.debouncedHasCancel = false;
    h.state.initialQuery = "batman";
    renderHome();
    fireEvent.click(screen.getByTestId("sb-clear"));
    expect(screen.getByTestId("search-input").value).toBe("");
    expect(h.reset).toHaveBeenCalledTimes(1);
  });
});

describe("Home — handleSuggestion (EmptyState suggestion click)", () => {
  it("applies a valid suggestion and debounces the search", () => {
    renderHome();
    fireEvent.click(screen.getByTestId("es-suggest-valid"));
    expect(screen.getByTestId("search-input").value).toBe("batman");
    expect(h.debounced).toHaveBeenCalledWith("batman");
  });

  it("applies an invalid suggestion without searching", () => {
    renderHome();
    fireEvent.click(screen.getByTestId("es-suggest-invalid"));
    expect(screen.getByTestId("search-input").value).toBe("ab");
    expect(h.debounced).not.toHaveBeenCalled();
  });
});

describe("Home — handleSuggestionSelect", () => {
  it("fetches immediately and saves the term to recents", () => {
    renderHome();
    fireEvent.click(screen.getByTestId("sb-select-valid"));
    expect(screen.getByTestId("search-input").value).toBe("batman");
    expect(h.debouncedCancel).toHaveBeenCalledTimes(1);
    expect(h.getMovies).toHaveBeenCalledWith({ query: "batman" });
    expect(h.recentsAdd).toHaveBeenCalledWith("batman");
  });

  it("skips the fetch for a non-blank but invalid term", () => {
    renderHome();
    fireEvent.click(screen.getByTestId("sb-select-invalid"));
    expect(screen.getByTestId("search-input").value).toBe("ab");
    expect(h.debouncedCancel).toHaveBeenCalledTimes(1);
    expect(h.getMovies).not.toHaveBeenCalled();
    expect(h.recentsAdd).not.toHaveBeenCalled();
  });

  it("ignores blank and non-string terms entirely", () => {
    renderHome();
    fireEvent.click(screen.getByTestId("sb-select-blank"));
    fireEvent.click(screen.getByTestId("sb-select-nonstring"));
    expect(screen.getByTestId("search-input").value).toBe("");
    expect(h.getMovies).not.toHaveBeenCalled();
    expect(h.recentsAdd).not.toHaveBeenCalled();
    expect(h.debouncedCancel).not.toHaveBeenCalled();
  });

  it("tolerates a debounced helper without cancel()", () => {
    h.state.debouncedHasCancel = false;
    renderHome();
    fireEvent.click(screen.getByTestId("sb-select-valid"));
    expect(h.getMovies).toHaveBeenCalledWith({ query: "batman" });
    expect(h.recentsAdd).toHaveBeenCalledWith("batman");
  });
});

describe("Home — debounced search callback", () => {
  it("fetches when the debounce fires with a valid query", () => {
    renderHome();
    act(() => h.captured.debouncedFn("batman"));
    expect(h.getMovies).toHaveBeenCalledWith({ query: "batman" });
  });

  it("does nothing when the debounce fires with an invalid query", () => {
    renderHome();
    act(() => h.captured.debouncedFn("ab"));
    expect(h.getMovies).not.toHaveBeenCalled();
  });
});

describe("Home — saving searches to recents", () => {
  it("saves once results arrive and never twice for the same query", () => {
    h.state.initialQuery = "batman";
    h.state.loading = true;
    h.state.movies = [movie];
    const { rerender } = renderHome();
    // Still loading: nothing saved yet.
    expect(h.recentsAdd).not.toHaveBeenCalled();

    h.state.loading = false;
    rerender(h.el(Home));
    expect(h.recentsAdd).toHaveBeenCalledWith("batman");
    expect(h.recentsAdd).toHaveBeenCalledTimes(1);

    // More results for the same query: the ref guard prevents a duplicate.
    h.state.movies = [movie, movie2];
    rerender(h.el(Home));
    expect(h.recentsAdd).toHaveBeenCalledTimes(1);
  });

  it("does not save when there are no movies", () => {
    h.state.initialQuery = "batman";
    h.state.movies = null;
    const { rerender } = renderHome();
    expect(h.recentsAdd).not.toHaveBeenCalled();
    h.state.movies = [];
    rerender(h.el(Home));
    expect(h.recentsAdd).not.toHaveBeenCalled();
  });

  it("does not save for an empty query", () => {
    h.state.initialQuery = "";
    h.state.movies = [movie];
    renderHome();
    expect(h.recentsAdd).not.toHaveBeenCalled();
  });
});

describe("Home — year/type refire effect", () => {
  it("re-fires the search when type or effective year changes", () => {
    h.state.initialQuery = "batman";
    h.state.movies = [movie];
    h.state.rawCount = 1;
    h.state.totalResults = 1;
    renderHome();
    expect(h.getMovies).toHaveBeenCalledTimes(1);
    expect(h.getMovies).toHaveBeenLastCalledWith({ query: "batman" });

    fireEvent.click(screen.getByTestId("fb-type-movie"));
    expect(h.captured.moviesOpts.type).toBe("movie");
    expect(h.getMovies).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByTestId("fb-year-equal"));
    expect(h.captured.moviesOpts.year).toBe(2020);
    expect(h.getMovies).toHaveBeenCalledTimes(3);
    expect(h.debouncedCancel).toHaveBeenCalled();
  });

  it("does not fire on mount for an invalid query", () => {
    h.state.initialQuery = "ab";
    renderHome();
    expect(h.getMovies).not.toHaveBeenCalled();
  });

  it("tolerates a debounced helper without cancel()", () => {
    h.state.debouncedHasCancel = false;
    h.state.initialQuery = "batman";
    renderHome();
    expect(h.getMovies).toHaveBeenCalledWith({ query: "batman" });
  });
});

describe("Home — filters", () => {
  function renderWithResults() {
    h.state.initialQuery = "batman";
    h.state.movies = [movie];
    h.state.rawCount = 1;
    h.state.totalResults = 1;
    return renderHome();
  }

  it("computes effectiveYear only when from and to match", () => {
    renderWithResults();
    expect(h.captured.moviesOpts.year).toBeNull();

    fireEvent.click(screen.getByTestId("fb-year-equal"));
    expect(h.captured.moviesOpts.year).toBe(2020);

    fireEvent.click(screen.getByTestId("fb-year-range"));
    expect(h.captured.moviesOpts.year).toBeNull();
  });

  it("treats a from-only range as no effective year and marks filters active", () => {
    renderWithResults();
    fireEvent.click(screen.getByTestId("fb-year-from"));
    expect(h.captured.moviesOpts.year).toBeNull();
    expect(h.captured.moviesOpts.yearRange).toEqual([2020, null]);
    expect(screen.getByTestId("filter-bar")).not.toBeNull();
  });

  it("treats a to-only range as no effective year and marks filters active", () => {
    renderWithResults();
    fireEvent.click(screen.getByTestId("fb-year-to"));
    expect(h.captured.moviesOpts.year).toBeNull();
    expect(h.captured.moviesOpts.yearRange).toEqual([null, 2021]);
    expect(screen.getByTestId("filter-bar")).not.toBeNull();
  });

  it("updates sort and poster filters without refiring the search", () => {
    renderWithResults();
    vi.clearAllMocks();

    fireEvent.click(screen.getByTestId("fb-sort-desc"));
    expect(h.captured.moviesOpts.sort).toBe("desc");

    fireEvent.click(screen.getByTestId("fb-noposter"));
    expect(h.captured.moviesOpts.includeNoPoster).toBe(true);

    // Neither sort nor includeNoPoster is in the refire effect's deps.
    expect(h.getMovies).not.toHaveBeenCalled();
  });
});

describe("Home — results display", () => {
  it("shows 'of N results' when more pages exist than loaded", () => {
    h.state.initialQuery = "batman";
    h.state.movies = [movie];
    h.state.rawCount = 1;
    h.state.totalResults = 50;
    renderHome();
    expect(screen.getByTestId("hero").dataset.collapsed).toBe("true");
    expect(screen.getByText("of")).not.toBeNull();
    expect(screen.getByText("50")).not.toBeNull();
    expect(screen.getByTestId("movies").dataset.count).toBe("1");
    expect(screen.getByTestId("filter-bar")).not.toBeNull();
  });

  it("shows a plain count when totals match, and when filtered below rawCount", () => {
    h.state.initialQuery = "batman";
    h.state.movies = [movie];
    h.state.rawCount = 1;
    h.state.totalResults = 1;
    const { rerender } = renderHome();
    expect(screen.queryByText("of")).toBeNull();
    expect(screen.getByText("results")).not.toBeNull();

    // visibleCount !== rawCount (client-side narrowing): still plain "results".
    h.state.rawCount = 2;
    h.state.totalResults = 2;
    rerender(h.el(Home));
    expect(screen.queryByText("of")).toBeNull();
  });

  it("keeps the toolbar and shows no-matches when filters empty the list", () => {
    h.state.initialQuery = "batman";
    h.state.movies = [movie];
    h.state.rawCount = 1;
    h.state.totalResults = 1;
    const { rerender } = renderHome();
    fireEvent.click(screen.getByTestId("fb-type-movie"));

    h.state.movies = [];
    h.state.rawCount = 0;
    h.state.totalResults = 0;
    rerender(h.el(Home));
    expect(screen.getByTestId("filter-bar")).not.toBeNull();
    expect(screen.getByTestId("empty-state").dataset.variant).toBe(
      "no-matches",
    );
  });

  it("shows no-matches when the server has matches but none are shown", () => {
    h.state.initialQuery = "batman";
    h.state.movies = [];
    h.state.rawCount = 5;
    h.state.totalResults = 5;
    renderHome();
    expect(screen.getByTestId("empty-state").dataset.variant).toBe(
      "no-matches",
    );
    expect(screen.getByTestId("filter-bar")).not.toBeNull();
  });

  it("shows no-results for an unfiltered search with zero matches", () => {
    h.state.initialQuery = "batman";
    h.state.movies = [];
    h.state.rawCount = 0;
    h.state.totalResults = 0;
    renderHome();
    expect(screen.getByTestId("empty-state").dataset.variant).toBe(
      "no-results",
    );
    expect(screen.queryByTestId("filter-bar")).toBeNull();
  });

  it("shows the error variant when the fetch failed", () => {
    h.state.initialQuery = "batman";
    h.state.fetchError = "Network down";
    renderHome();
    const empty = screen.getByTestId("empty-state");
    expect(empty.dataset.variant).toBe("error");
    expect(empty.dataset.error).toBe("Network down");
  });

  it("hides results while the query fails validation", () => {
    h.state.initialQuery = "ab";
    h.state.searchError = "Please enter at least 3 characters";
    h.state.movies = [movie];
    h.state.rawCount = 1;
    renderHome();
    expect(screen.getByTestId("search-error").textContent).toBe(
      "Please enter at least 3 characters",
    );
    expect(screen.queryByTestId("filter-bar")).toBeNull();
    expect(screen.queryByTestId("movies")).toBeNull();
    expect(screen.queryByTestId("empty-state")).toBeNull();
    expect(h.captured.infiniteScrollOpts.enabled).toBe(false);
  });
});

describe("Home — loading states", () => {
  it("shows the skeleton grid during the first load", () => {
    h.state.initialQuery = "batman";
    h.state.loading = true;
    renderHome();
    expect(screen.getAllByTestId("skeleton-card")).toHaveLength(10);
    expect(screen.queryByTestId("empty-state")).toBeNull();
    expect(screen.queryByTestId("movies")).toBeNull();
  });

  it("keeps loaded results visible while loading", () => {
    h.state.initialQuery = "batman";
    h.state.loading = true;
    h.state.movies = [movie];
    h.state.rawCount = 1;
    h.state.totalResults = 1;
    renderHome();
    expect(screen.queryByTestId("skeleton-card")).toBeNull();
    expect(screen.getByTestId("movies")).not.toBeNull();
  });

  it("shows the has-more sentinel and toggles infinite scroll", () => {
    h.state.initialQuery = "batman";
    h.state.movies = [movie];
    h.state.rawCount = 1;
    h.state.totalResults = 50;
    h.state.hasMore = true;
    const { rerender } = renderHome();
    expect(screen.getByText(/Loading more/)).not.toBeNull();
    expect(screen.getByTestId("spinner")).not.toBeNull();
    expect(h.captured.infiniteScrollOpts.enabled).toBe(true);

    // While a page is being fetched, infinite scroll is disabled.
    h.state.loadingMore = true;
    rerender(h.el(Home));
    expect(h.captured.infiniteScrollOpts.enabled).toBe(false);
    expect(screen.getByText(/Loading more/)).not.toBeNull();

    // A validation error hides the toolbar and disables the sentinel.
    h.state.loadingMore = false;
    h.state.searchError = "Please remove special characters";
    rerender(h.el(Home));
    expect(h.captured.infiniteScrollOpts.enabled).toBe(false);
    expect(screen.queryByText(/Loading more/)).toBeNull();
  });
});

describe("Home — movie modal and card actions", () => {
  function renderWithResults() {
    h.state.initialQuery = "batman";
    h.state.movies = [movie];
    h.state.rawCount = 1;
    h.state.totalResults = 1;
    return renderHome();
  }

  it("opens the modal on select and closes it", () => {
    renderWithResults();
    expect(screen.getByTestId("movie-modal").dataset.movie).toBe("");

    fireEvent.click(screen.getByTestId("mv-select"));
    expect(screen.getByTestId("movie-modal").dataset.movie).toBe("tt1");
    expect(h.favoritesHas).toHaveBeenCalledWith("tt1");
    expect(screen.getByTestId("movie-modal").dataset.favorite).toBe("false");

    fireEvent.click(screen.getByTestId("mm-close"));
    expect(screen.getByTestId("movie-modal").dataset.movie).toBe("");
  });

  it("passes the favorite state of the selected movie to the modal", () => {
    h.favoritesHas.mockReturnValue(true);
    renderWithResults();
    fireEvent.click(screen.getByTestId("mv-select"));
    expect(screen.getByTestId("movie-modal").dataset.favorite).toBe("true");
  });

  it("forwards favorite toggles and poster errors", () => {
    renderWithResults();
    fireEvent.click(screen.getByTestId("mv-fav"));
    expect(h.favoritesToggle).toHaveBeenCalledWith("tt1");

    fireEvent.click(screen.getByTestId("mv-poster"));
    expect(h.markPosterBroken).toHaveBeenCalledWith("tt1");

    fireEvent.click(screen.getByTestId("mv-select"));
    fireEvent.click(screen.getByTestId("mm-fav"));
    expect(h.favoritesToggle).toHaveBeenCalledWith("tt1");
  });
});

describe("Home — prefetchDetail", () => {
  it("warms the detail cache on hover", async () => {
    h.state.initialQuery = "batman";
    h.state.movies = [movie];
    h.state.rawCount = 1;
    h.state.totalResults = 1;
    renderHome();
    fireEvent.click(screen.getByTestId("mv-prefetch"));
    expect(h.getMovieDetail).toHaveBeenCalledWith({ id: "tt1" });
    await act(async () => {});
  });

  it("swallows prefetch errors", async () => {
    h.getMovieDetail.mockRejectedValue(new Error("boom"));
    h.state.initialQuery = "batman";
    h.state.movies = [movie];
    h.state.rawCount = 1;
    h.state.totalResults = 1;
    renderHome();
    fireEvent.click(screen.getByTestId("mv-prefetch"));
    expect(h.getMovieDetail).toHaveBeenCalledWith({ id: "tt1" });
    await act(async () => {});
  });
});

describe("Home — search bar wiring", () => {
  it("passes suggestions, recents and loading flags through", () => {
    h.state.suggestions = [{ id: "tt1" }, { id: "tt2" }];
    h.state.recentsList = ["batman", "superman", "alien"];
    h.state.loadingSuggestions = true;
    renderHome();
    expect(screen.getByTestId("sb-suggestions").textContent).toBe("2");
    expect(screen.getByTestId("sb-recents").textContent).toBe("3");
    expect(screen.getByTestId("sb-loading-suggestions").textContent).toBe(
      "true",
    );
  });

  it("removes a recent search", () => {
    renderHome();
    fireEvent.click(screen.getByTestId("sb-remove-recent"));
    expect(h.recentsRemove).toHaveBeenCalledWith("batman");
  });
});
