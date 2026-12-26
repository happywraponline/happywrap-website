import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const categories = [
    ["Fridge Magnets", "fridge-magnets"],
    ["Personalised Gifts", "personalised-gifts"],
    ["3D Printed Gifts", "3d-printed-gifts"],
    ["Machines & Materials", "machines-and-materials"]
  ];

  for (const [name, slug] of categories) {
    await prisma.category.upsert({
      where: { slug },
      update: { name, active: true },
      create: { name, slug, active: true }
    });
  }

  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME || "HappyWrap Admin";

  if (email && password) {
    const passwordHash = await bcrypt.hash(password, 12);
    await prisma.adminUser.upsert({
      where: { email: email.toLowerCase() },
      update: { name, passwordHash, active: true },
      create: {
        email: email.toLowerCase(),
        name,
        passwordHash,
        active: true
      }
    });
  } else {
    console.warn("ADMIN_EMAIL and ADMIN_PASSWORD are not set; skipping admin seed.");
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
