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

  const eventPackages = [
    {
      size: "SQUARE_50",
      label: "Square Fridge Magnet",
      tiers: [
        ["Snap Mini", 100, 100, 10000],
        ["Snap Classic", 101, 250, 9500],
        ["Snap Grande", 251, 500, 9000],
        ["Snap Signature", 501, null, 8500]
      ],
      extra: 8500
    },
    {
      size: "RECTANGLE_63_89",
      label: "Rectangle Fridge Magnet",
      tiers: [
        ["Snap Mini", 100, 100, 13000],
        ["Snap Classic", 101, 250, 12500],
        ["Snap Grande", 251, 500, 12000],
        ["Snap Signature", 501, null, 11000]
      ],
      extra: 11000
    }
  ];

  for (const [index, packageData] of eventPackages.entries()) {
    const eventPackage = await prisma.eventPackage.upsert({
      where: { settingsId_size: { settingsId: "default", size: packageData.size } },
      update: {},
      create: {
        settingsId: "default",
        size: packageData.size,
        label: packageData.label,
        active: true,
        order: index
      }
    });
    for (const [tierIndex, [label, minPieces, maxPieces, pricePerPiece]] of packageData.tiers.entries()) {
      await prisma.eventTier.deleteMany({ where: { packageId: eventPackage.id, label } });
      await prisma.eventTier.create({
        data: {
          packageId: eventPackage.id,
          label,
          minPieces,
          maxPieces,
          pricePerPiece,
          active: true
        }
      });
    }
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
