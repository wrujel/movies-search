import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import MovieCard from "./MovieCard";

// next/image renders a plain <img> in tests; strip the next-only props so they
// don't leak onto the DOM element.
vi.mock("next/image", () => ({
  default: ({ fill, priority, placeholder, blurDataURL, ...imgProps }) => (
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    <img {...imgProps} />
  ),
}));

const movie = {
  id: "tt0848228",
  title: "The Avengers",
  year: "2012",
  poster: "https://m.media-amazon.com/x._V1_SX300.jpg",
};

afterEach(cleanup);

describe("MovieCard", () => {
  it("renders the poster (downscaled to 400px), title and year", () => {
    render(<MovieCard movie={movie} />);

    const img = screen.getByRole("img", { name: movie.title });
    expect(img.getAttribute("src")).toBe(
      "https://m.media-amazon.com/x._V1_SX400.jpg",
    );
    expect(screen.getByText(movie.title)).toBeTruthy();
    expect(screen.getByText("2012")).toBeTruthy();
    // Not a favourite by default.
    expect(
      screen.getByRole("button", { name: "Add to favourites" }),
    ).toBeTruthy();
  });

  it("accepts the priority flag (first-row eager loading)", () => {
    render(<MovieCard movie={movie} priority />);
    expect(screen.getByRole("img", { name: movie.title })).toBeTruthy();
  });

  it("shows the fallback when the movie has no poster", () => {
    render(<MovieCard movie={{ ...movie, poster: null }} />);

    expect(screen.getByText("No poster")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("swaps to the fallback on poster error and reports it", () => {
    const onPosterError = vi.fn();
    render(<MovieCard movie={movie} onPosterError={onPosterError} />);

    fireEvent.error(screen.getByRole("img", { name: movie.title }));

    expect(onPosterError).toHaveBeenCalledWith(movie.id);
    expect(screen.getByText("No poster")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("swaps to the fallback on poster error even without a callback", () => {
    render(<MovieCard movie={movie} />);

    fireEvent.error(screen.getByRole("img", { name: movie.title }));

    expect(screen.getByText("No poster")).toBeTruthy();
  });

  it("calls onSelect with the movie when the card is clicked", () => {
    const onSelect = vi.fn();
    render(<MovieCard movie={movie} onSelect={onSelect} />);

    fireEvent.click(screen.getByRole("button", { name: /the avengers/i }));

    expect(onSelect).toHaveBeenCalledWith(movie);
  });

  it("does not throw when clicked without onSelect", () => {
    render(<MovieCard movie={movie} />);

    fireEvent.click(screen.getByRole("button", { name: /the avengers/i }));
  });

  it("prefetches on hover and on focus", () => {
    const onPrefetch = vi.fn();
    render(<MovieCard movie={movie} onPrefetch={onPrefetch} />);

    const card = screen.getByRole("button", { name: /the avengers/i });
    fireEvent.mouseEnter(card);
    fireEvent.focus(card);

    expect(onPrefetch).toHaveBeenCalledTimes(2);
    expect(onPrefetch).toHaveBeenCalledWith(movie.id);
  });

  it("does not throw on hover/focus without onPrefetch", () => {
    render(<MovieCard movie={movie} />);

    const card = screen.getByRole("button", { name: /the avengers/i });
    fireEvent.mouseEnter(card);
    fireEvent.focus(card);
  });

  it("calls onFavoriteToggle with the movie from the favourite button", () => {
    const onFavoriteToggle = vi.fn();
    render(
      <MovieCard movie={movie} onFavoriteToggle={onFavoriteToggle} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Add to favourites" }));

    expect(onFavoriteToggle).toHaveBeenCalledWith(movie);
  });

  it("does not throw when the favourite button has no callback", () => {
    render(<MovieCard movie={movie} />);

    fireEvent.click(screen.getByRole("button", { name: "Add to favourites" }));
  });

  it("reflects the favourite state in the toggle's label", () => {
    render(<MovieCard movie={movie} isFavorite />);

    expect(
      screen.getByRole("button", { name: "Remove from favourites" }),
    ).toBeTruthy();
  });
});
