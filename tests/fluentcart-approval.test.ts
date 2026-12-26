import { afterEach, describe, expect, it, vi } from "vitest";
import type { FluentCartApproval } from "../src/shared/types";
import { STORE_URL } from "./support/fluentcart-world";
import { signedInAs } from "./support/inbox-world";
import { callApi, jsonRequest } from "./support/world";

/** Settings → FluentCart → Connect: finding the store's own Authorize Application screen. */

const SCREEN = `${STORE_URL}/wp-admin/authorize-application.php`;

afterEach(() => {
  vi.restoreAllMocks();
});

/** A WordPress site's REST index, as /wp-json/ answers it. */
function restIndex(namespaces: string[], screen: string | null) {
  const authentication = screen === null ? [] : { "application-passwords": { endpoints: { authorization: screen } } };
  return { namespaces, authentication };
}

function stubStore(answer: () => Response): string[] {
  const asked: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    asked.push(request.url);
    expect(request.headers.get("Authorization")).toBeNull();
    return answer();
  });
  return asked;
}

function start(cookie: string, storeUrl = STORE_URL): Promise<Response> {
  return callApi("/settings/fluentcart/start", jsonRequest("POST", { storeUrl }, cookie));
}

async function startWith(cookie: string, answer: () => Response): Promise<FluentCartApproval> {
  stubStore(answer);
  return (await (await start(cookie)).json()) as FluentCartApproval;
}

describe("Approving FluentCart in WordPress", () => {
  it("gives the store's own approval screen", async () => {
    const { cookie } = await signedInAs("admin");
    const asked = stubStore(() => Response.json(restIndex(["wp/v2", "fluent-cart/v2"], SCREEN)));
    const response = await start(cookie, `${STORE_URL}/`);
    expect(await response.json()).toEqual({ approvalUrl: SCREEN, problem: null });
    expect(asked).toEqual([`${STORE_URL}/wp-json/?_fields=namespaces,authentication`]);
  });

  it("says what is wrong with a store that can't be connected", async () => {
    const { cookie } = await signedInAs("admin");
    const ready = ["wp/v2", "fluent-cart/v2"];
    const unreachable = { approvalUrl: null, problem: "unreachable" };
    expect(await startWith(cookie, () => new Response("<html></html>"))).toEqual(unreachable);
    expect(await startWith(cookie, () => Response.json({ hello: "world" }))).toEqual(unreachable);
    expect(await startWith(cookie, () => new Response("Not found", { status: 404 }))).toEqual(unreachable);
    expect(await startWith(cookie, () => new Response(null, { status: 301, headers: { Location: "http://10.0.0.1/" } }))).toEqual(unreachable);
    expect((await startWith(cookie, () => Response.json(restIndex(["wp/v2"], SCREEN)))).problem).toBe("notInstalled");
    expect((await startWith(cookie, () => Response.json(restIndex(ready, null)))).problem).toBe("passwordsOff");
    for (const elsewhere of ["https://evil.example.com/wp-admin/", SCREEN.replace("https:", "http:"), "javascript:alert(1)"]) {
      expect((await startWith(cookie, () => Response.json(restIndex(ready, elsewhere)))).problem, elsewhere).toBe("differentAddress");
    }
  });

  it("never asks a private address, and needs manageSettings", async () => {
    const { cookie } = await signedInAs("admin");
    const asked = stubStore(() => Response.json({}));
    for (const address of ["http://shop.example.com", "https://localhost", "https://192.168.1.20", "https://10.0.0.1"]) {
      expect((await start(cookie, address)).status, address).toBe(422);
    }
    const agent = await signedInAs("agent");
    expect((await start(agent.cookie)).status).toBe(403);
    expect(asked).toEqual([]);
  });
});
