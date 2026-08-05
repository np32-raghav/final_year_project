import { PrismaClient, UserRole } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { hash } from "bcryptjs";

const connectionString =
  process.env.DATABASE_URL ||
  "postgresql://postgres:yoyo21@localhost:5432/petshop_1?schema=public";

async function main() {
  const pool = new pg.Pool({ connectionString });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  try {
    const email = "admin@petshop.com";
    const password = "admin123";
    const passwordHash = await hash(password, 12);

    const existing = await prisma.user.findUnique({ where: { email } });

    if (existing) {
      const updated = await prisma.user.update({
        where: { email },
        data: {
          password: passwordHash,
          role: UserRole.ADMIN,
          isActive: true,
          name: existing.name || "Admin User",
        },
      });
      console.log("Updated existing admin user:", {
        id: updated.id,
        email: updated.email,
        role: updated.role,
        isActive: updated.isActive,
      });
    } else {
      const created = await prisma.user.create({
        data: {
          email,
          name: "Admin User",
          password: passwordHash,
          role: UserRole.ADMIN,
          isActive: true,
        },
      });
      console.log("Created admin user:", {
        id: created.id,
        email: created.email,
        role: created.role,
        isActive: created.isActive,
      });
    }

    console.log("\nLogin with:");
    console.log(`  Email: ${email}`);
    console.log(`  Password: ${password}`);
  } catch (e) {
    console.error("Failed to fix admin user:", e);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main();
