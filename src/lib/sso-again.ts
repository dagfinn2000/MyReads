/**
 * What the "sign in again" button (components/sign-in-again.tsx) asks the
 * provider for: a sign-in typed there and then, whatever session it still
 * has (OpenID Connect's prompt=login, and max_age=0, which also obliges it
 * to say when, as auth_time). The session is then only as fresh as that
 * (lib/sso-rules.ts providerSignedInAt). Client-safe.
 */
export const SIGN_IN_AGAIN_PARAMS = { prompt: "login", max_age: "0" } as const;
