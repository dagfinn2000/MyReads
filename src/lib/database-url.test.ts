import { describe, expect, it } from "vitest";
import { databaseUrl as fromEnv } from "../../scripts/database-url.mjs";
import { appRoleName, appRolePassword, appRoleStatements, withLogin } from "../../scripts/app-database-role.mjs";

/**
 * The database address the Docker image makes from docker-compose's
 * POSTGRES_* values (scripts/database-url.mjs): pasted together by hand, a
 * password with an @, / or # in it ended the user name or the host early.
 */
const databaseUrl = (env: Record<string, string>): string | undefined => fromEnv(env);

describe("databaseUrl", () => {
  it("prefers DATABASE_URL as it is", () => {
    expect(databaseUrl({ DATABASE_URL: "postgresql://a:b@h:1/d", POSTGRES_PASSWORD: "x" })).toBe("postgresql://a:b@h:1/d");
    expect(databaseUrl({})).toBeUndefined();
  });

  it("encodes the user name and password, whatever they hold", () => {
    const password = "ci@pa ss/w#rd:1?%&=+";
    const url = new URL(databaseUrl({ POSTGRES_USER: "my reads", POSTGRES_PASSWORD: password, POSTGRES_DB: "books" })!);
    expect(url.hostname).toBe("db");
    expect(url.port).toBe("5432");
    expect(decodeURIComponent(url.username)).toBe("my reads");
    expect(decodeURIComponent(url.password)).toBe(password);
    expect(url.pathname).toBe("/books");
  });

  it("defaults to docker-compose's names", () => {
    expect(databaseUrl({ POSTGRES_PASSWORD: "pw" })).toBe("postgresql://myreads:pw@db:5432/myreads");
    expect(databaseUrl({ POSTGRES_PASSWORD: "pw", POSTGRES_HOST: "pg.lan", POSTGRES_PORT: "6543" })).toBe(
      "postgresql://myreads:pw@pg.lan:6543/myreads",
    );
  });
});

describe("the plain role the server runs as", () => {
  it("is named for the database, as long as Postgres allows", () => {
    expect(appRoleName("myreads")).toBe("myreads_app");
    expect(appRoleName("x".repeat(70))).toHaveLength(63);
  });

  it("quotes names, and takes only a password it needn't quote", () => {
    const sql = appRoleStatements('odd"name', "abc_DEF-123", "my'db").join("\n");
    expect(sql).toContain(`ALTER ROLE "odd""name" WITH LOGIN NOSUPERUSER`);
    expect(sql).toContain(`GRANT CONNECT ON DATABASE "my'db"`);
    expect(() => appRoleStatements("r", "it's", "d")).toThrow();
  });

  it("has a password every container of one server agrees on, which tells nothing of the superuser's", () => {
    const url = "postgresql://myreads:s%40cret@db:5432/myreads";
    const password = appRolePassword(url, "myreads_app", "auth-secret");
    expect(password).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(appRolePassword(url, "myreads_app", "another")).toBe(password);
    expect(password).not.toContain("cret");
    expect(appRolePassword("postgresql://myreads:other@db:5432/myreads", "myreads_app")).not.toBe(password);
    // A database that takes no password: from AUTH_SECRET.
    expect(appRolePassword("postgresql://myreads@db/myreads", "myreads_app", "a")).toBe(
      appRolePassword("postgresql://myreads@db/myreads", "myreads_app", "a"),
    );
  });

  it("swaps the login in an address and keeps the rest", () => {
    expect(withLogin("postgresql://myreads:se%40cret@db:5432/myreads?sslmode=disable", "myreads_app", "p/w")).toBe(
      "postgresql://myreads_app:p%2Fw@db:5432/myreads?sslmode=disable",
    );
  });
});
