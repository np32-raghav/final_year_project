import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { compare } from "bcryptjs";

const connectionString =
  process.env.DATABASE_URL ||
  "postgresql://postgres:yoyo21@localhost:5432/petshop_1?schema=public";

async function main() {
  const pool = new pg.Pool({ connectionString });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        password: true,
      },
    });

    console.log("Users found:", users.length);

    for (const u of users) {
      const matchesAdmin123 = await compare("admin123", u.password);
      const matchesManager123 = await compare("manager123", u.password);
      const matchesCashier123 = await compare("cashier123", u.password);
      console.log({
        email: u.email,
        role: u.role,
        isActive: u.isActive,
        matchesAdmin123,
        matchesManager123,
        matchesCashier123,
        hashPrefix: u.password?.slice(0, 30),
      });
    }

    const admin = await prisma.user.findUnique({
      where: { email: "admin@petshop.com" },
    });
    console.log("admin@petshop.com exists:", !!admin);
  } catch (e) {
    console.error("DB ERROR:", e);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main();
