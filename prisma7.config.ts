import "dotenv/config";
import { defineConfig } from "prisma/config";

// Prisma CLI (migrate / db push / seed) should use the direct (unpooled)
// Neon URL when available. The app itself uses the pooled DATABASE_URL.
const url =
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.POSTGRES_URL_NON_POOLING ||
  process.env.DATABASE_URL;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url,
  },
});
