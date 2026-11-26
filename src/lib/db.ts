import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is missing. Use a Postgres connection string (Neon or Prisma Postgres works on Vercel).",
    );
  }
  if (connectionString.startsWith("file:")) {
    throw new Error(
      "This app now uses Postgres. Replace DATABASE_URL with a hosted Postgres connection string.",
    );
  }

  const pool = new Pool({ connectionString });
  return new PrismaClient({
    adapter: new PrismaPg(pool),
  });
}

// Bump this after schema fields/models are added so a hot-reloaded process does
// not keep serving a PrismaClient that was built against the old shape.
const CLIENT_GENERATION = "postgres-pg-recon-v1";

function clientHasRequiredModels(
  client: ReturnType<typeof createClient> | undefined,
): client is ReturnType<typeof createClient> {
  // Webpack HMR can keep a PrismaClient whose generation string matches but
  // whose delegates predate `prisma generate`.
  const supplier = (
    client as { supplier?: { findFirst?: unknown } } | undefined
  )?.supplier;
  const invoice = (
    client as { invoice?: { findFirst?: unknown } } | undefined
  )?.invoice;
  const posTransaction = (
    client as { posTransaction?: { findFirst?: unknown } } | undefined
  )?.posTransaction;
  return (
    typeof supplier?.findFirst === "function" &&
    typeof invoice?.findFirst === "function" &&
    typeof posTransaction?.findFirst === "function"
  );
}

// Next.js hot reloading would otherwise open a new connection on every edit.
const globalForPrisma = globalThis as unknown as {
  prisma?: ReturnType<typeof createClient>;
  prismaGeneration?: string;
};

if (
  globalForPrisma.prismaGeneration !== CLIENT_GENERATION ||
  !clientHasRequiredModels(globalForPrisma.prisma)
) {
  globalForPrisma.prisma = undefined;
  globalForPrisma.prismaGeneration = CLIENT_GENERATION;
}

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
