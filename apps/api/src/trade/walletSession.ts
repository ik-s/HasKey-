import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { getAddress, isAddress, isHex, verifyMessage } from "viem";
import { createSiweMessage, generateSiweNonce } from "viem/siwe";

const challengeMs = 5 * 60_000;
const sessionMs = 8 * 60 * 60_000;

export function createWalletSessions() {
  const cookie = "haskey_" + randomBytes(6).toString("hex");
  const challenges = new Map<string, { address: `0x${string}`; message: string; origin: string; expires: number }>();
  const sessions = new Map<string, { address: string; origin: string; expires: number }>();

  function prune<T extends { expires: number }>(entries: Map<string, T>) {
    for (const [id, entry] of entries) if (entry.expires <= Date.now()) entries.delete(id);
  }

  function token(req: IncomingMessage) {
    return req.headers.cookie?.split(";").map(part => part.trim()).find(part => part.startsWith(cookie + "="))?.slice(cookie.length + 1) ?? "";
  }

  function setCookie(res: ServerResponse, origin: string, value: string, maxAge: number) {
    const secure = new URL(origin).protocol === "https:" ? "; Secure" : "";
    res.setHeader("Set-Cookie", `${cookie}=${value}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=${maxAge}${secure}`);
  }

  return {
    challenge(address: string, origin: string, chainId: number) {
      if (!isAddress(address, { strict: false })) return null;
      prune(challenges);
      if (challenges.size >= 1024) return null;
      const nonce = generateSiweNonce();
      const account = getAddress(address);
      const expires = Date.now() + challengeMs;
      const url = new URL(origin);
      const message = createSiweMessage({
        address: account, chainId, domain: url.host, scheme: url.protocol.slice(0, -1), nonce, uri: origin, version: "1",
        statement: "Sign in to the HasKey? Coffee workspace.",
        issuedAt: new Date(), expirationTime: new Date(expires),
      });
      challenges.set(nonce, { address: account, message, origin, expires });
      return { nonce, message };
    },
    async verify(nonce: string, signature: string, origin: string) {
      const entry = challenges.get(nonce);
      if (!entry || entry.origin !== origin) return null;
      challenges.delete(nonce);
      if (entry.expires <= Date.now() || !isHex(signature) || signature.length !== 132) return null;
      const valid = await verifyMessage({ address: entry.address, message: entry.message, signature }).catch(() => false);
      return valid ? entry.address : null;
    },
    login(req: IncomingMessage, res: ServerResponse, address: string, origin: string) {
      prune(sessions);
      sessions.delete(token(req));
      if (sessions.size >= 4096) return false;
      const id = randomBytes(32).toString("hex");
      sessions.set(id, { address, origin, expires: Date.now() + sessionMs });
      setCookie(res, origin, id, sessionMs / 1_000);
      return true;
    },
    read(req: IncomingMessage, origin?: string) {
      const entry = sessions.get(token(req));
      if (!entry || entry.expires <= Date.now() || (origin && entry.origin !== origin)) return null;
      return { address: entry.address };
    },
    logout(req: IncomingMessage, res: ServerResponse, origin: string) {
      sessions.delete(token(req));
      setCookie(res, origin, "", 0);
    },
  };
}
