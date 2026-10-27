import { describe, expect, it } from "vitest";
import { addressWithoutDemoToken, demoTokenFrom, demoVisitorFrom, exampleIdentity, identityForVisitor } from "../src/web/api/demo-identity";

describe("personal demo links", () => {
  it("reads the token from ?demo=, and nothing from an address without one", () => {
    expect(demoTokenFrom("?demo=AbC123")).toBe("AbC123");
    expect(demoTokenFrom("?seed=new&demo=AbC123")).toBe("AbC123");
    expect(demoTokenFrom("?demo=")).toBeNull();
    expect(demoTokenFrom("?seed=new")).toBeNull();
    expect(demoTokenFrom("")).toBeNull();
  });

  it("takes the token out of the address and keeps the rest", () => {
    expect(addressWithoutDemoToken("https://demo.elegantsupport.ai/inbox/unassigned?demo=AbC123")).toBe("/inbox/unassigned");
    expect(addressWithoutDemoToken("https://demo.elegantsupport.ai/inbox/unassigned?seed=new&demo=AbC123#top")).toBe("/inbox/unassigned?seed=new#top");
  });

  it("accepts the lookup's answer only when it names a person and a company", () => {
    expect(demoVisitorFrom({ name: " Lena Fischer ", company: "Acme" })).toEqual({ name: "Lena Fischer", company: "Acme" });
    expect(demoVisitorFrom({ name: "Lena Fischer", company: "" })).toBeNull();
    expect(demoVisitorFrom({ name: 42, company: "Acme" })).toBeNull();
    expect(demoVisitorFrom({ error: "not found" })).toBeNull();
    expect(demoVisitorFrom(null)).toBeNull();
    expect(demoVisitorFrom("Lena Fischer")).toBeNull();
  });

  it("signs the visitor in to their company's workspace, with the demo's email", () => {
    expect(identityForVisitor({ name: "Lena Fischer", company: "Acme" })).toEqual({
      agentName: "Lena Fischer",
      agentEmail: exampleIdentity.agentEmail,
      workspaceName: "Acme",
    });
  });
});
