import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import MovieModal from "./MovieModal";
import { getMovieDetail } from "../services/searchMovies";

vi.mock("../services/searchMovies", () => ({
  getMovieDetail: vi.fn(),
}));

// next/image renders a plain <img> in tests; strip the next-only props.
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

const fullDetail = {
  title: "The Avengers",
  type: "movie",
  year: "2012",
  runtime: "143 min",
  rating: "8.0",
  rated: "PG-13",
  genre: "Action, Adventure, Sci-Fi",
  plot: "Earth's mightiest heroes band together.",
  director: "Joss Whedon",
  actors: "Robert Downey Jr., Chris Evans",
  poster: "https://m.media-amazon.com/x._V1_SX300.jpg",
};

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  getMovieDetail.mockReset();
});

afterEach(() => {
  cleanup();
  document.body.style.overflow = "";
});

describe("MovieModal", () => {
  it("renders nothing and fetches nothing when movie is null", () => {
    const { container } = render(<MovieModal movie={null} onClose={vi.fn()} />);

    expect(container.firstChild).toBeNull();
    expect(getMovieDetail).not.toHaveBeenCalled();
  });

  it("shows a spinner while the detail request is pending", () => {
    const d = deferred();
    getMovieDetail.mockReturnValue(d.promise);

    render(<MovieModal movie={movie} onClose={vi.fn()} />);

    expect(screen.getByRole("dialog", { name: movie.title })).toBeTruthy();
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.getByText("Loading details…")).toBeTruthy();
    expect(getMovieDetail).toHaveBeenCalledWith({
      id: movie.id,
      signal: expect.any(AbortSignal),
    });
  });

  it("renders the full detail once the request resolves", async () => {
    const d = deferred();
    getMovieDetail.mockReturnValue(d.promise);
    const onFavoriteToggle = vi.fn();

    render(
      <MovieModal
        movie={movie}
        onClose={vi.fn()}
        isFavorite={false}
        onFavoriteToggle={onFavoriteToggle}
      />,
    );
    await act(async () => d.resolve(fullDetail));

    // Spinner is gone, detail grid is shown.
    expect(screen.queryByRole("status")).toBeNull();
    expect(
      screen.getByRole("heading", { name: "The Avengers" }),
    ).toBeTruthy();
    expect(screen.getByText("movie")).toBeTruthy();

    // Poster image.
    const img = screen.getByRole("img", { name: "The Avengers" });
    expect(img.getAttribute("src")).toBe(fullDetail.poster);

    // Pills (year / runtime / rating / rated).
    expect(screen.getByText("2012")).toBeTruthy();
    expect(screen.getByText("143 min")).toBeTruthy();
    expect(screen.getByText("8.0")).toBeTruthy();
    expect(screen.getByText("PG-13")).toBeTruthy();

    // Genre chips are split on commas and trimmed.
    expect(screen.getByText("Action")).toBeTruthy();
    expect(screen.getByText("Adventure")).toBeTruthy();
    expect(screen.getByText("Sci-Fi")).toBeTruthy();

    // Plot, director and cast.
    expect(
      screen.getByText("Earth's mightiest heroes band together."),
    ).toBeTruthy();
    expect(screen.getByText("Joss Whedon")).toBeTruthy();
    expect(screen.getByText("Robert Downey Jr., Chris Evans")).toBeTruthy();

    // Favourite toggle (inactive state).
    fireEvent.click(
      screen.getByRole("button", { name: /save to favourites/i }),
    );
    expect(onFavoriteToggle).toHaveBeenCalledWith(movie);
  });

  it("shows the saved state and tolerates a missing favourite callback", async () => {
    const d = deferred();
    getMovieDetail.mockReturnValue(d.promise);

    render(<MovieModal movie={movie} onClose={vi.fn()} isFavorite />);
    await act(async () => d.resolve(fullDetail));

    const button = screen.getByRole("button", { name: /saved/i });
    expect(button).toBeTruthy();
    fireEvent.click(button); // no onFavoriteToggle prop — must not throw
  });

  it("renders fallbacks for a sparse detail (no poster, type, pills or credits)", async () => {
    const d = deferred();
    getMovieDetail.mockReturnValue(d.promise);

    render(<MovieModal movie={movie} onClose={vi.fn()} />);
    await act(async () => d.resolve({ title: "Obscure Film" }));

    expect(screen.getByRole("heading", { name: "Obscure Film" })).toBeTruthy();
    // Default type label, poster placeholder icon, no <img>.
    expect(screen.getByText("Movie")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText("Loading details…")).toBeNull();
  });

  it("shows the error message when the request fails", async () => {
    getMovieDetail.mockRejectedValue(new Error("Boom from OMDB"));

    render(<MovieModal movie={movie} onClose={vi.fn()} />);

    expect(await screen.findByText("Boom from OMDB")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("ignores AbortError rejections (no error message)", async () => {
    const err = new Error("Aborted");
    err.name = "AbortError";
    getMovieDetail.mockRejectedValue(err);

    render(<MovieModal movie={movie} onClose={vi.fn()} />);

    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    expect(screen.queryByText("Aborted")).toBeNull();
  });

  it("closes on Escape but ignores other keys", () => {
    getMovieDetail.mockReturnValue(deferred().promise);
    const onClose = vi.fn();

    render(<MovieModal movie={movie} onClose={onClose} />);

    fireEvent.keyDown(document, { key: "Enter" });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("tolerates Escape without an onClose handler", () => {
    getMovieDetail.mockReturnValue(deferred().promise);

    render(<MovieModal movie={movie} />);

    fireEvent.keyDown(document, { key: "Escape" });
  });

  it("closes on backdrop click but not on panel click", () => {
    getMovieDetail.mockReturnValue(deferred().promise);
    const onClose = vi.fn();

    render(<MovieModal movie={movie} onClose={onClose} />);

    const dialog = screen.getByRole("dialog");
    fireEvent.click(dialog.firstChild); // inner panel — stopPropagation
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(dialog); // backdrop
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes via the close button", () => {
    getMovieDetail.mockReturnValue(deferred().promise);
    const onClose = vi.fn();

    render(<MovieModal movie={movie} onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("locks body scroll while open and restores it after exit", async () => {
    getMovieDetail.mockReturnValue(deferred().promise);
    const onClose = vi.fn();

    const { rerender } = render(
      <MovieModal movie={movie} onClose={onClose} />,
    );
    expect(document.body.style.overflow).toBe("hidden");

    rerender(<MovieModal movie={null} onClose={onClose} />);

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), {
      timeout: 3000,
    });
    expect(document.body.style.overflow).toBe("");
  });

  it("aborts the in-flight request when the movie changes", async () => {
    const first = deferred();
    const second = deferred();
    getMovieDetail
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const other = { ...movie, id: "tt4154796", title: "Avengers: Endgame" };
    const { rerender } = render(
      <MovieModal movie={movie} onClose={vi.fn()} />,
    );
    rerender(<MovieModal movie={other} onClose={vi.fn()} />);

    expect(getMovieDetail).toHaveBeenLastCalledWith({
      id: other.id,
      signal: expect.any(AbortSignal),
    });

    await act(async () => second.resolve(fullDetail));
    expect(
      screen.getByRole("heading", { name: "The Avengers" }),
    ).toBeTruthy();
  });
});
