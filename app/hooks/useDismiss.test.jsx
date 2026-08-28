import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, renderHook } from "@testing-library/react";
import { useDismiss } from "./useDismiss";

afterEach(cleanup);

// Attach a real element to the hook's ref so "outside" events have something
// to be outside of.
function attachEl(ref) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  ref.current = el;
  return el;
}

describe("useDismiss", () => {
  it("does not bind listeners while inactive", () => {
    const onDismiss = vi.fn();
    renderHook(() => useDismiss(false, onDismiss));
    fireEvent.mouseDown(document.body);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("dismisses on an outside mousedown but not on an inside one", () => {
    const onDismiss = vi.fn();
    const { result } = renderHook(() => useDismiss(true, onDismiss));
    const el = attachEl(result.current);

    fireEvent.mouseDown(el);
    expect(onDismiss).not.toHaveBeenCalled();

    fireEvent.mouseDown(document.body);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    el.remove();
  });

  it("ignores pointer events while nothing is attached to the ref", () => {
    const onDismiss = vi.fn();
    renderHook(() => useDismiss(true, onDismiss));
    fireEvent.mouseDown(document.body);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("dismisses on Escape by default (options omitted)", () => {
    const onDismiss = vi.fn();
    renderHook(() => useDismiss(true, onDismiss));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDismiss).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document, { key: "Enter" });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("ignores Escape with { escape: false } but still dismisses on outside clicks", () => {
    const onDismiss = vi.fn();
    const { result } = renderHook(() =>
      useDismiss(true, onDismiss, { escape: false }),
    );
    const el = attachEl(result.current);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDismiss).not.toHaveBeenCalled();

    fireEvent.mouseDown(document.body);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    el.remove();
  });

  it("invokes the latest handler without rebinding listeners", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { result, rerender } = renderHook(({ cb }) => useDismiss(true, cb), {
      initialProps: { cb: first },
    });
    const el = attachEl(result.current);

    rerender({ cb: second });
    fireEvent.mouseDown(document.body);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    el.remove();
  });

  it("binds and unbinds listeners as active toggles", () => {
    const onDismiss = vi.fn();
    const { result, rerender } = renderHook(
      ({ active }) => useDismiss(active, onDismiss),
      { initialProps: { active: false } },
    );
    const el = attachEl(result.current);

    fireEvent.mouseDown(document.body);
    expect(onDismiss).not.toHaveBeenCalled();

    rerender({ active: true });
    fireEvent.mouseDown(document.body);
    expect(onDismiss).toHaveBeenCalledTimes(1);

    rerender({ active: false });
    fireEvent.mouseDown(document.body);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    el.remove();
  });

  it("unbinds listeners on unmount", () => {
    const onDismiss = vi.fn();
    const { unmount } = renderHook(() => useDismiss(true, onDismiss));
    unmount();
    fireEvent.mouseDown(document.body);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("tolerates a missing handler", () => {
    renderHook(() => useDismiss(true, undefined));
    expect(() => fireEvent.mouseDown(document.body)).not.toThrow();
    expect(() => fireEvent.keyDown(document, { key: "Escape" })).not.toThrow();
  });
});
