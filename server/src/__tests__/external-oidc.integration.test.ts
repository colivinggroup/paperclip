import { generateKeyPairSync, sign } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { authAccounts, authSessions, authUsers, authVerifications, createDb } from "@paperclipai/db";
import { getEmbeddedPostgresTestSupport, startEmbeddedPostgresTestDatabase } from "./helpers/embedded-postgres.js";
import { createBetterAuthHandler, createBetterAuthInstance, resolveBetterAuthSessionFromHeaders } from "../auth/better-auth.js";
import { externalOidcAuthGuard, externalOidcConfig, externalOidcSessionAllowed } from "../auth/external-oidc.js";
import type { Config } from "../config.js";

const origin = "http://127.0.0.1:41998";
const issuer = "https://identity.example";
const support = await getEmbeddedPostgresTestSupport();
const suite = support.supported ? describe : describe.skip;
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

suite("external OIDC login", () => {
  let database: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>>;
  let db: ReturnType<typeof createDb>;
  let app: express.Express;
  let auth: ReturnType<typeof createBetterAuthInstance>;
  let nonce = "";
  let allowed = true;
  let profileSubject = "4";
  let profileName: string | undefined = "Admin";
  let invalidSignature = false;
  let verifiedEmail = true;
  let tokenVersion = 0;
  let discoveryAvailable = false;
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "fixture-key", use: "sig", alg: "RS256" };

  beforeAll(async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "external-oidc-integration-test-secret");
    vi.stubEnv("PAPERCLIP_AUTH_RATE_LIMIT_ENABLED", "false");
    for (const [name, value] of Object.entries({
      PAPERCLIP_OIDC_ENABLED: "true", PAPERCLIP_OIDC_ISSUER: issuer,
      PAPERCLIP_OIDC_CLIENT_ID: "client", PAPERCLIP_OIDC_CLIENT_SECRET: "client-secret",
      PAPERCLIP_OIDC_USERINFO_URL: `${issuer}/userinfo`, PAPERCLIP_OIDC_ACCESS_CHECK_URL: `${issuer}/admin`,
      PAPERCLIP_OIDC_SCOPES: "openid profile email app:identity", PAPERCLIP_OIDC_SESSION_CUTOFF: "2025-01-01T00:00:00Z",
    })) vi.stubEnv(name, value);
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url === `${issuer}/.well-known/openid-configuration`) return discoveryAvailable ? Response.json({
        issuer, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token`,
        userinfo_endpoint: `${issuer}/userinfo`, jwks_uri: `${issuer}/jwks`, id_token_signing_alg_values_supported: ["RS256"],
      }) : new Response(null, { status: 503 });
      if (url === `${issuer}/jwks`) return Response.json({ keys: [jwk] });
      if (url === `${issuer}/token`) {
        const head = encode({ alg: "RS256", kid: "fixture-key", typ: "JWT" });
        const body = encode({ iss: issuer, aud: "client", sub: "4", nonce, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 300 });
        const signature = invalidSignature ? "invalid" : sign("RSA-SHA256", Buffer.from(`${head}.${body}`), privateKey).toString("base64url");
        return Response.json({ access_token: `fixture-access-${++tokenVersion}`, id_token: `${head}.${body}.${signature}`, token_type: "Bearer", expires_in: 1209600 });
      }
      if (url === `${issuer}/userinfo`) return Response.json({ sub: profileSubject, name: profileName, email: "admin@example.test", email_verified: verifiedEmail });
      if (url === `${issuer}/admin`) return allowed ? Response.json({ sub: "4" }) : new Response(null, { status: 403 });
      throw new Error(`Unexpected request: ${url}`);
    }));
    database = await startEmbeddedPostgresTestDatabase("paperclip-oidc-integration-");
    db = createDb(database.connectionString);
    const config = { deploymentMode: "authenticated", deploymentExposure: "private", authBaseUrlMode: "explicit", authPublicBaseUrl: origin, authDisableSignUp: true, allowedHostnames: ["127.0.0.1"], port: 41998 } as unknown as Config;
    auth = createBetterAuthInstance(db, config, [origin]);
    await auth.$context;
    discoveryAvailable = true;
    app = express();
    app.use("/api/auth", externalOidcAuthGuard);
    app.all("/api/auth/{*authPath}", createBetterAuthHandler(auth));
  });
  afterAll(async () => {
    await database?.cleanup();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("creates an OAuth session only for an authorized administrator and rejects it after access is revoked", async () => {
    await db.insert(authUsers).values({ id: "existing-founder", name: "Admin", email: "admin@example.test", emailVerified: false, createdAt: new Date(), updatedAt: new Date() });
    const unlinkedStart = await request(app).post("/api/auth/sign-in/social").set("origin", origin).send({ provider: "organization", callbackURL: "/" });
    const unlinkedAuthorization = new URL(unlinkedStart.body.url);
    nonce = unlinkedAuthorization.searchParams.get("nonce") ?? "";
    const unlinked = await request(app).get(`/api/auth/callback/organization?code=fixture&state=${encodeURIComponent(unlinkedAuthorization.searchParams.get("state")!)}`).set("cookie", (unlinkedStart.headers["set-cookie"] as unknown as string[]).map((cookie) => cookie.split(";")[0]).join("; "));
    expect((unlinked.headers["set-cookie"] as unknown as string[] | undefined)?.some((cookie) => cookie.includes("session_token"))).not.toBe(true);
    await db.insert(authAccounts).values({ id: "approved-link", userId: "existing-founder", accountId: "4", providerId: "organization", issuer, createdAt: new Date(), updatedAt: new Date() });
    const passwordLogin = await request(app).post("/api/auth/sign-in/email").set("origin", origin).send({ email: "admin@example.test", password: "irrelevant" });
    expect(passwordLogin.status).not.toBe(200);
    const signUp = await request(app).post("/api/auth/sign-up/email").set("origin", origin).send({ name: "New", email: "new@example.test", password: "long-enough-password" });
    expect(signUp.status).toBe(404);
    const tokenRetrieval = await request(app).post("/api/auth/get-access-token").set("origin", origin).send({ providerId: "organization" });
    expect(tokenRetrieval.status).toBe(404);
    const start = await request(app).post("/api/auth/sign-in/social").set("origin", origin).send({ provider: "organization", callbackURL: "/" });
    expect(start.status).toBe(200);
    const authorization = new URL(start.body.url);
    nonce = authorization.searchParams.get("nonce") ?? "";
    expect(nonce).not.toBe("");
    const state = authorization.searchParams.get("state");
    const cookies = start.headers["set-cookie"] as unknown as string[];
    const callback = await request(app).get(`/api/auth/callback/organization?code=fixture&state=${encodeURIComponent(state!)}`).set("cookie", cookies.map((cookie) => cookie.split(";")[0]).join("; "));
    expect(callback.status).toBe(302);
    const sessionCookie = (callback.headers["set-cookie"] as unknown as string[]).find((cookie) => cookie.includes("session_token"));
    expect(sessionCookie).toBeTruthy();
    const headers = new Headers({ cookie: sessionCookie! });
    const session = await resolveBetterAuthSessionFromHeaders(auth, headers);
    expect(session?.user?.id).toBe("existing-founder");
    const [linkedAccount] = await db.select().from(authAccounts);
    expect(linkedAccount.accessToken).toBeTruthy();
    expect(linkedAccount.accessToken).not.toBe("fixture-access");
    expect(session?.session).toBeTruthy();
    const [binding] = await db.select().from(authVerifications);
    const [storedSession] = await db.select().from(authSessions);
    expect(binding.expiresAt.getTime()).toBeGreaterThan(storedSession.expiresAt.getTime());
    expect(await externalOidcSessionAllowed(db, externalOidcConfig()!, session!.session!, (await auth.$context).secretConfig)).toBe(true);
    allowed = false;
    expect(await externalOidcSessionAllowed(db, externalOidcConfig()!, session!.session!, (await auth.$context).secretConfig)).toBe(false);
    const anotherStart = await request(app).post("/api/auth/sign-in/social").set("origin", origin).send({ provider: "organization", callbackURL: "/" });
    const anotherAuthorization = new URL(anotherStart.body.url);
    nonce = anotherAuthorization.searchParams.get("nonce") ?? "";
    const rejected = await request(app).get(`/api/auth/callback/organization?code=fixture&state=${encodeURIComponent(anotherAuthorization.searchParams.get("state")!)}`).set("cookie", (anotherStart.headers["set-cookie"] as unknown as string[]).map((cookie) => cookie.split(";")[0]).join("; "));
    expect((rejected.headers["set-cookie"] as unknown as string[] | undefined)?.some((cookie) => cookie.includes("session_token"))).not.toBe(true);
    allowed = true;
    profileName = undefined;
    const noNameStart = await request(app).post("/api/auth/sign-in/social").set("origin", origin).send({ provider: "organization", callbackURL: "/" });
    const noNameAuthorization = new URL(noNameStart.body.url);
    nonce = noNameAuthorization.searchParams.get("nonce") ?? "";
    const noNameCallback = await request(app).get(`/api/auth/callback/organization?code=fixture&state=${encodeURIComponent(noNameAuthorization.searchParams.get("state")!)}`).set("cookie", (noNameStart.headers["set-cookie"] as unknown as string[]).map((cookie) => cookie.split(";")[0]).join("; "));
    expect((noNameCallback.headers["set-cookie"] as unknown as string[] | undefined)?.some((cookie) => cookie.includes("session_token"))).toBe(true);
    expect(await externalOidcSessionAllowed(db, externalOidcConfig()!, session!.session!, (await auth.$context).secretConfig)).toBe(false);
    profileName = "Admin";
    verifiedEmail = false;
    const unverifiedStart = await request(app).post("/api/auth/sign-in/social").set("origin", origin).send({ provider: "organization", callbackURL: "/" });
    const unverifiedAuthorization = new URL(unverifiedStart.body.url);
    nonce = unverifiedAuthorization.searchParams.get("nonce") ?? "";
    const unverifiedCallback = await request(app).get(`/api/auth/callback/organization?code=fixture&state=${encodeURIComponent(unverifiedAuthorization.searchParams.get("state")!)}`).set("cookie", (unverifiedStart.headers["set-cookie"] as unknown as string[]).map((cookie) => cookie.split(";")[0]).join("; "));
    expect((unverifiedCallback.headers["set-cookie"] as unknown as string[] | undefined)?.some((cookie) => cookie.includes("session_token"))).toBe(true);
    for (const failure of ["subject", "signature"]) {
      profileSubject = failure === "subject" ? "5" : "4";
      invalidSignature = failure === "signature";
      verifiedEmail = true;
      const start = await request(app).post("/api/auth/sign-in/social").set("origin", origin).send({ provider: "organization", callbackURL: "/" });
      const authorization = new URL(start.body.url);
      nonce = authorization.searchParams.get("nonce") ?? "";
      const response = await request(app).get(`/api/auth/callback/organization?code=fixture&state=${encodeURIComponent(authorization.searchParams.get("state")!)}`).set("cookie", (start.headers["set-cookie"] as unknown as string[]).map((cookie) => cookie.split(";")[0]).join("; "));
      expect((response.headers["set-cookie"] as unknown as string[] | undefined)?.some((cookie) => cookie.includes("session_token"))).not.toBe(true);
    }
  });
});
