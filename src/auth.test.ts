import { Request } from "express";
import { describe, it, expect, beforeAll } from "vitest";
import { hashPassword, checkPasswordHash, makeJWT, validateJWT, getBearerToken, getAPIKey } from "./auth";

describe("Password Hashing", () => {
  const password1 = "correctPassword123!";
  const password2 = "anotherPassword456!";
  let hash1: string;
  let hash2: string;

  beforeAll(async () => {
    hash1 = await hashPassword(password1);
    hash2 = await hashPassword(password2);
  });

  it("should return true for the correct password", async () => {
    const result = await checkPasswordHash(password1, hash1);
    expect(result).toBe(true);
  });
  it("should return false for the incorrect password", async () => {
    const result = await checkPasswordHash(password1, hash2);
    expect(result).toBe(false);
  });
});

describe("JWT Validation", () => {
  const userId1 = "user1";
  const userId2 = "user2";
  const expiresIn1 = 5;
  const expiresIn2 = 0;
  const secret = "I'm juicy";
  const wrongSecret = "Hot Goss";
  let token1: string;
  let token2: string;
  
  beforeAll(async () => {
    token1 = makeJWT(userId1, expiresIn1, secret);
    token2 = makeJWT(userId2, expiresIn2, secret);
  });
  
  it("should return user ID for valid token", async () => {
    const result = validateJWT(token1, secret);
    expect(result).toBe(userId1);
  });
  it("should throw exception for wrong secret", async () => {
    expect(() => validateJWT(token1, wrongSecret)).toThrow();
  })
  it("should throw exception for expired token", async () => {
    expect(() => validateJWT(token2, secret)).toThrow();
  });
});

const AUTH_HEADER = "Authorization";

describe("Auth Token Validation", () => {
  const token = "omweiosmiomfiseiofsem";
  const auth1 = `Bearer ${token}`;
  const auth2 = `ApiKey ${token}`;
  let request1: Request;
  let request2: Request;
  let request3: Request;

  beforeAll(async () => {
    request1 = {
      get: (name: string) => {
        if (name == AUTH_HEADER) return auth1;
        return undefined;
      }
    } as unknown as Request;
    request2 = {
      get: (name: string) => {
        if (name == AUTH_HEADER) return auth2;
          return undefined;
      }
    } as unknown as Request;
    request3 = {
      get: (name: string) => {
        return undefined;
      }
    } as unknown as Request;
  });

  it("should return bearer token for valid Auth header", async () => {
    const result = getBearerToken(request1);
    expect(result).toBe(token);
  });
  it("should throw an error for bad auth token", async () => {
    expect(() => getBearerToken(request2)).toThrow();
  });
  it("should throw an error for missing auth header", async () => {
    expect(() => getBearerToken(request3)).toThrow();
  });
});

describe("APIKey Validation", () => {
  const token = "omweiosmiomfiseiofsem";
  const auth1 = `ApiKey ${token}`;
  const auth2 = `Bearer ${token}`;
  let request1: Request;
  let request2: Request;
  let request3: Request;

  beforeAll(async () => {
    request1 = {
      get: (name: string) => {
        if (name === AUTH_HEADER) return auth1;
        return undefined;
      }
    } as unknown as Request;
    request2 = {
      get: (name: string) => {
        if (name === AUTH_HEADER) return auth2;
          return undefined;
      }
    } as unknown as Request;
    request3 = {
      get: (name: string) => {
        return undefined;
      }
    } as unknown as Request;
  });

  it("should return ApiKey for valid Auth header", async () => {
    const result = getAPIKey(request1);
    expect(result).toBe(token);
  });
  it("should throw an error for bad ApiKey", async () => {
    expect(() => getAPIKey(request2)).toThrow();
  });
  it("should throw an error for missing auth header", async () => {
    expect(() => getAPIKey(request3)).toThrow();
  });
});