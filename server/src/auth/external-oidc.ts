import type { RequestHandler } from "express";
import { and, eq } from "drizzle-orm";
import { authAccounts, authVerifications, type Db } from "@paperclipai/db";
import { createHash, randomUUID } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { genericOAuth } from "better-auth/plugins";
import { symmetricDecrypt } from "better-auth/crypto";

/** Deployment-owned OIDC provider configuration. Disabled unless explicitly enabled. */
export function externalOidcConfig(env: NodeJS.ProcessEnv = process.env) {
  if (env.PAPERCLIP_OIDC_ENABLED !== "true") return null;
  const issuer = env.PAPERCLIP_OIDC_ISSUER;
  const clientId = env.PAPERCLIP_OIDC_CLIENT_ID;
  const clientSecret = env.PAPERCLIP_OIDC_CLIENT_SECRET;
  const accessCheckUrl = env.PAPERCLIP_OIDC_ACCESS_CHECK_URL;
  const userInfoUrl = env.PAPERCLIP_OIDC_USERINFO_URL;
  const scopes = env.PAPERCLIP_OIDC_SCOPES?.trim().split(/\s+/);
  const sessionCutoff = env.PAPERCLIP_OIDC_SESSION_CUTOFF;
  if (!issuer || !clientId || !clientSecret || !accessCheckUrl || !userInfoUrl || !["openid", "profile", "email"].every(scope => scopes?.includes(scope)) || !sessionCutoff) {
    throw new Error("External OIDC configuration is incomplete");
  }
  try {
    const identityOrigin = new URL(issuer);
    const check = new URL(accessCheckUrl);
    const userInfo = new URL(userInfoUrl);
    const safeEndpoint = (url: URL) => url.protocol === "https:" && url.origin === issuer
      && !url.username && !url.password && !url.search && !url.hash;
    if (identityOrigin.protocol !== "https:" || identityOrigin.origin !== issuer
      || !safeEndpoint(check) || !safeEndpoint(userInfo)
      || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(sessionCutoff)
      || !Number.isFinite(Date.parse(sessionCutoff))) throw new Error();
  } catch {
    throw new Error("Invalid external OIDC configuration");
  }
  return { issuer, clientId, clientSecret, accessCheckUrl, userInfoUrl, scopes: scopes!, sessionCutoff: new Date(sessionCutoff) };
}

export type ExternalOidcSecret = Parameters<typeof symmetricDecrypt>[0]["key"];
export type ExternalOidcConfig = NonNullable<ReturnType<typeof externalOidcConfig>>;
const providerId = "organization";
const callbackContext = new AsyncLocalStorage<{ accessToken?: string; expiresAt?: Date }>();

async function readJson(url: string, token: string): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const result: unknown = await response.json();
    return result && typeof result === "object" ? result as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

export async function externalOidcSubject(config: ExternalOidcConfig, accessToken: string): Promise<string | null> {
  const response = await readJson(config.accessCheckUrl, accessToken);
  return typeof response?.sub === "string" && response.sub.length > 0 && response.sub.length <= 255 ? response.sub : null;
}

export function externalOidcPlugin(config: ExternalOidcConfig, db: Db) {
  return genericOAuth({ config: [{
    providerId,
    discoveryUrl: `${config.issuer}/.well-known/openid-configuration`,
    requireIdTokenVerification: true,
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    scopes: config.scopes,
    pkce: true,
    disableSignUp: true,
    getUserInfo: async (tokens) => {
      if (!tokens.idToken || !tokens.accessToken || !tokens.accessTokenExpiresAt || tokens.accessTokenExpiresAt <= new Date()) return null;
      const [info, subject] = await Promise.all([
        readJson(config.userInfoUrl, tokens.accessToken),
        externalOidcSubject(config, tokens.accessToken),
      ]);
      if (!subject || info?.sub !== subject || typeof info.email !== "string" || !info.email.trim()) return null;
      const links = await db.select({ issuer: authAccounts.issuer }).from(authAccounts)
        .where(and(eq(authAccounts.providerId, providerId), eq(authAccounts.accountId, subject)));
      if (links.length !== 1 || links[0].issuer !== config.issuer) return null;
      const context = callbackContext.getStore();
      if (!context) return null;
      context.accessToken = tokens.accessToken;
      context.expiresAt = tokens.accessTokenExpiresAt;
      const name = typeof info.name === "string" && info.name.trim() ? info.name : info.email;
      return { id: subject, sub: subject, email: info.email, emailVerified: info.email_verified === true, name };
    },
  }] });
}

export function externalOidcAuthRouteAllowed(method: string, path: string): boolean {
  return (method === "POST" && (path === "/sign-in/social" || path === "/sign-out"))
    || (method === "GET" && path === "/callback/organization");
}

export const externalOidcAuthGuard: RequestHandler = (req, res, next) => {
  if (process.env.PAPERCLIP_OIDC_ENABLED === "true" && !externalOidcAuthRouteAllowed(req.method, req.path)) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (process.env.PAPERCLIP_OIDC_ENABLED === "true") callbackContext.run({}, next);
  else next();
};

export function externalOidcSessionHook(path: string | undefined, provider: string | undefined): boolean {
  return path === "/callback/:id" && provider === providerId;
}

const sessionBindingKey = (id: string) => `external-oidc-session:${id}`;
const tokenFingerprint = (token: string) => createHash("sha256").update(token).digest("hex");

export async function bindExternalOidcSession(db: Db, session: { id: string; userId: string; expiresAt: Date }): Promise<void> {
  const context = callbackContext.getStore();
  if (!context?.accessToken || !context.expiresAt) return;
  await db.insert(authVerifications).values({ id: randomUUID(), identifier: sessionBindingKey(session.id), value: tokenFingerprint(context.accessToken), expiresAt: context.expiresAt, createdAt: new Date(), updatedAt: new Date() });
}

export async function externalOidcSessionAllowed(db: Db, config: ExternalOidcConfig, session: { id: string; userId: string; createdAt?: Date | string }, secret: ExternalOidcSecret): Promise<boolean> {
  const createdAt = new Date(session.createdAt ?? 0);
  if (!Number.isFinite(createdAt.getTime()) || createdAt < config.sessionCutoff) return false;
  const accounts = await db.select({ accountId: authAccounts.accountId, issuer: authAccounts.issuer, accessToken: authAccounts.accessToken, expiresAt: authAccounts.accessTokenExpiresAt })
    .from(authAccounts).where(and(eq(authAccounts.userId, session.userId), eq(authAccounts.providerId, providerId)));
  if (accounts.length !== 1 || accounts[0].issuer !== config.issuer || !accounts[0].accessToken || !accounts[0].expiresAt || accounts[0].expiresAt <= new Date()) return false;
  const bindings = await db.select({ value: authVerifications.value, expiresAt: authVerifications.expiresAt }).from(authVerifications)
    .where(eq(authVerifications.identifier, sessionBindingKey(session.id)));
  if (bindings.length !== 1 || bindings[0].expiresAt <= new Date()) return false;
  try {
    const accessToken = await symmetricDecrypt({ key: secret, data: accounts[0].accessToken });
    if (bindings[0].value !== tokenFingerprint(accessToken)) return false;
    return (await externalOidcSubject(config, accessToken)) === accounts[0].accountId;
  } catch {
    return false;
  }
}
