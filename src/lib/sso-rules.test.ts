import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  hasPassword,
  identityLabel,
  linkedPath,
  linkFlowIn,
  linkProof,
  linkProofParts,
  linkProofUser,
  newLinkFlow,
  providerSignedInAt,
  sameIssuer,
  signedInRecently,
  ssoConfig,
  ssoRefusalText,
  usernameFromProfile,
} from "@/lib/sso-rules";

const NEEDED = {
  OIDC_ISSUER: "https://auth.example.com/application/o/myreads/",
  OIDC_CLIENT_ID: "myreads",
  OIDC_CLIENT_SECRET: "s3cret",
};

describe("ssoConfig", () => {
  it("is off until all three settings are there", () => {
    expect(ssoConfig({})).toBeNull();
    expect(ssoConfig({ ...NEEDED, OIDC_CLIENT_SECRET: " " })).toBeNull();
    expect(ssoConfig({ ...NEEDED, OIDC_ISSUER: "" })).toBeNull();
  });

  it("refuses an issuer that isn't a web address", () => {
    expect(ssoConfig({ ...NEEDED, OIDC_ISSUER: "auth.example.com" })).toBeNull();
    expect(ssoConfig({ ...NEEDED, OIDC_ISSUER: "ftp://auth.example.com" })).toBeNull();
  });

  it("names the button and makes accounts unless told not to", () => {
    expect(ssoConfig(NEEDED)).toEqual({
      issuer: NEEDED.OIDC_ISSUER,
      clientId: "myreads",
      clientSecret: "s3cret",
      name: "single sign-on",
      newAccounts: true,
    });
    expect(ssoConfig({ ...NEEDED, OIDC_NAME: " Authentik " })?.name).toBe("Authentik");
    for (const off of ["off", "false", "No", "0"]) {
      expect(ssoConfig({ ...NEEDED, OIDC_NEW_ACCOUNTS: off })?.newAccounts).toBe(false);
    }
    expect(ssoConfig({ ...NEEDED, OIDC_NEW_ACCOUNTS: "on" })?.newAccounts).toBe(true);
  });
});

describe("sameIssuer", () => {
  it("allows only a trailing slash to differ", () => {
    expect(sameIssuer("https://a.example/o/x/", "https://a.example/o/x")).toBe(true);
    expect(sameIssuer("https://a.example/o/x", "https://a.example/o/y")).toBe(false);
  });
});

describe("usernameFromProfile", () => {
  it("takes the provider's username first", () => {
    expect(usernameFromProfile({ preferred_username: "Dagny", email: "d@example.org" })).toBe("dagny");
  });

  it("falls back to the email address, then the name", () => {
    expect(usernameFromProfile({ email: "dagny.ek@example.org" })).toBe("dagny.ek");
    expect(usernameFromProfile({ name: "Dagny Ekström" })).toBe("dagny.ekstrom");
  });

  it("makes a name fit MyReads' rules, or gives up", () => {
    expect(usernameFromProfile({ preferred_username: "  _Åse Ø!_ " })).toBe("ase");
    expect(usernameFromProfile({ preferred_username: "x".repeat(40) })).toBe("x".repeat(32));
    expect(usernameFromProfile({ preferred_username: "ab", email: "jo@example.org" })).toBeNull();
    expect(usernameFromProfile({ preferred_username: "李小龙" })).toBeNull();
    expect(usernameFromProfile({})).toBeNull();
  });
});

describe("identityLabel", () => {
  it("shows the email address, else the username", () => {
    expect(identityLabel({ email: "d@example.org", preferred_username: "d" })).toBe("d@example.org");
    expect(identityLabel({ preferred_username: "dagny" })).toBe("dagny");
    expect(identityLabel({})).toBeNull();
  });
});

