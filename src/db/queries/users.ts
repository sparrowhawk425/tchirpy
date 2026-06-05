import { eq } from "drizzle-orm";
import { db } from "../index.js";
import { NewUser, users, refreshTokens } from "../schema.js";

export async function createUser(user: NewUser) {
  const [result] = await db.insert(users)
    .values(user)
    .onConflictDoNothing()
    .returning();
  return result;
}

export async function updateUser(userId: string, password: string, email: string) {
  const [result] = await db.update(users)
    .set({ email: email, hashedPassword: password })
    .where(eq(users.id, userId))
    .returning();
  return result;
}

export async function deleteUsers() {
  const [result] = await db.delete(users);
  return result;
}

export async function findUserByEmail(email: string) {
  const [result] = await db.select()
    .from(users)
    .where(eq(users.email, email));
  return result;
}

export async function findUserByRefreshToken(token: string) {
  const [result] = await db.select()
    .from(users)
    .innerJoin(refreshTokens, eq(users.id, refreshTokens.userId))
    .where(eq(refreshTokens.token, token));
  return result.users;
}

export async function setUserIsChirpyRed(id: string) {
  const [result] = await db.update(users)
    .set({ isChirpyRed: true })
    .where(eq(users.id, id))
    .returning();
  return result;
}