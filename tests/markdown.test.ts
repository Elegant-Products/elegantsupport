import { describe, expect, it } from "vitest";
import { stripMarkdown } from "../src/shared/markdown";

describe("stripMarkdown", () => {
  it("drops images and keeps only a link's text", () => {
    const markdown = "See ![The greyed-out button](/demo-files/button.png) and [the staging guide](/help/staging).";
    expect(stripMarkdown(markdown)).toBe("See  and the staging guide.");
  });

  it("removes bold, code and heading marks", () => {
    expect(stripMarkdown("## Set **WP_DEBUG_LOG** to `false`")).toBe("Set WP_DEBUG_LOG to false");
  });

  it("keeps a table's words and drops its lines", () => {
    const markdown = "| Plan | Price |\n| --- | :-: |\n| Pro | 9 \\| 19 |";
    expect(stripMarkdown(markdown).replace(/\s+/g, " ").trim()).toBe("Plan Price Pro 9 | 19");
  });
});