describe("link proofs", () => {
  const before = process.env.AUTH_SECRET;
  beforeEach(() => {
    process.env.AUTH_SECRET = "a-test-secret-that-is-long-enough-for-this";
  });
  afterEach(() => {
    process.env.AUTH_SECRET = before;
  });

  const FLOW = "AAAAAAAAAAAAAAAAAAAAAA";

  it("names the account and flow it was made for, for five minutes", () => {
    const now = Date.UTC(2026, 11, 18, 12);
    const proof = linkProof("user-1", FLOW, now)!;
    expect(linkProofUser(proof, now + 60_000)).toBe("user-1");
    expect(linkProofParts(proof, now + 60_000)).toEqual({ userId: "user-1", flow: FLOW });
    expect(linkProofUser(proof, now + 5 * 60_000 + 1)).toBeNull();
  });

  it("can't be forged, changed or made with another secret", () => {
    const proof = linkProof("user-1", FLOW)!;
    expect(linkProofUser(proof.replace("user-1", "user-2"))).toBeNull();
    expect(linkProofUser(proof.replace(FLOW, "BBBBBBBBBBBBBBBBBBBBBB"))).toBeNull();
    expect(linkProofUser(proof.slice(0, -2) + "xx")).toBeNull();
    expect(linkProofUser("user-1.99999999999999.abc")).toBeNull();
    expect(linkProofUser(undefined)).toBeNull();
    process.env.AUTH_SECRET = "another-secret-that-is-long-enough-too";
    expect(linkProofUser(proof)).toBeNull();
  });

  it("can't be made without a secret, or with a flow that isn't one", () => {
    expect(linkProof("user-1", "short")).toBeNull();
    expect(linkProof("user-1", "has.a.dot.in.it.000000")).toBeNull();
    delete process.env.AUTH_SECRET;
    expect(linkProof("user-1", FLOW)).toBeNull();
  });

  it("makes a new random flow each time", () => {
    const a = newLinkFlow();
    expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(newLinkFlow()).not.toBe(a);
  });

  it("finds the flow only in where the Link button's sign-in comes back to", () => {
    expect(linkFlowIn(linkedPath(FLOW))).toBe(FLOW);
    expect(linkFlowIn(`http://books.test${linkedPath(FLOW)}`)).toBe(FLOW);
    expect(linkFlowIn("/account?linked=1#single-sign-on")).toBeNull();
    expect(linkFlowIn("/")).toBeNull();
    expect(linkFlowIn(null)).toBeNull();
    expect(linkFlowIn(42)).toBeNull();
  });
});

describe("providerSignedInAt", () => {
  const token = (claims: Record<string, unknown>) =>
    ["e30", Buffer.from(JSON.stringify(claims)).toString("base64url"), "sig"].join(".");
  const now = Date.UTC(2026, 11, 22, 20);

  it("is the ID token's auth_time", () => {
    expect(providerSignedInAt(token({ sub: "a", auth_time: now / 1000 - 30 }), now)).toBe(now / 1000 - 30);
  });

  it("is null when the provider doesn't say, or says something that can't be", () => {
    expect(providerSignedInAt(token({ sub: "a" }), now)).toBeNull();
    expect(providerSignedInAt(token({ auth_time: "yesterday" }), now)).toBeNull();
    expect(providerSignedInAt(token({ auth_time: now / 1000 + 3600 }), now)).toBeNull();
    expect(providerSignedInAt("not a token", now)).toBeNull();
    expect(providerSignedInAt("a.%%%.b", now)).toBeNull();
    expect(providerSignedInAt(undefined, now)).toBeNull();
  });
});

describe("accounts without a password", () => {
  it("are the ones with an empty hash", () => {
    expect(hasPassword({ passwordHash: "" })).toBe(false);
    expect(hasPassword({ passwordHash: "$2b$12$abc" })).toBe(true);
  });

  it("count a sign-in as recent for ten minutes", () => {
    const now = Date.UTC(2026, 11, 18, 12);
    const at = now / 1000;
    expect(signedInRecently(at - 60, now)).toBe(true);
    expect(signedInRecently(at - 10 * 60, now)).toBe(true);
    expect(signedInRecently(at - 10 * 60 - 1, now)).toBe(false);
    // A clock a little ahead is forgiven; far ahead isn't.
    expect(signedInRecently(at + 30, now)).toBe(true);
    expect(signedInRecently(at + 3600, now)).toBe(false);
    expect(signedInRecently(undefined, now)).toBe(false);
  });
});

describe("ssoRefusalText", () => {
  it("says what to do for each refusal, naming the provider", () => {
    for (const code of ["not-linked", "name-taken", "no-name", "linked-elsewhere", "already-linked", "failed"]) {
      expect(ssoRefusalText(code, "Authentik")).toContain("Authentik");
    }
    expect(ssoRefusalText(null, "Authentik")).toBeNull();
    expect(ssoRefusalText("<script>", "Authentik")).toBeNull();
  });
});
