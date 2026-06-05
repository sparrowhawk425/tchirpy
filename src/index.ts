import express from "express";
import { Request, Response, NextFunction } from "express";
import { config } from "./config.js";

import postgres from "postgres";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { drizzle } from "drizzle-orm/postgres-js";

const migrationClient = postgres(config.db.url, { max: 1 });
(async function() { await migrate(drizzle(migrationClient), config.db.migrationConfig) })();

import { createUser, deleteUsers, findUserByEmail, findUserByRefreshToken, setUserIsChirpyRed, updateUser } from "./db/queries/users.js";
import { createChirp, deleteChirp, getChirp, getChirps } from "./db/queries/chirps.js";
import { checkPasswordHash, getAPIKey, getBearerToken, hashPassword, makeJWT, makeRefreshToken, validateJWT } from "./auth.js";
import { createRefreshToken, getRefreshToken, revokeRefreshToken } from "./db/queries/refreshTokens.js";

const app = express();
const PORT = 8080;

class BadRequestError extends Error {
  status: number;
  constructor(message: string) {
    super(message);
    this.status = 400;
  }
}

class NotAuthorizedError extends Error {
  status: number;
  constructor(message: string) {
    super(message);
    this.status = 401;
  }
}

class ForbiddenError extends Error {
  status: number;
  constructor(message: string) {
    super(message);
    this.status = 403;
  }
}

class NotFoundError extends Error {
  status: number;
  constructor(message: string) {
    super(message);
    this.status = 404;
  }
}

const middlewareLogResponses = (req: Request, res: Response, next: NextFunction) => {
  res.on("finish", () => {
    const status = res.statusCode;
    if (status != 200) {
      console.log(`[NON-OK] ${req.method} ${req.url} - Status: ${status}`);
    }
  });
  next();
};

const middlewareMetricsInc = (req: Request, res: Response, next: NextFunction) => {
  config.api.fileserverHits++;
  next();
};

const handlerReadiness = (req: Request, res: Response) => {
  res.set("Content-Type", "text/plain");
  res.send("200 OK");
};

const handlerMetrics = (req: Request, res: Response) => {
  res.set("Content-Type", "text/html; charset=utf-8");
  res.send(`<html>
  <body>
    <h1>Welcome, Chirpy Admin</h1>
    <p>Chirpy has been visited ${config.api.fileserverHits} times!</p>
  </body>
</html>`);
};

const handlerReset = (req: Request, res: Response) => {
  if (config.api.platform !== "dev") {
    throw new ForbiddenError("Reset only permitted in dev environment")
  }
  config.api.fileserverHits = 0;
  deleteUsers();
  res.set("Content-Type", "text/plain");
  res.send("Reset Successful");
};

type ChirpRequest = {
  body: string;
}

type ChirpError = {
  error: string;
}

type Chirp = {
  id: string;
  createdAt: Date;
  updatedAt: Date;
  body: string;
  userId: string;
}

const cleanChirp = (text: string): string => {
  const BAD_WORD = "****";
  const curses = ["kerfuffle", "sharbert", "fornax"];
  const words = text.split(" ");
  for (let i = 0; i < words.length; i++) {
    if (curses.includes(words[i].toLowerCase())) {
      words[i] = BAD_WORD;
    }
  }
  return words.join(" ");
};

const handlerCreateChirp = async (req: Request, res: Response) => {
  let userId: string;
  try {
    const token = getBearerToken(req);
    userId = validateJWT(token, config.api.secret);
  } catch(err) {
    console.log(err);
    throw new NotAuthorizedError("User is not authorized to perform this operation");
  }
  const chirp: ChirpRequest = req.body;

  if (chirp.body.length > 140) {
    throw new BadRequestError("Chirp is too long. Max length is 140");
  }
  
  const newChirp: Chirp = await createChirp({
    body: cleanChirp(chirp.body),
    userId: userId
  });

  res.status(201).send(JSON.stringify(newChirp));
};

type SortOrder = "asc" | "desc";

const handlerGetChirps = async (req: Request, res: Response) => {
  let authorId = "";
  const authorIdQuery = req.query.authorId;
  if (typeof authorIdQuery === "string") {
    authorId = authorIdQuery;
  }
  let sortOrder: SortOrder = "asc";
  const sortOrderQuery = req.query.sort;
  if (typeof sortOrderQuery === "string") {
    if (sortOrderQuery !== "asc" && sortOrderQuery !== "desc") {
      throw new BadRequestError("invalid sort parameter");
    }
    sortOrder = sortOrderQuery;
  }
  const chirps = await getChirps(authorId);
  const cmpChirps = (c1: Chirp, c2: Chirp) => {
    if (sortOrder === "asc") {
      if (c1.createdAt < c2.createdAt) {
        return -1;
      } else if (c1.createdAt > c2.createdAt) {
        return 1;
      }
    } else {
      if (c1.createdAt > c2.createdAt) {
        return -1;
      } else if (c1.createdAt < c2.createdAt) {
        return 1;
      }
    }
    return 0;
  };
  chirps.sort(cmpChirps);
  res.send(JSON.stringify(chirps));
};

const handlerGetChirp = async (req: Request, res: Response) => {
  const id = req.params.chirpId as string;
  const chirp = await getChirp(id);
  if (!chirp) {
    throw new NotFoundError(`Chirp with ID ${id} not found`);
  }
  res.send(JSON.stringify(chirp));
};

