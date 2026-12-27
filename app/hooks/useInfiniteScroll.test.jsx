import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, renderHook, act, cleanup, screen } from "@testing-library/react";
import { useInfiniteScroll } from "./useInfiniteScroll";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Controllable IntersectionObserver stub: records every instance so tests can
// fire intersection entries by hand and inspect observe/disconnect calls.
class IO {
  static instances = [];
  constructor(callback, options) {
    this.callback = callback;
    this.options = options;
    this.observed = [];
    this.disconnected = false;
    IO.instances.push(this);
  }
  observe(node) {
    this.observed.push(node);
  }
  unobserve(node) {
    this.observed = this.observed.filter((n) => n !== node);
    this.unobserved = (this.unobserved ?? 0) + 1;
  }
  disconnect() {
    this.disconnected = true;
  }
  emit(entries) {
    this.callback(entries);
  }
}

function Sentinel({ onLoadMore, enabled, rootMargin }) {
  const attach = useInfiniteScroll({ onLoadMore, enabled, rootMargin });
  return <div ref={attach} data-testid="sentinel" />;
}

beforeEach(() => {
  IO.instances = [];
  vi.stubGlobal("IntersectionObserver", IO);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("useInfiniteScroll", () => {
  it("observes the attached node with the default rootMargin", () => {
    render(<Sentinel onLoadMore={() => {}} />);
    expect(IO.instances).toHaveLength(1);
    const io = IO.instances[0];
    expect(io.options).toEqual({ rootMargin: "400px" });
    expect(io.observed).toEqual([screen.getByTestId("sentinel")]);
  });

  it("calls onLoadMore when the sentinel intersects, and not otherwise", () => {
    const onLoadMore = vi.fn();
    render(<Sentinel onLoadMore={onLoadMore} />);
    const io = IO.instances[0];

    act(() => io.emit([{ isIntersecting: true }]));
    expect(onLoadMore).toHaveBeenCalledTimes(1);

    act(() => io.emit([{ isIntersecting: false }]));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it("re-observes once a load settles, so a sentinel still in range fires again", async () => {
    let finishLoad;
    const onLoadMore = vi.fn(() => new Promise((r) => (finishLoad = r)));
    render(<Sentinel onLoadMore={onLoadMore} />);
    const io = IO.instances[0];

    act(() => io.emit([{ isIntersecting: true }]));
    expect(io.unobserved).toBeUndefined(); // still loading

    await act(async () => finishLoad());
    expect(io.unobserved).toBe(1);
    expect(io.observed).toEqual([screen.getByTestId("sentinel")]);
  });

  it("does not re-observe when it was disabled during the load", async () => {
    let finishLoad;
    const onLoadMore = vi.fn(() => new Promise((r) => (finishLoad = r)));
    const { rerender } = render(<Sentinel onLoadMore={onLoadMore} enabled />);
    const io = IO.instances[0];

    act(() => io.emit([{ isIntersecting: true }]));
    rerender(<Sentinel onLoadMore={onLoadMore} enabled={false} />);
    await act(async () => finishLoad());

    expect(io.disconnected).toBe(true);
    expect(io.unobserved).toBeUndefined();
  });

  it("ignores an empty entries batch", () => {
    const onLoadMore = vi.fn();
    render(<Sentinel onLoadMore={onLoadMore} />);
    act(() => IO.instances[0].emit([]));
    expect(onLoadMore).not.toHaveBeenCalled();
  });

  it("tolerates a missing onLoadMore callback when intersecting", () => {
    render(<Sentinel />);
    const io = IO.instances[0];
    expect(() => act(() => io.emit([{ isIntersecting: true }]))).not.toThrow();
  });

  it("creates no observer while disabled, and attaches once enabled", () => {
    const onLoadMore = vi.fn();
    const { rerender } = render(
      <Sentinel onLoadMore={onLoadMore} enabled={false} />,
    );
    expect(IO.instances).toHaveLength(0);

    rerender(<Sentinel onLoadMore={onLoadMore} enabled rootMargin="100px" />);
    expect(IO.instances).toHaveLength(1);
    expect(IO.instances[0].options).toEqual({ rootMargin: "100px" });
    expect(IO.instances[0].observed).toEqual([screen.getByTestId("sentinel")]);
  });

  it("disconnects the previous observer when the callback re-attaches", () => {
    const onLoadMore = vi.fn();
    const { rerender } = render(
      <Sentinel onLoadMore={onLoadMore} enabled rootMargin="100px" />,
    );
    const first = IO.instances[0];

    // Changing rootMargin changes the ref callback identity: React detaches the
    // old ref and attaches the new one.
    rerender(<Sentinel onLoadMore={onLoadMore} enabled rootMargin="200px" />);
    expect(IO.instances).toHaveLength(2);
    expect(first.disconnected).toBe(true);
    expect(IO.instances[1].disconnected).toBe(false);
  });

  it("disconnects when the node detaches and again on unmount cleanup", () => {
    const onLoadMore = vi.fn();
    const { unmount } = render(<Sentinel onLoadMore={onLoadMore} />);
    const io = IO.instances[0];
    unmount();
    // React calls the ref with null (attach(null) disconnects); the unmount
    // effect cleanup then finds no observer left.
    expect(io.disconnected).toBe(true);
  });

  it("disconnects on unmount when the ref was never detached", () => {
    const onLoadMore = vi.fn();
    const { result, unmount } = renderHook(() =>
      useInfiniteScroll({ onLoadMore }),
    );
    const node = document.createElement("div");
    act(() => result.current(node));
    expect(IO.instances).toHaveLength(1);

    unmount();
    expect(IO.instances[0].disconnected).toBe(true);
  });

  it("attach(null) before any node is a no-op", () => {
    const onLoadMore = vi.fn();
    const { result } = renderHook(() => useInfiniteScroll({ onLoadMore }));
    act(() => result.current(null));
    expect(IO.instances).toHaveLength(0);
  });
});
