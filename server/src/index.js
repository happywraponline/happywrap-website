import dotenv from "dotenv";

dotenv.config({ path: new URL("../.env", import.meta.url) });
dotenv.config({ path: new URL("../../.env", import.meta.url) });
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { v2 as cloudinary } from "cloudinary";
import { z } from "zod";
import { calculateOrderTotal, hasEnoughStock, workshopHasEnoughSeats } from "./domain.js";

const app = express();
const port = Number(process.env.PORT || 3001);
const prisma = new PrismaClient();
const cookieSecret = process.env.COOKIE_SECRET || "development-only-change-this-secret";
const csrfSecret = process.env.CSRF_SECRET || cookieSecret;
const sessionCookie = "happywrap_session";
const csrfCookie = "happywrap_csrf";

app.use(cors({
  origin: process.env.CLIENT_URL || "http://localhost:5173",
  credentials: true,
  methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"]
}));
app.use(express.json());
app.use(cookieParser());

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true
});

function sign(value, secret = cookieSecret) {
  return createHmac("sha256", secret).update(value).digest("base64url");
}

function createSession(user) {
  const payload = Buffer.from(JSON.stringify({
    id: user.id,
    email: user.email,
    exp: Date.now() + 1000 * 60 * 60 * 8
  })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function readSession(token) {
  if (!token || !token.includes(".")) return null;
  const [payload, signature] = token.split(".", 2);
  const expected = sign(payload);
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (actualBuffer.length !== expectedBuffer.length) return null;
  if (!timingSafeEqual(actualBuffer, expectedBuffer)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (decoded.exp <= Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

function cookieOptions(maxAge) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge
  };
}

function safeCsrfEqual(left, right) {
  if (!left || !right) return false;
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) return false;
  return timingSafeEqual(leftBuffer, rightBuffer);
}

async function requireAdmin(request, response, next) {
  const session = readSession(request.cookies?.[sessionCookie]);
  if (!session) return response.status(401).json({ error: "Please sign in." });

  const user = await prisma.adminUser.findUnique({ where: { id: session.id } });
  if (!user || !user.active) return response.status(401).json({ error: "Please sign in." });
  request.admin = user;
  next();
}

function requireCsrf(request, response, next) {
  const cookieToken = request.cookies?.[csrfCookie];
  const headerToken = request.get("x-csrf-token");
  if (!safeCsrfEqual(cookieToken, headerToken) || !headerToken) {
    return response.status(403).json({ error: "Invalid CSRF token." });
  }

  const signature = sign(headerToken, csrfSecret);
  const signedToken = `${headerToken}.${signature}`;
  if (!safeCsrfEqual(signedToken, `${headerToken}.${sign(headerToken, csrfSecret)}`)) {
    return response.status(403).json({ error: "Invalid CSRF token." });
  }
  next();
}

function setCsrf(response) {
  const token = randomBytes(32).toString("hex");
  response.cookie(csrfCookie, token, cookieOptions(1000 * 60 * 60 * 8));
  return token;
}

app.get(["/api", "/api/"], (_request, response) => {
  response.json({
    status: "ok",
    health: "/api/health",
    message: "HappyWrap API"
  });
});

app.get(["/api/health", "/api/health/"], async (_request, response) => {
  try {
    await prisma.adminUser.findFirst({ select: { id: true } });
    response.json({ status: "ok", database: "ok" });
  } catch {
    response.status(503).json({ status: "error", database: "unavailable" });
  }
});

app.get("/api/categories", async (_request, response) => {
  const categories = await prisma.category.findMany({
    where: { active: true },
    orderBy: { name: "asc" },
    include: { _count: { select: { products: { where: { active: true } } } } }
  });
  response.json({ categories });
});

app.get("/api/products", async (request, response) => {
  const categorySlug = z.string().trim().max(80).optional().parse(request.query.category);
  const category = categorySlug
    ? await prisma.category.findUnique({ where: { slug: categorySlug } })
    : null;

  if (categorySlug && !category) {
    return response.status(404).json({ error: "Category not found." });
  }

  const products = await prisma.product.findMany({
    where: {
      active: true,
      ...(category ? { categoryId: category.id } : {})
    },
    orderBy: { updatedAt: "desc" },
    include: {
      category: true,
      options: true,
      images: { orderBy: { order: "asc" } }
    }
  });
  response.json({ products });
});

app.get("/api/products/:slug", async (request, response) => {
  const parsedSlug = z.string().trim().min(1).max(160).safeParse(request.params.slug);
  if (!parsedSlug.success) return response.status(400).json({ error: "Invalid product." });

  const product = await prisma.product.findFirst({
    where: { slug: parsedSlug.data, active: true },
    include: {
      category: true,
      options: true,
      images: { orderBy: { order: "asc" } }
    }
  });
  if (!product) return response.status(404).json({ error: "Product not found." });
  response.json({ product });
});

function createOrderCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let index = 0; index < 5; index += 1) {
    suffix += alphabet[randomInt(alphabet.length)];
  }
  return `HW-${suffix}`;
}

