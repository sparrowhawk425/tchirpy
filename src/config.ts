import type { MigrationConfig } from "drizzle-orm/migrator";

process.loadEnvFile(".env");

const migrationConfig: MigrationConfig = {
  migrationsFolder: "./src/db/gen",
};

type DBConfig = {
  url: string;
  migrationConfig: MigrationConfig;
};

type APIConfig = {
  fileserverHits: number;
  platform: string;
  secret: string;
  polkaKey: string;
};

const envOrThrow = (key: string): string => {
  if (!process.env[key]) {
    throw new Error("Environment variable is not set");
  }
  return process.env[key];
}

const apiConfig: APIConfig = {
  fileserverHits: 0,
  platform: envOrThrow("PLATFORM"),
  secret: envOrThrow("SECRET"),
  polkaKey: envOrThrow("POLKA_KEY")
}

const dbConfig: DBConfig = {
  url: envOrThrow("DB_URL"),
  migrationConfig: migrationConfig
}

export const config = {
  api: apiConfig,
  db: dbConfig
};
