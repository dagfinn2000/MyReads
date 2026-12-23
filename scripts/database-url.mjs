/**
 * Where the database is, for the server and the scripts beside it.
 *
 * DATABASE_URL when it's set (outside Docker, from .env). Inside Docker,
 * docker-compose passes the POSTGRES_* values instead and the address is
 * made from them here, with the user name and password encoded: a
 * password with an @, / or # in it, pasted into an address by hand, ends
 * the user name or the host early and the server can't connect.
 */
/** @param {Record<string, string | undefined>} [env] */
export function databaseUrl(env = process.env) {
  if (env.DATABASE_URL) return env.DATABASE_URL;
  if (!env.POSTGRES_PASSWORD) return undefined;
  const url = new URL("postgresql://localhost");
  url.hostname = env.POSTGRES_HOST || "db";
  url.port = env.POSTGRES_PORT || "5432";
  url.username = encodeURIComponent(env.POSTGRES_USER || "myreads");
  url.password = encodeURIComponent(env.POSTGRES_PASSWORD);
  url.pathname = `/${env.POSTGRES_DB || "myreads"}`;
  return url.toString();
}