app.post("/api/orders", async (request, response) => {
  const itemSchema = z.object({
    productId: z.string().min(1),
    quantity: z.number().int().min(1).max(99),
    options: z.record(z.string(), z.unknown()).default({})
  });
  const schema = z.object({
    name: z.string().trim().min(2).max(100),
    phone: z.string().trim().regex(/^[0-9]{10,15}$/),
    address: z.string().trim().min(5).max(500),
    pincode: z.string().trim().regex(/^[0-9]{5,6}$/),
    items: z.array(itemSchema).min(1).max(100)
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Please check the order details." });

  const productIds = [...new Set(parsed.data.items.map((item) => item.productId))];
  const products = await prisma.product.findMany({
    where: { id: { in: productIds }, active: true }
  });
  const productMap = new Map(products.map((product) => [product.id, product]));

  for (const item of parsed.data.items) {
    const product = productMap.get(item.productId);
    if (!product) return response.status(400).json({ error: "One or more products are no longer available." });
    if (!hasEnoughStock(product, item.quantity)) {
      return response.status(400).json({ error: `${product.name} has insufficient stock.` });
    }
  }

  const total = calculateOrderTotal(parsed.data.items, productMap);

  let code = createOrderCode();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const exists = await prisma.order.findUnique({ where: { code } });
    if (!exists) break;
    code = createOrderCode();
  }

  const order = await prisma.$transaction(async (transaction) => {
    return transaction.order.create({
      data: {
        code,
        name: parsed.data.name,
        phone: parsed.data.phone,
        address: parsed.data.address,
        pincode: parsed.data.pincode,
        status: "NEW",
        total,
        items: {
          create: parsed.data.items.map((item) => {
            const product = productMap.get(item.productId);
            return {
              productId: product.id,
              name: product.name,
              price: product.price,
              quantity: item.quantity,
              options: item.options
            };
          })
        }
      },
      include: { items: true }
    });
  });

  response.status(201).json({ order });
});

app.get("/api/admin/csrf", requireAdmin, (request, response) => {
  const token = setCsrf(response);
  response.json({ csrfToken: token });
});

app.post("/api/uploads/signature", (request, response) => {
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    return response.status(503).json({ error: "Photo uploads are not configured." });
  }

  const schema = z.object({
    folder: z.literal("happywrap/customer-photos")
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid upload details." });

  const timestamp = Math.floor(Date.now() / 1000);
  const params = {
    timestamp,
    folder: parsed.data.folder,
    type: "authenticated",
    allowed_formats: "jpg,png,heic,heif",
    max_file_size: "10485760"
  };
  const signature = cloudinary.utils.api_sign_request(
    params,
    process.env.CLOUDINARY_API_SECRET
  );
  response.json({
    timestamp,
    signature,
    folder: params.folder,
    type: params.type,
    allowedFormats: params.allowed_formats,
    maxFileSize: params.max_file_size,
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY
  });
});

app.post("/api/admin/login", async (request, response) => {
  const schema = z.object({
    email: z.string().trim().email().max(254),
    password: z.string().min(8).max(128)
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid login details." });

  const user = await prisma.adminUser.findUnique({
    where: { email: parsed.data.email.toLowerCase() }
  });
  if (!user || !user.active) return response.status(401).json({ error: "Invalid email or password." });

  const matches = await bcrypt.compare(parsed.data.password, user.passwordHash);
  if (!matches) return response.status(401).json({ error: "Invalid email or password." });

  const session = createSession(user);
  const csrfToken = setCsrf(response);
  response.cookie(sessionCookie, session, cookieOptions(1000 * 60 * 60 * 8));
  response.json({
    user: { id: user.id, name: user.name, email: user.email },
    csrfToken
  });
});

app.post("/api/admin/logout", requireAdmin, requireCsrf, (_request, response) => {
  response.clearCookie(sessionCookie, { path: "/" });
  response.clearCookie(csrfCookie, { path: "/" });
  response.status(204).end();
});

app.get("/api/admin/me", requireAdmin, (request, response) => {
  response.json({
    user: {
      id: request.admin.id,
      name: request.admin.name,
      email: request.admin.email
    }
  });
});

app.get("/api/admin/categories", requireAdmin, async (_request, response) => {
  const categories = await prisma.category.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { products: true } } }
  });
  response.json({ categories });
});

