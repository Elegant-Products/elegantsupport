import { describe, expect, it } from "vitest";
import { approvalScreenUrl, readApprovalAnswer } from "../src/shared/fluentcart-approval";

/** The address given to WordPress, and how the page reads what WordPress adds to it. */

const SCREEN = "https://shop.example.com/wp-admin/authorize-application.php";
const RETURN_PAGE = "https://app.elegantsupport.ai/connect-fluentcart";

function screenQuery(): URLSearchParams {
  return new URL(approvalScreenUrl(SCREEN, RETURN_PAGE, "state-1", "Lumen & Co")).searchParams;
}

describe("WordPress's answer", () => {
  it("stays out of the part of the address a server sees, as WordPress's script adds it", () => {
    expect(screenQuery().get("app_name")).toBe("Elegant Support (Lumen & Co)");
    const raw = screenQuery().get("success_url")!;
    // As in wp-admin/js/auth-app.js.
    const added = `site_url=${encodeURIComponent("https://shop.example.com")}&user_login=shop-bot&password=${encodeURIComponent("ab+c d&1")}`;
    const back = new URL(raw + (raw.includes("?") ? "&" : "?") + added);
    expect(back.search).toBe("?state=state-1");
    expect(readApprovalAnswer(back)).toEqual({ state: "state-1", rejected: false, username: "shop-bot", password: "ab+c d&1" });
  });

  it("is read from the query when WordPress has no JavaScript", () => {
    const back = new URL(screenQuery().get("success_url")!);
    back.searchParams.set("user_login", "shop-bot");
    back.searchParams.set("password", "abc");
    expect(readApprovalAnswer(back)).toMatchObject({ state: "state-1", username: "shop-bot", password: "abc" });
  });

  it("says when it was refused", () => {
    const back = new URL(screenQuery().get("reject_url")!);
    expect(readApprovalAnswer(back)).toEqual({ state: "state-1", rejected: true, username: "", password: "" });
  });
});
