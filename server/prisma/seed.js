import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const categories = [
    ["Fridge Magnets", "fridge-magnets", 1, "CART"],
    ["Personalised Gifts", "personalised-gifts", 2, "WHATSAPP"],
    ["3D Printed Gifts", "3d-printed-gifts", 3, "WHATSAPP"],
    ["Machines & Materials", "machines-and-materials", 4, "CART"]
  ];

  for (const [name, slug, sortOrder, orderMode] of categories) {
    await prisma.category.upsert({
      where: { slug },
      update: { name, sortOrder, orderMode, active: true },
      create: { name, slug, sortOrder, orderMode, active: true }
    });
  }

  for (const size of ["SQUARE_50", "RECTANGLE_63_89"]) {
    for (const [index, pieces] of [2, 4, 6, 8, 10, 15].entries()) {
      await prisma.magnetBundle.upsert({
        where: { size_pieces: { size, pieces } },
        update: {},
        create: {
          size,
          pieces,
          price: 0,
          shippingFee: 0,
          active: false,
          order: index
        }
      });
    }
  }

  await prisma.eventSettings.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      advancePercent: 90,
      travelFee: 0,
      baseCity: "",
      extraPiecePrice: 0,
      eventTypes: [],
      faq: [],
      blockedDates: []
    }
  });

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
