import { describe, expect, it } from "vitest";
import { emailHtml } from "../src/worker/email/email-body";
import { escapeHtml } from "../src/worker/lib/html";

describe("a reply's HTML", () => {
  it("escapes with the Worker's one escapeHtml, single quotes included", () => {
    const html = emailHtml(["![It's 'quoted'](https://files.example.com/steps.png)"]);
    expect(html).toContain(`alt="${escapeHtml("It's 'quoted'")}"`);
    expect(html).toContain('alt="It&#39;s &#39;quoted&#39;"');
  });
});