const handlerDeleteChirp = async (req: Request, res: Response) => {
  let userId: string;
  try {
    const token = getBearerToken(req);
    userId = validateJWT(token, config.api.secret);
  } catch(err) {
    throw new NotAuthorizedError("User is not authorized to perform this operation");
  }

  const id = req.params.chirpId as string;
  const chirp = await getChirp(id);
  if (!chirp) {
    throw new NotFoundError("Chirp not found");
  }

  if (userId !== chirp.userId) {
    throw new ForbiddenError("User does not have permission to perform this operation");
  }
  await deleteChirp(id);
  res.sendStatus(204);
};

type UserRequest = {
  password: string;
  email: string;
}

type DbUser = {
  id: string;
  email: string;
  createdAt: Date;
  updatedAt: Date;
  hashedPassword: string;
  isChirpyRed: boolean;
}

type User = Omit<DbUser, "hashedPassword">;
type UserLogin = User & {
  token: string;
  refreshToken: string;
}

const handlerCreateUser = async (req: Request, res: Response) => {
  const userReq: UserRequest = req.body;
  const hashedPassword = await hashPassword(userReq.password);
  const newUser: User = await createUser({
    hashedPassword: hashedPassword,
    email: userReq.email
  });

  res.status(201).send(JSON.stringify(newUser));
};

const handlerUpdateUser = async (req: Request, res: Response) => {
  const userReq: UserRequest = req.body;
  try {
    const token = getBearerToken(req);
    const userId = validateJWT(token, config.api.secret);
    const hashedPassword = await hashPassword(userReq.password);
    const user: User = await updateUser(userId, hashedPassword, userReq.email);
    res.send(JSON.stringify(user));
  } catch(err) {
    throw new NotAuthorizedError("User is not authorized to perform this operation");
  }
};

const hour = 3600;

const handlerLoginUser = async (req: Request, res: Response) => {
  const userReq: UserRequest = req.body;

  try {
    const dbUser: DbUser = await findUserByEmail(userReq.email);
    if (await checkPasswordHash(userReq.password, dbUser.hashedPassword)) {
      const user: User = dbUser;
      const refreshToken = makeRefreshToken();
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 60);
      await createRefreshToken({
        token: refreshToken,
        userId: user.id,
        expiresAt: expiresAt
      });
      const loginUser: UserLogin = {
        ...user,
        token: makeJWT(user.id, hour, config.api.secret),
        refreshToken: refreshToken
      };
      res.send(JSON.stringify(loginUser))
    } else {
      throw new Error("bad password");
    }
  } catch (err) {
    console.log(err);
    throw new NotAuthorizedError("Incorrect email or password");
  }
}

const handlerRefreshLogin = async (req: Request, res: Response) => {
  try {
    const token = getBearerToken(req);
    const refreshToken = await getRefreshToken(token);
    if (!refreshToken) {
      throw new Error("Refresh token not found");
    }
    if (refreshToken.revokedAt) {
      throw new Error("Refresh token is revoked");
    }
    if (new Date() > refreshToken.expiresAt) {
      throw new Error("Refresh token has expired");
    }
    const user = await findUserByRefreshToken(token);
    res.send(JSON.stringify({
      token: makeJWT(user.id, hour, config.api.secret)
    }));
  } catch(err) {
    throw new NotAuthorizedError("Invalid refresh token");
  }
}

const handlerRevokeRefreshToken = async (req: Request, res: Response) => {
  try {
    const token = getBearerToken(req);
    await revokeRefreshToken(token);
    res.sendStatus(204);
  } catch(err) {
    throw new NotAuthorizedError("Invalid refresh token");
  }
}

type PolkaWebhook = {
  event: string;
  data: {
    userId: string;
  };
}

const USER_UPGRADED = "user.upgraded";

const handlerChirpyRedWebhook = async (req: Request, res: Response) => {

  try {
    const apiKey = getAPIKey(req);
    if (apiKey !== config.api.polkaKey) {
      throw new Error("API Key doesn't match");
    }
  } catch(err) {
    throw new NotAuthorizedError("Invalid API Key");
  }

  const webhook: PolkaWebhook = req.body;
  if (webhook.event != USER_UPGRADED) {
    res.sendStatus(204);
    return;
  }
  const user = await setUserIsChirpyRed(webhook.data.userId);
  if (!user) {
    throw new NotFoundError("User was not found");
  }
  res.sendStatus(204);
}

const errorHandler = (err: Error, req: Request, res: Response, next: NextFunction) => {
  console.error(err.message);
  let status = 500;
  const chirpErr: ChirpError = {
    error: "Something went wrong on our end"
  };
  if (err instanceof BadRequestError) {
    status = err.status;
    chirpErr.error = err.message;
  } else if (err instanceof NotAuthorizedError) {
    status = err.status;
    chirpErr.error = err.message;
  } else if (err instanceof ForbiddenError) {
    status = err.status;
    chirpErr.error = err.message;
  } else if (err instanceof NotFoundError) {
    status = err.status;
    chirpErr.error = err.message;
  }
  res.status(status).send(JSON.stringify(chirpErr));
}

app.use(middlewareLogResponses, express.json());
app.use("/app", middlewareMetricsInc, express.static("./src/app"));

app.get("/api/healthz", handlerReadiness);

app.post("/api/users", handlerCreateUser);
app.put("/api/users", handlerUpdateUser);

app.post("/api/login", handlerLoginUser);
app.post("/api/refresh", handlerRefreshLogin);
app.post("/api/revoke", handlerRevokeRefreshToken);

app.post("/api/chirps", handlerCreateChirp);
app.get("/api/chirps", handlerGetChirps);
app.get("/api/chirps/:chirpId", handlerGetChirp);
app.delete("/api/chirps/:chirpId", handlerDeleteChirp);

app.post("/api/polka/webhooks", handlerChirpyRedWebhook);

app.get("/admin/metrics", handlerMetrics);
app.post("/admin/reset", handlerReset);

app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`Server is running at http://localhost:${PORT}`);
});
