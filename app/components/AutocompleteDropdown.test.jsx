import { afterEach, beforeAll, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { Combobox } from "@headlessui/react";
import AutocompleteDropdown from "./AutocompleteDropdown";

afterEach(cleanup);

beforeAll(() => {
  // jsdom does not implement scrollIntoView; headlessui calls it during
  // keyboard navigation of the options list.
  Element.prototype.scrollIntoView = vi.fn();
  // headlessui tracks element movement with a ResizeObserver when the
  // combobox closes; jsdom does not provide one.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

// AutocompleteDropdown renders Combobox.Options/Option, so it must live
// inside a headlessui <Combobox>, exactly like SearchBar uses it.
function renderDropdown(props, { onChange = vi.fn() } = {}) {
  const utils = render(
    <Combobox value={null} onChange={onChange} nullable>
      <Combobox.Input aria-label="Search" />
      <AutocompleteDropdown {...props} />
    </Combobox>,
  );
  return { ...utils, onChange, input: screen.getByRole("combobox") };
}

describe("AutocompleteDropdown", () => {
  it("renders skeleton rows while loading with no items", () => {
    const { container } = renderDropdown({ items: [], loading: true });
    expect(container.querySelectorAll(".skeleton")).toHaveLength(6);
    expect(screen.queryByText("No suggestions")).toBeNull();
  });

  it("shows a no-suggestions message when not loading and empty", () => {
    renderDropdown({ items: [], loading: false });
    expect(screen.getByText("No suggestions")).toBeTruthy();
  });

  it("keeps showing the current items while loading", () => {
    renderDropdown({
      items: [{ kind: "suggestion", value: "Dune" }],
      loading: true,
      query: "Dune",
    });
    expect(screen.getAllByRole("option")).toHaveLength(1);
  });

  it("renders recent and suggestion items and highlights the query match", () => {
    const { container } = renderDropdown({
      items: [
        { kind: "recent", value: "Dune" },
        { kind: "suggestion", value: "Dune: Part Two" },
      ],
      loading: false,
      query: "Dune",
    });
    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(2);
    // each row shows exactly one leading icon (clock for recent, search otherwise)
    expect(options[0].querySelectorAll("svg")).toHaveLength(1);
    expect(options[1].querySelectorAll("svg")).toHaveLength(1);
    const marks = container.querySelectorAll("span.font-semibold");
    expect(marks).toHaveLength(2);
    expect(marks[0].textContent).toBe("Dune");
    expect(marks[1].textContent).toBe("Dune");
  });

  it("renders plain text when the query does not match the item", () => {
    const { container } = renderDropdown({
      items: [{ kind: "suggestion", value: "Dune" }],
      query: "zzz",
    });
    expect(container.querySelector("span.font-semibold")).toBeNull();
    expect(screen.getByRole("option").textContent).toBe("Dune");
  });

  it("treats a null query as no highlight", () => {
    const { container } = renderDropdown({
      items: [{ kind: "suggestion", value: "Dune" }],
      query: null,
    });
    expect(container.querySelector("span.font-semibold")).toBeNull();
  });

  it("supports keyboard navigation and selects the active option with Enter", () => {
    const onChange = vi.fn();
    const { container, input } = renderDropdown(
      {
        items: [
          { kind: "suggestion", value: "Dune" },
          { kind: "suggestion", value: "Dunkirk" },
        ],
        query: "du",
      },
      { onChange },
    );
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: "ArrowDown" });

    const activeOption = container.querySelector(
      '[data-headlessui-state~="active"]',
    );
    expect(activeOption).not.toBeNull();
    // active styling + indicator bar only on the active option
    expect(activeOption.firstElementChild.className).toContain("bg-accent/10");
    expect(activeOption.querySelector(".bg-accent")).not.toBeNull();
    const inactive = screen
      .getAllByRole("option")
      .find((option) => option !== activeOption);
    expect(inactive.firstElementChild.className).toContain("hover:bg-surface-2");
    expect(inactive.querySelector(".bg-accent")).toBeNull();

    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("Dune");
  });

  it("selects an option on mouse click", () => {
    const onChange = vi.fn();
    const { input } = renderDropdown(
      {
        items: [
          { kind: "suggestion", value: "Dune" },
          { kind: "suggestion", value: "Dunkirk" },
        ],
        query: "du",
      },
      { onChange },
    );
    fireEvent.focus(input);
    // headlessui selects the option on mousedown (left button), not on click
    fireEvent.mouseDown(screen.getByRole("option", { name: "Dunkirk" }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("Dunkirk");
  });

  it("shows the remove button only on recent items and removes without selecting", () => {
    const onRemoveRecent = vi.fn();
    const onChange = vi.fn();
    renderDropdown(
      {
        items: [
          { kind: "recent", value: "Dune" },
          { kind: "suggestion", value: "Dunkirk" },
        ],
        onRemoveRecent,
      },
      { onChange },
    );
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(1);
    const removeBtn = screen.getByRole("button", {
      name: "Remove Dune from recent searches",
    });
    fireEvent.mouseDown(removeBtn);
    fireEvent.click(removeBtn);
    expect(onRemoveRecent).toHaveBeenCalledTimes(1);
    expect(onRemoveRecent).toHaveBeenCalledWith("Dune");
    // stopPropagation must keep the click from selecting the option
    expect(onChange).not.toHaveBeenCalled();
  });

  it("hides the remove button on recents when no handler is provided", () => {
    renderDropdown({ items: [{ kind: "recent", value: "Dune" }] });
    expect(
      screen.queryByRole("button", { name: /Remove Dune/ }),
    ).toBeNull();
  });
});
