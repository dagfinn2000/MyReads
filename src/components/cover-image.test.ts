import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CoverImage } from "@/components/cover-image";
import { COVER_WIDTHS } from "@/lib/cover-src";

const markup = (props: Parameters<typeof CoverImage>[0]) => renderToStaticMarkup(createElement(CoverImage, props));

describe("CoverImage", () => {
  it("offers a list's cover in every smaller copy, loaded as it comes into view", () => {
    const html = markup({ src: "/api/covers/abc.jpg", title: "Emma" });
    for (const w of COVER_WIDTHS) expect(html).toContain(`/api/covers/abc.jpg?w=${w} ${w}w`);
    expect(html).toContain('sizes="auto, 10rem"');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('alt="Cover of Emma"');
  });

  it("keeps the original for the book page's own", () => {
    const html = markup({ src: "/api/covers/abc.jpg", title: "Emma", eager: true });
    expect(html).toContain('loading="eager"');
    expect(html).not.toMatch(/srcset|sizes=/i);
  });

  it("leaves a cover from elsewhere as it is", () => {
    const html = markup({ src: "https://example.org/a.jpg", title: "Emma" });
    expect(html).toContain('src="https://example.org/a.jpg"');
    expect(html).not.toMatch(/srcset|sizes=/i);
  });
});
