import prisma from "../src/lib/prisma";
async function main() {
  const products = await prisma.product.findMany({ select: { id: true, name: true, image: true } });
  for (const p of products) console.log(p.image, "-", p.name);
}
main().finally(() => prisma.$disconnect());
