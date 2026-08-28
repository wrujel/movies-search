import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  afterAll,
  afterEach,
} from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import { useState } from "react";

import SearchBar from "./SearchBar";

beforeAll(() => {
  // @headlessui/react tracks element movement with ResizeObserver on close;
  // jsdom does not implement it.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterAll(() => vi.unstubAllGlobals());
afterEach(cleanup);

function Harness({
  initialValue = "",
  error,
  suggestions,
  recents,
  loadingSuggestions,
  autoFocus = false,
  onSelect,
  onRemoveRecent,
  onChange,
  onClear,
}) {
  const [value, setValue] = useState(initialValue);
  return (
    <SearchBar
      value={value}
      onChange={(e) => {
        setValue(e.target.value);
        onChange?.(e);
      }}
      onClear={() => {
        setValue("");
        onClear?.();
      }}
      error={error}
      autoFocus={autoFocus}
      suggestions={suggestions}
      recents={recents}
      loadingSuggestions={loadingSuggestions}
      onSelect={onSelect}
      onRemoveRecent={onRemoveRecent}
    />
  );
}

const input = () => screen.getByRole("combobox", { name: "Search for movies" });
const options = () => screen.queryAllByRole("option");

describe("SearchBar rendering", () => {
  it("renders with defaults, autofocuses and stays closed without items", () => {
    render(<SearchBar value="" onChange={() => {}} />);
    expect(document.activeElement).toBe(input());
    expect(input().placeholder).toBe("Search films, shows, or names…");
    expect(screen.queryByLabelText("Clear search")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(options()).toHaveLength(0);
  });

  it("shows the clear button only when there is a value", () => {
    const onClear = vi.fn();
    render(<Harness initialValue="matrix" onClear={onClear} />);
    fireEvent.click(screen.getByLabelText("Clear search"));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(input().value).toBe("");
    expect(screen.queryByLabelText("Clear search")).toBeNull();
  });

  it("forwards typing through onChange", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.change(input(), { target: { value: "matrix" } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(input().value).toBe("matrix");
  });

  it("shows the error message and suppresses the dropdown", () => {
    render(
      <Harness initialValue="mat" error="Keep typing" recents={["matrix"]} autoFocus />,
    );
    expect(screen.getByRole("alert").textContent).toBe("Keep typing");
    expect(options()).toHaveLength(0);
  });
});

describe("SearchBar dropdown items", () => {
  it("stays hidden until the input is focused", () => {
    render(<Harness recents={["matrix", "alien"]} />);
    expect(options()).toHaveLength(0);
    fireEvent.focus(input());
    expect(options()).toHaveLength(2);
  });

  it("merges recents and suggestions with filtering and dedup", () => {
    render(
      <Harness
        initialValue="mat"
        recents={["matrix", "mat", "alien"]}
        suggestions={["Matrix Reloaded", "matrix", "mat"]}
        autoFocus
      />,
    );
    // "mat" recent dropped (equals query), "alien" filtered out by query,
    // "matrix" suggestion dropped (dupes a recent), "mat" suggestion dropped (equals query)
    const names = options().map((o) => o.textContent);
    expect(names).toEqual(["matrix", "Matrix Reloaded"]);
  });

  it("caps the dropdown at 8 items", () => {
    render(
      <Harness
        suggestions={["s0", "s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9"]}
        autoFocus
      />,
    );
    expect(options()).toHaveLength(8);
    expect(screen.queryByRole("option", { name: "s8" })).toBeNull();
  });

  it("shows the loading skeleton when loading with no items", () => {
    render(<Harness initialValue="mat" loadingSuggestions autoFocus />);
    expect(options()).toHaveLength(0);
    expect(document.querySelectorAll(".skeleton").length).toBeGreaterThan(0);
  });
});

describe("SearchBar selection", () => {
  it("selects a suggestion via pointer and closes the dropdown", async () => {
    const onSelect = vi.fn();
    render(
      <Harness
        initialValue="mat"
        recents={["matrix"]}
        suggestions={["Matrix Reloaded"]}
        onSelect={onSelect}
        autoFocus
      />,
    );
    fireEvent.mouseDown(screen.getByRole("option", { name: "Matrix Reloaded" }));
    expect(onSelect).toHaveBeenCalledWith("Matrix Reloaded");
    await waitFor(() => expect(options()).toHaveLength(0));
  });

  it("selects the first item via keyboard ArrowDown + Enter", () => {
    const onSelect = vi.fn();
    render(
      <Harness
        initialValue="mat"
        recents={["matrix"]}
        suggestions={["Matrix Reloaded"]}
        onSelect={onSelect}
        autoFocus
      />,
    );
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith("matrix");
  });

  it("clears the internal selection on Escape without calling onSelect", async () => {
    const onSelect = vi.fn();
    render(
      <Harness initialValue="mat" recents={["matrix"]} onSelect={onSelect} autoFocus />,
    );
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    fireEvent.keyDown(input(), { key: "Escape" });
    expect(onSelect).not.toHaveBeenCalled();
    await waitFor(() => expect(options()).toHaveLength(0));
  });

  it("closes the dropdown after a selection even without onSelect", async () => {
    render(<Harness initialValue="mat" recents={["matrix"]} autoFocus />);
    expect(options()).toHaveLength(1);
    fireEvent.mouseDown(screen.getByRole("option", { name: "matrix" }));
    await waitFor(() => expect(options()).toHaveLength(0));
  });

  it("removes a recent without selecting it", () => {
    const onSelect = vi.fn();
    const onRemoveRecent = vi.fn();
    render(
      <Harness
        initialValue="mat"
        recents={["matrix"]}
        onSelect={onSelect}
        onRemoveRecent={onRemoveRecent}
        autoFocus
      />,
    );
    const remove = screen.getByLabelText("Remove matrix from recent searches");
    fireEvent.mouseDown(remove);
    fireEvent.click(remove);
    expect(onRemoveRecent).toHaveBeenCalledWith("matrix");
    expect(onSelect).not.toHaveBeenCalled();
    expect(options()).toHaveLength(1);
  });
});

describe("SearchBar dismissal", () => {
  it("closes the dropdown on outside pointer-down", async () => {
    render(<Harness recents={["matrix"]} autoFocus />);
    expect(options()).toHaveLength(1);
    fireEvent.mouseDown(document.body);
    await waitFor(() => expect(options()).toHaveLength(0));
  });
});
