import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Movies } from "./Movies";
import searchResults from "../mocks/search-with-results.json";

// Plain <img> for next/image; keep `priority` observable as a data attribute
// so the first-row eager-loading logic can be asserted.
vi.mock("next/image", () => ({
  default: ({ fill, priority, placeholder, blurDataURL, ...imgProps }) => (
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    <img data-priority={String(Boolean(priority))} {...imgProps} />
  ),
}));

const movies = searchResults.Search.map((m) => ({
  id: m.imdbID,
  title: m.Title,
  year: m.Year,
  poster: m.Poster,
}));

afterEach(cleanup);

describe("Movies", () => {
  it("renders nothing without a movies prop", () => {
    const { container } = render(<Movies />);
    expect(container.firstChild).toBeNull();
  });

  it("renders nothing for null or empty movie lists", () => {
    const { container, rerender } = render(<Movies movies={null} />);
    expect(container.firstChild).toBeNull();

    rerender(<Movies movies={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it("renders a grid with one card per movie", () => {
    render(<Movies movies={movies} />);

    expect(screen.getAllByRole("listitem")).toHaveLength(movies.length);
    expect(screen.getByText("Avengers: Endgame")).toBeTruthy();
    expect(screen.getByText("Avengers Assemble")).toBeTruthy();
  });

  it("eager-loads only the first row of posters (index < 5)", () => {
    render(<Movies movies={movies} />);

    const priorities = screen
      .getAllByRole("img")
      .map((img) => img.getAttribute("data-priority"));

    expect(priorities).toEqual([
      "true",
      "true",
      "true",
      "true",
      "true",
      "false",
      "false",
      "false",
      "false",
      "false",
    ]);
  });

  it("wires per-card callbacks with the right movie", () => {
    const onSelect = vi.fn();
    const onFavoriteToggle = vi.fn();
    const onPrefetch = vi.fn();
    render(
      <Movies
        movies={movies}
        onSelect={onSelect}
        onFavoriteToggle={onFavoriteToggle}
        onPrefetch={onPrefetch}
      />,
    );

    const cards = screen.getAllByRole("button", { name: /avengers/i });
    fireEvent.click(cards[1]);
    expect(onSelect).toHaveBeenCalledWith(movies[1]);

    fireEvent.click(
      screen.getAllByRole("button", { name: "Add to favourites" })[2],
    );
    expect(onFavoriteToggle).toHaveBeenCalledWith(movies[2]);

    fireEvent.mouseEnter(cards[3]);
    expect(onPrefetch).toHaveBeenCalledWith(movies[3].id);
  });

  it("marks favourites per card via the isFavorite lookup", () => {
    render(
      <Movies movies={movies} isFavorite={(id) => id === "tt0848228"} />,
    );

    expect(
      screen.getAllByRole("button", { name: "Remove from favourites" }),
    ).toHaveLength(1);
    expect(
      screen.getAllByRole("button", { name: "Add to favourites" }),
    ).toHaveLength(movies.length - 1);
  });

  it("renders all cards as non-favourites without an isFavorite lookup", () => {
    render(<Movies movies={movies} />);

    expect(
      screen.getAllByRole("button", { name: "Add to favourites" }),
    ).toHaveLength(movies.length);
  });
});
