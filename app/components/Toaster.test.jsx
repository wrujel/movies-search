import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

const { hotToasterSpy } = vi.hoisted(() => ({ hotToasterSpy: vi.fn() }));

vi.mock("react-hot-toast", () => ({
  Toaster: function MockToaster(props) {
    hotToasterSpy(props);
    return null;
  },
}));

import Toaster from "./Toaster";

afterEach(cleanup);

describe("Toaster", () => {
  it("renders the react-hot-toast Toaster with the app defaults", () => {
    render(<Toaster />);
    expect(hotToasterSpy).toHaveBeenCalledTimes(1);
    const props = hotToasterSpy.mock.calls[0][0];
    expect(props.position).toBe("top-right");
    expect(props.reverseOrder).toBe(false);
    expect(props.toastOptions).toMatchObject({
      duration: 3500,
      style: {
        background: "rgb(22 27 48 / 0.92)",
        color: "rgb(235 238 248)",
        border: "1px solid rgb(38 44 72 / 0.8)",
        borderRadius: "12px",
        padding: "12px 14px",
        fontSize: "14px",
      },
      success: { iconTheme: { primary: "rgb(34 211 238)", secondary: "rgb(8 11 22)" } },
      error: { iconTheme: { primary: "rgb(248 113 113)", secondary: "rgb(8 11 22)" } },
    });
  });
});
