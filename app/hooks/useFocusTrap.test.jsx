import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  renderHook,
  screen,
  fireEvent,
  cleanup,
} from "@testing-library/react";
import { useFocusTrap } from "./useFocusTrap";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function Dialog({ active, withFocusables = true }) {
  const ref = useFocusTrap(active);
  return (
    <div>
      <button type="button" data-testid="outside">
        outside
      </button>
      <div ref={ref} data-testid="trap">
        {withFocusables ? (
          <>
            <button type="button" data-testid="first">
              first
            </button>
            <a href="#somewhere" data-testid="middle">
              middle
            </a>
            <input data-testid="input" aria-label="input" />
            <button type="button" data-testid="last">
              last
            </button>
            <button type="button" hidden data-testid="hidden">
              hidden
            </button>
            <button type="button" disabled data-testid="disabled">
              disabled
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}

let originalOffsetParent;

beforeEach(() => {
  // jsdom has no layout engine (offsetParent is always null), so fake the
  // visibility signal the hook relies on: everything is "visible" except
  // elements inside a [hidden] subtree.
  originalOffsetParent = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "offsetParent",
  );
  Object.defineProperty(HTMLElement.prototype, "offsetParent", {
    configurable: true,
    get() {
      return this.closest("[hidden]") ? null : this.ownerDocument.body;
    },
  });
});

afterEach(() => {
  cleanup();
  if (originalOffsetParent) {
    Object.defineProperty(
      HTMLElement.prototype,
      "offsetParent",
      originalOffsetParent,
    );
  }
  vi.unstubAllGlobals();
});

describe("useFocusTrap", () => {
  it("does nothing while inactive", () => {
    render(<Dialog active={false} />);
    expect(document.activeElement).toBe(document.body);

    // No keydown listener is attached: Tab is not intercepted.
    expect(
      fireEvent.keyDown(screen.getByTestId("trap"), { key: "Tab" }),
    ).toBe(true);
  });

  it("focuses the first visible focusable element on activate", () => {
    render(<Dialog active />);
    expect(document.activeElement).toBe(screen.getByTestId("first"));
  });

  it("restores focus to the previously focused element on deactivate", () => {
    const { rerender } = render(<Dialog active={false} />);
    const outside = screen.getByTestId("outside");
    outside.focus();
    expect(document.activeElement).toBe(outside);

    rerender(<Dialog active />);
    expect(document.activeElement).toBe(screen.getByTestId("first"));

    rerender(<Dialog active={false} />);
    expect(document.activeElement).toBe(outside);
  });

  it("restores focus on unmount", () => {
    // The previously-focused element must outlive the dialog (like a real
    // modal trigger), so it lives outside the rendered tree.
    const trigger = document.createElement("button");
    document.body.appendChild(trigger);
    trigger.focus();

    const { unmount } = render(<Dialog active />);
    expect(document.activeElement).toBe(screen.getByTestId("first"));

    unmount();
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it("focuses the container itself when there are no focusable children", () => {
    const { rerender } = render(<Dialog active={false} withFocusables={false} />);
    const trap = screen.getByTestId("trap");
    const focusSpy = vi.spyOn(trap, "focus");

    rerender(<Dialog active withFocusables={false} />);
    expect(focusSpy).toHaveBeenCalledTimes(1);
  });

  it("swallows Tab when nothing inside is focusable", () => {
    render(<Dialog active withFocusables={false} />);
    expect(
      fireEvent.keyDown(screen.getByTestId("trap"), { key: "Tab" }),
    ).toBe(false);
  });

  it("wraps Tab from the last focusable back to the first", () => {
    render(<Dialog active />);
    const first = screen.getByTestId("first");
    const last = screen.getByTestId("last");

    last.focus();
    expect(fireEvent.keyDown(last, { key: "Tab" })).toBe(false);
    expect(document.activeElement).toBe(first);
  });

  it("wraps Shift+Tab from the first focusable back to the last", () => {
    render(<Dialog active />);
    const first = screen.getByTestId("first");
    const last = screen.getByTestId("last");

    first.focus();
    expect(fireEvent.keyDown(first, { key: "Tab", shiftKey: true })).toBe(
      false,
    );
    expect(document.activeElement).toBe(last);
  });

  it("leaves middle elements alone on Tab and Shift+Tab", () => {
    render(<Dialog active />);
    const middle = screen.getByTestId("middle");

    middle.focus();
    expect(fireEvent.keyDown(middle, { key: "Tab" })).toBe(true);
    expect(document.activeElement).toBe(middle);

    expect(fireEvent.keyDown(middle, { key: "Tab", shiftKey: true })).toBe(
      true,
    );
    expect(document.activeElement).toBe(middle);
  });

  it("ignores keys other than Tab", () => {
    render(<Dialog active />);
    const first = screen.getByTestId("first");
    expect(fireEvent.keyDown(first, { key: "Enter" })).toBe(true);
    expect(document.activeElement).toBe(first);
  });

  it("does nothing when activated without an attached node", () => {
    const { result } = renderHook(() => useFocusTrap(true));
    expect(result.current.current).toBeNull();
  });

  it("tolerates a missing document (SSR guard) and has nothing to restore", () => {
    const { rerender, unmount } = render(<Dialog active={false} />);
    vi.stubGlobal("document", undefined);
    rerender(<Dialog active />);
    vi.unstubAllGlobals();

    // The trap still activated; there was no previously-focused element.
    expect(document.activeElement).toBe(screen.getByTestId("first"));
    unmount();
  });
});
