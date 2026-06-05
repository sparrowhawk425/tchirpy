import { hash, verify } from "argon2";
import jwt, { JwtPayload } from "jsonwebtoken";
import { Request } from "express";
import { randomBytes } from "node:crypto";

export function hashPassword(password: string): Promise<string> {
  return hash(password);
}

export function checkPasswordHash(password: string, hash: string): Promise<boolean> {
  return verify(hash, password);
}

type Payload = Pick<JwtPayload, "iss" | "sub" | "iat" | "exp">;

export function makeJWT(userID: string, expiresIn: number, secret: string): string {
  const issuedAt = Math.floor(Date.now() / 1000);
  const payload: Payload = {
    iss: "chirpy",
    sub: userID,
    iat: issuedAt,
    exp: issuedAt + expiresIn,
  }
  return jwt.sign(payload, secret);
}

export function validateJWT(tokenString: string, secret: string): string {
  const payload = jwt.verify(tokenString, secret);
  return payload.sub as string;
}

const AUTH_HEADER = "Authorization";


function getAuthHeader(name: string, req: Request): string {
  const authToken = req.get(AUTH_HEADER);
  if (!authToken) {
    throw new Error("No Authorization header found");
  }
  const parts = authToken.split(" ");
  if (parts.length !== 2 || parts[0] !== name) {
    throw new Error ("Malformed Authentication header");
  }
  return parts[1];
}

export function getBearerToken(req: Request): string {
  return getAuthHeader("Bearer", req);
}

export function getAPIKey(req: Request) {
  return getAuthHeader("ApiKey", req);
}

export function makeRefreshToken(): string {
  return randomBytes(32).toString("hex");
}