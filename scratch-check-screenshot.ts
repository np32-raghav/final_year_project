import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

const connectionString = "postgresql://postgres:HG%26%254dfg%2387j5hjg@localhost:5433/petshop?schema=public";
const pool = new pg.Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  const allWithScreenshots = await prisma.paymentTransaction.findMany({
    where: { screenshotUrl: { not: null } },
    select: { id: true, reference: true, screenshotUrl: true, status: true },
  });
  console.log("ALL WITH SCREENSHOTS:", JSON.stringify(allWithScreenshots, null, 2));
  await pool.end();
}
main();
