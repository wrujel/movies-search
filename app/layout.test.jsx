import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/font/google", () => ({
  Plus_Jakarta_Sans: () => ({ variable: "jakarta" }),
  Outfit: () => ({ variable: "outfit" }),
}));

vi.mock("./globals.css", () => ({}));

import RootLayout, { metadata } from "./layout";

function renderLayout() {
  return renderToStaticMarkup(
    <RootLayout>
      <div data-testid="child">content</div>
    </RootLayout>,
  );
}

describe("RootLayout", () => {
  it("renders the html shell with dark mode and the font variables", () => {
    const html = renderLayout();
    expect(html).toContain('<html lang="en"');
    expect(html).toContain("dark jakarta outfit");
  });

  it("renders the body classes and the page children", () => {
    const html = renderLayout();
    expect(html).toContain('class="font-sans text-text bg-bg antialiased"');
    expect(html).toContain('<div data-testid="child">content</div>');
  });

  it("preconnects to the OMDB API and DNS-prefetches the poster CDN", () => {
    const html = renderLayout();
    expect(html).toContain(
      '<link rel="preconnect" href="https://www.omdbapi.com"/>',
    );
    expect(html).toContain(
      '<link rel="dns-prefetch" href="https://m.media-amazon.com"/>',
    );
  });

  it("exports the site metadata", () => {
    expect(metadata.title).toBe("Movie Search — Discover films");
    expect(metadata.description).toContain("OMDB");
    expect(metadata.icons).toEqual({ icon: "/icon.svg" });
  });
});