const categorySchema = z.object({
  name: z.string().trim().min(1).max(80),
  slug: z.string().trim().min(1).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  active: z.boolean().optional().default(true)
});

app.post("/api/admin/categories", requireAdmin, requireCsrf, async (request, response) => {
  const parsed = categorySchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid category details." });
  try {
    const category = await prisma.category.create({ data: parsed.data });
    response.status(201).json({ category });
  } catch {
    response.status(409).json({ error: "A category with that slug already exists." });
  }
});

app.get("/api/admin/products", requireAdmin, async (_request, response) => {
  const products = await prisma.product.findMany({
    orderBy: { updatedAt: "desc" },
    include: { category: true, options: true, images: { orderBy: { order: "asc" } } }
  });
  response.json({ products });
});

const productSchema = z.object({
  name: z.string().trim().min(1).max(160),
  slug: z.string().trim().min(1).max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  description: z.string().trim().max(5000).default(""),
  price: z.number().int().min(0),
  stockMode: z.enum(["IN_STOCK", "MADE_TO_ORDER"]).default("MADE_TO_ORDER"),
  stock: z.number().int().min(0).default(0),
  needsPhoto: z.boolean().default(false),
  active: z.boolean().default(true),
  categoryId: z.string().min(1)
});

app.post("/api/admin/products", requireAdmin, requireCsrf, async (request, response) => {
  const parsed = productSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid product details." });
  try {
    const product = await prisma.product.create({
      data: parsed.data,
      include: { category: true, options: true, images: true }
    });
    response.status(201).json({ product });
  } catch {
    response.status(409).json({ error: "A product with that slug already exists." });
  }
});

app.patch("/api/admin/products/:id", requireAdmin, requireCsrf, async (request, response) => {
  const parsed = productSchema.partial().safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid product details." });
  try {
    const product = await prisma.product.update({
      where: { id: request.params.id },
      data: parsed.data,
      include: { category: true, options: true, images: true }
    });
    response.json({ product });
  } catch {
    response.status(404).json({ error: "Product not found." });
  }
});

app.delete("/api/admin/products/:id", requireAdmin, requireCsrf, async (request, response) => {
  try {
    await prisma.product.delete({ where: { id: request.params.id } });
    response.status(204).end();
  } catch {
    response.status(404).json({ error: "Product not found." });
  }
});

