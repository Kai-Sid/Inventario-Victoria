import { createHmac, timingSafeEqual } from "node:crypto";
import type { Actor, Role } from "@victoria/domain";

interface TokenPayload {
  sub: string;
  role: Role;
  name: string;
  exp: number;
}

function encode(value: string): string {
  return Buffer.from(value).toString("base64url");
}

function sign(content: string, secret: string): string {
  return createHmac("sha256", secret).update(content).digest("base64url");
}

export function signToken(actor: Actor, secret: string, ttlSeconds = 60 * 60 * 12): string {
  const header = encode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = encode(
    JSON.stringify({
      sub: actor.userId,
      role: actor.role,
      name: actor.name,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    }),
  );
  return `${header}.${body}.${sign(`${header}.${body}`, secret)}`;
}

export function readToken(token: string, secret: string): Actor {
  const [header, body, signature] = token.split(".");
  if (!header || !body || !signature) throw new Error("Token incompleto");
  const expected = sign(`${header}.${body}`, secret);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    throw new Error("Firma inválida");
  }
  const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as TokenPayload;
  if (!payload.sub || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
    throw new Error("Token vencido");
  }
  return { userId: payload.sub, role: payload.role, name: payload.name };
}
