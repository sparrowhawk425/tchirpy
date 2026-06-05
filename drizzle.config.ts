import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "src/db",
  out: "src/db/gen",
  dialect: "postgresql",
  dbCredentials: {
    url: "postgres://postgres:postgres@localhost:5432/chirpy?sslmode=disable",
  },
});