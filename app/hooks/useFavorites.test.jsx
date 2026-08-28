import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";
import { useFavorites } from "./useFavorites";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const STORAGE_KEY = "movies-search:favorites";

const avengers = {
  id: "tt0848228",
  title: "The Avengers",
  year: "2012",
  poster: "https://img/avengers.jpg",
  type: "movie", // not persisted — only id/title/year/poster are stored
};
const batman = {
  id: "tt0468569",
  title: "The Dark Knight",
  year: "2008",
  poster: "https://img/batman.jpg",
};

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("useFavorites", () => {
  it("starts empty when storage is empty", () => {
    const { result } = renderHook(() => useFavorites());
    expect(result.current.favorites).toEqual({});
    expect(result.current.count).toBe(0);
    expect(result.current.has(avengers.id)).toBe(false);
  });

  it("hydrates from localStorage on mount", () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        [avengers.id]: {
          id: avengers.id,
          title: avengers.title,
          year: avengers.year,
          poster: avengers.poster,
        },
      }),
    );
    const { result } = renderHook(() => useFavorites());
    expect(result.current.count).toBe(1);
    expect(result.current.has(avengers.id)).toBe(true);
    expect(result.current.favorites[avengers.id].title).toBe("The Avengers");
  });

  it("toggle adds a movie, keeping only id/title/year/poster, and persists it", () => {
    const { result } = renderHook(() => useFavorites());
    act(() => result.current.toggle(avengers));

    expect(result.current.has(avengers.id)).toBe(true);
    expect(result.current.count).toBe(1);
    expect(result.current.favorites[avengers.id]).toEqual({
      id: avengers.id,
      title: avengers.title,
      year: avengers.year,
      poster: avengers.poster,
    });

    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
    expect(stored[avengers.id]).toEqual({
      id: avengers.id,
      title: avengers.title,
      year: avengers.year,
      poster: avengers.poster,
    });
  });

  it("toggle a second time removes the movie", () => {
    const { result } = renderHook(() => useFavorites());
    act(() => result.current.toggle(avengers));
    act(() => result.current.toggle(batman));
    expect(result.current.count).toBe(2);

    act(() => result.current.toggle(avengers));
    expect(result.current.has(avengers.id)).toBe(false);
    expect(result.current.has(batman.id)).toBe(true);
    expect(result.current.count).toBe(1);
  });
});