app.post("/api/admin/products/:id/images", requireAdmin, requireCsrf, async (request, response) => {
  const schema = z.object({
    publicId: z.string().trim().min(1).max(255),
    order: z.number().int().min(0).default(0)
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid image details." });

  try {
    const image = await prisma.productImage.create({
      data: { productId: request.params.id, ...parsed.data }
    });
    response.status(201).json({ image });
  } catch {
    response.status(404).json({ error: "Product not found." });
  }
});

app.delete("/api/admin/products/:id/images/:imageId", requireAdmin, requireCsrf, async (request, response) => {
  const image = await prisma.productImage.findFirst({
    where: { id: request.params.imageId, productId: request.params.id }
  });
  if (!image) return response.status(404).json({ error: "Image not found." });

  if (process.env.CLOUDINARY_API_SECRET) {
    await cloudinary.uploader.destroy(image.publicId);
  }
  await prisma.productImage.delete({ where: { id: image.id } });
  response.status(204).end();
});

app.post("/api/admin/upload/signature", requireAdmin, requireCsrf, (request, response) => {
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    return response.status(503).json({ error: "Cloudinary is not configured." });
  }

  const schema = z.object({ folder: z.string().trim().max(160).default("happywrap/products") });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid upload details." });

  const timestamp = Math.floor(Date.now() / 1000);
  const signature = cloudinary.utils.api_sign_request(
    {
      timestamp,
      folder: parsed.data.folder,
      allowed_formats: "jpg,png",
      max_file_size: "10485760"
    },
    process.env.CLOUDINARY_API_SECRET
  );
  response.json({
    timestamp,
    signature,
    folder: parsed.data.folder,
    allowedFormats: "jpg,png",
    maxFileSize: "10485760",
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY
  });
});

app.get("/api/admin/orders", requireAdmin, async (request, response) => {
  const search = z.string().trim().max(100).optional().parse(request.query.search);
  const orders = await prisma.order.findMany({
    where: search ? {
      OR: [
        { code: { contains: search, mode: "insensitive" } },
        { phone: { contains: search } }
      ]
    } : undefined,
    orderBy: { createdAt: "desc" },
    include: {
      items: {
        include: { uploads: true }
      }
    }
  });

  const data = orders.map((order) => ({
    ...order,
    items: order.items.map((item) => ({
      ...item,
      uploads: item.uploads.map((upload) => ({
        ...upload,
        downloadUrl: process.env.CLOUDINARY_CLOUD_NAME
          ? cloudinary.url(upload.publicId, {
              secure: true,
              sign_url: true,
              type: "authenticated",
              flags: "attachment",
              format: "jpg"
            })
          : null
      }))
    }))
  }));
  response.json({ orders: data });
});

app.patch("/api/admin/orders/:id/status", requireAdmin, requireCsrf, async (request, response) => {
  const schema = z.object({
    status: z.enum(["NEW", "CONFIRMED", "IN_PRODUCTION", "SHIPPED", "DELIVERED", "CANCELLED"])
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid order status." });

  try {
    const order = await prisma.order.update({
      where: { id: request.params.id },
      data: {
        status: parsed.data.status,
        ...(parsed.data.status === "DELIVERED" ? { deliveredAt: new Date() } : {}),
        ...(parsed.data.status === "CANCELLED" ? { cancelledAt: new Date() } : {})
      }
    });
    if (parsed.data.status === "DELIVERED" || parsed.data.status === "CANCELLED") {
      await prisma.upload.updateMany({
        where: { orderItem: { orderId: order.id } },
        data: { deleteAfterAt: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000) }
      });
    }
    response.json({ order });
  } catch {
    response.status(404).json({ error: "Order not found." });
  }
});

app.get("/api/workshops", async (_request, response) => {
  const workshops = await prisma.workshop.findMany({
    where: { active: true, date: { gte: new Date() } },
    orderBy: { date: "asc" }
  });
  response.json({ workshops });
});

app.post("/api/enquiries", async (request, response) => {
  const eventSchema = z.object({
    type: z.literal("EVENT"),
    name: z.string().trim().min(2).max(100),
    phone: z.string().trim().regex(/^[0-9]{10,15}$/),
    eventType: z.string().trim().min(2).max(100),
    date: z.string().trim().min(1).max(30),
    city: z.string().trim().min(2).max(100),
    expectedGuests: z.number().int().min(1).max(100000),
    message: z.string().trim().max(2000).default("")
  });
  const workshopSchema = z.object({
    type: z.literal("WORKSHOP"),
    workshopId: z.string().min(1),
    name: z.string().trim().min(2).max(100),
    phone: z.string().trim().regex(/^[0-9]{10,15}$/),
    seats: z.number().int().min(1).max(100),
    message: z.string().trim().max(2000).default("")
  });
  const parsed = z.discriminatedUnion("type", [eventSchema, workshopSchema]).safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Please check the booking details." });

  if (parsed.data.type === "WORKSHOP") {
    const workshop = await prisma.workshop.findFirst({
      where: { id: parsed.data.workshopId, active: true }
    });
    if (!workshop) return response.status(404).json({ error: "Workshop not found." });
  }

  const details = parsed.data.type === "EVENT"
    ? {
        name: parsed.data.name,
        phone: parsed.data.phone,
        eventType: parsed.data.eventType,
        date: parsed.data.date,
        city: parsed.data.city,
        expectedGuests: parsed.data.expectedGuests,
        message: parsed.data.message
      }
    : {
        name: parsed.data.name,
        phone: parsed.data.phone,
        seats: parsed.data.seats,
        message: parsed.data.message
      };

  const enquiry = await prisma.enquiry.create({
    data: {
      type: parsed.data.type,
      workshopId: parsed.data.type === "WORKSHOP" ? parsed.data.workshopId : null,
      seats: parsed.data.type === "WORKSHOP" ? parsed.data.seats : 0,
      details
    }
  });
  response.status(201).json({ enquiry });
});

app.get("/api/admin/enquiries", requireAdmin, async (_request, response) => {
  const enquiries = await prisma.enquiry.findMany({
    orderBy: { createdAt: "desc" },
    include: { workshop: true }
  });
  response.json({ enquiries });
});

app.patch("/api/admin/enquiries/:id", requireAdmin, requireCsrf, async (request, response) => {
  const schema = z.object({
    status: z.enum(["NEW", "CONFIRMED", "CANCELLED"]),
    notes: z.string().max(5000).optional()
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid enquiry details." });

  const existing = await prisma.enquiry.findUnique({
    where: { id: request.params.id },
    include: { workshop: true }
  });
  if (!existing) return response.status(404).json({ error: "Enquiry not found." });

  if (parsed.data.status === "CONFIRMED" && existing.type === "WORKSHOP" && existing.workshopId) {
    const workshop = existing.workshop;
    const confirmed = await prisma.enquiry.aggregate({
      where: {
        workshopId: workshop.id,
        type: "WORKSHOP",
        status: "CONFIRMED",
        id: { not: existing.id }
      },
      _sum: { seats: true }
    });
    const seatsAlreadyConfirmed = confirmed._sum.seats || 0;
    if (!workshopHasEnoughSeats(workshop.seats, seatsAlreadyConfirmed, existing.seats)) {
      return response.status(409).json({ error: "Confirming this enquiry would exceed the workshop seats." });
    }
  }

  const enquiry = await prisma.enquiry.update({
    where: { id: existing.id },
    data: {
      status: parsed.data.status,
      notes: parsed.data.notes ?? existing.notes,
      confirmedAt: parsed.data.status === "CONFIRMED" ? new Date() : existing.confirmedAt
    }
  });
  response.json({ enquiry });
});

app.get("/api/admin/workshops", requireAdmin, async (_request, response) => {
  const workshops = await prisma.workshop.findMany({
    orderBy: { date: "asc" }
  });
  response.json({ workshops });
});

app.post("/api/admin/workshops", requireAdmin, requireCsrf, async (request, response) => {
  const schema = z.object({
    date: z.string().datetime(),
    venue: z.string().trim().min(2).max(200),
    seats: z.number().int().min(1).max(100000),
    price: z.number().int().min(0),
    active: z.boolean().default(true)
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid workshop details." });
  const workshop = await prisma.workshop.create({
    data: {
      date: new Date(parsed.data.date),
      venue: parsed.data.venue,
      seats: parsed.data.seats,
      price: parsed.data.price,
      active: parsed.data.active
    }
  });
  response.status(201).json({ workshop });
});

app.post("/api/uploads/register", async (request, response) => {
  const schema = z.object({
    publicId: z.string().trim().min(1).max(255)
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid uploaded photo." });

  const upload = await prisma.upload.create({
    data: {
      publicId: parsed.data.publicId,
      deleteAfterAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    }
  });
  response.status(201).json({ uploadId: upload.id });
});

app.post("/api/admin/photos/expired/cleanup", requireAdmin, requireCsrf, async (_request, response) => {
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_SECRET) {
    return response.status(503).json({ error: "Cloudinary is not configured." });
  }

  const expired = await prisma.upload.findMany({
    where: { deleteAfterAt: { lte: new Date() } },
    select: { id: true, publicId: true }
  });

  if (expired.length > 0) {
    await cloudinary.api.delete_resources(
      expired.map((upload) => upload.publicId),
      { type: "authenticated", invalidate: true }
    );
    await prisma.upload.deleteMany({
      where: { id: { in: expired.map((upload) => upload.id) } }
    });
  }

  response.json({ deleted: expired.length });
});

if (!process.env.VERCEL) {
  app.listen(port, () => {
    console.log(`HappyWrap server listening on http://localhost:${port}`);
  });
}

export default app;
