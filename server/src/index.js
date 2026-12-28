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
import Razorpay from "razorpay";
import { createClient } from "@supabase/supabase-js";
import {
  calculateOrderTotal,
  hasEnoughStock,
  isPaymentAlreadyProcessed,
  verifyRazorpaySignature,
  verifyWebhookSignature,
  workshopHasEnoughSeats
} from "./domain.js";

const app = express();
const port = Number(process.env.PORT || 3001);
const prisma = new PrismaClient();
const cookieSecret = process.env.COOKIE_SECRET || "development-only-change-this-secret";
const csrfSecret = process.env.CSRF_SECRET || cookieSecret;
const sessionCookie = "happywrap_session";
const csrfCookie = "happywrap_csrf";
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;

async function getCustomerFromRequest(request, accessToken) {
  if (!supabaseUrl || !supabaseAnonKey) return null;
  const authorization = request.get("authorization");
  const token = accessToken || (authorization?.startsWith("Bearer ")
    ? authorization.slice(7)
    : null);
  if (!token) return null;
  const supabase = createClient(supabaseUrl, supabaseAnonKey);
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}

app.use(cors({
  origin: process.env.CLIENT_URL || "http://localhost:5173",
  credentials: true,
  methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"]
}));

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true
});

async function markOrderPaid(orderId, razorpayPaymentId) {
  return prisma.$transaction(async (transaction) => {
    const order = await transaction.order.findUnique({
      where: { id: orderId },
      include: { items: true }
    });
    if (!order) throw new Error("ORDER_NOT_FOUND");
    if (isPaymentAlreadyProcessed(order)) {
      await transaction.order.update({
        where: { id: order.id },
        data: {
          paymentStatus: "PAID",
          razorpayPaymentId,
          stockReduced: true
        }
      });
      return order;
    }

    for (const item of order.items) {
      if (item.variantId) {
        const updated = await transaction.productVariant.updateMany({
          where: { id: item.variantId, stock: { gte: item.quantity } },
          data: { stock: { decrement: item.quantity } }
        });
        if (updated.count !== 1) {
          await transaction.order.update({
            where: { id: order.id },
            data: { paymentStatus: "NEEDS_ATTENTION", razorpayPaymentId }
          });
          return order;
        }
      } else if (item.productId) {
        const product = await transaction.product.findUnique({ where: { id: item.productId } });
        if (product?.stockMode === "IN_STOCK") {
          const updated = await transaction.product.updateMany({
            where: { id: item.productId, stock: { gte: item.quantity } },
            data: { stock: { decrement: item.quantity } }
          });
          if (updated.count !== 1) {
            await transaction.order.update({
              where: { id: order.id },
              data: { paymentStatus: "NEEDS_ATTENTION", razorpayPaymentId }
            });
            return order;
          }
        }
      }
    }

    return transaction.order.update({
      where: { id: order.id },
      data: {
        paymentStatus: "PAID",
        razorpayPaymentId,
        stockReduced: true
      }
    });
  });
}

app.post("/api/payments/webhook", express.raw({ type: "application/json" }), async (request, response) => {
  const signature = request.get("x-razorpay-signature");
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!signature || !secret) return response.status(400).json({ error: "Webhook verification unavailable." });

  const rawBody = Buffer.isBuffer(request.body) ? request.body : Buffer.from(request.body || "");
  if (!verifyWebhookSignature(rawBody, signature, secret)) {
    return response.status(400).json({ error: "Invalid webhook signature." });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return response.status(400).json({ error: "Invalid webhook payload." });
  }
  if (payload.event !== "payment.captured") return response.status(200).json({ received: true });

  const payment = payload.payload?.payment?.entity;
  if (!payment) return response.status(400).json({ error: "Missing payment data." });

  const order = await prisma.order.findUnique({
    where: { razorpayOrderId: payment.order_id },
    include: { items: true }
  });
  if (!order) {
    const booking = await prisma.booking.findUnique({
      where: { razorpayOrderId: payment.order_id }
    });
    if (!booking) return response.status(404).json({ error: "Order or booking not found." });
    if (payment.amount !== booking.advance) {
      await prisma.booking.update({
        where: { id: booking.id },
        data: { paymentStatus: "NEEDS_ATTENTION", bookingStatus: "NEEDS_ATTENTION", razorpayPaymentId: payment.id }
      });
    } else {
      await prisma.booking.update({
        where: { id: booking.id },
        data: { paymentStatus: "PAID", bookingStatus: "PAID", holdExpiresAt: new Date(0), razorpayPaymentId: payment.id }
      });
    }
    return response.status(200).json({ received: true });
  }
  if (payment.amount !== order.total) {
    await prisma.order.update({
      where: { id: order.id },
      data: { paymentStatus: "NEEDS_ATTENTION", razorpayPaymentId: payment.id }
    });
    return response.status(200).json({ status: "needs_attention" });
  }

  await markOrderPaid(order.id, payment.id);
  response.status(200).json({ received: true });
});

app.use(express.json());
app.use(cookieParser());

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

function slugify(value) {
  return String(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g,"")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g,"-")
    .replace(/^-+|-+$/g,"")
    .slice(0,150) || "item";
}

async function generateUniqueSlug(model, name, excludeId) {
  const base = slugify(name);
  let candidate = base;
  let suffix = 2;
  while (await model.findFirst({
    where: {
      slug: candidate,
      ...(excludeId ? { id: { not: excludeId } } : {})
    },
    select: { id: true }
  })) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

async function takeDatabaseRateSlot(request, action, limit, windowMs) {
  const forwarded = request.get("x-forwarded-for");
  const ip = forwarded ? forwarded.split(",")[0].trim() : request.ip || "unknown";
  const key = `${action}:${ip}`;
  const now = new Date();

  return prisma.$transaction(async (transaction) => {
    const existing = await transaction.apiRateLimit.findUnique({
      where: { key_action: { key, action } }
    });

    if (!existing || existing.windowStart.getTime() + windowMs <= now.getTime()) {
      await transaction.apiRateLimit.upsert({
        where: { key_action: { key, action } },
        update: { windowStart: now, count: 1 },
        create: { key, action, windowStart: now, count: 1 }
      });
      return true;
    }

    if (existing.count >= limit) return false;

    await transaction.apiRateLimit.update({
      where: { id: existing.id },
      data: { count: { increment: 1 } }
    });
    return true;
  });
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

app.get("/api/account/me", async (request, response) => {
  const customer = await getCustomerFromRequest(request);
  if (!customer) return response.status(401).json({ error: "Please sign in." });
  response.json({
    user: {
      id: customer.id,
      email: customer.email,
      name: customer.user_metadata?.full_name || customer.user_metadata?.name || customer.email
    }
  });
});

app.get("/api/account/orders", async (request, response) => {
  const customer = await getCustomerFromRequest(request);
  if (!customer) return response.status(401).json({ error: "Please sign in." });
  const orders = await prisma.order.findMany({
    where: {
      OR: [
        { userId: customer.id },
        { customerEmail: customer.email }
      ]
    },
    orderBy: { createdAt: "desc" },
    include: { items: true }
  });
  response.json({ orders });
});

app.get("/api/categories", async (_request, response) => {
  const categories = await prisma.category.findMany({
    where: { active: true },
    orderBy: { sortOrder: "asc" },
    include: { _count: { select: { products: { where: { active: true } } } } }
  });
  response.json({ categories });
});

app.get("/api/magnet-bundles", async (request, response) => {
  const size = z.enum(["SQUARE_50", "RECTANGLE_63_89"]).safeParse(
    request.query.size
  );
  if (!size.success) {
    return response.status(400).json({ error: "Choose a valid magnet size." });
  }
  const bundles = await prisma.magnetBundle.findMany({
    where: { size: size.data, active: true, price: { gt: 0 } },
    orderBy: { order: "asc" }
  });
  response.json({ bundles });
});

app.get("/api/products", async (request, response) => {
  const categorySlug = z.string().trim().max(80).optional().parse(request.query.category);
  const magnetTheme = z.enum(["RELIGION", "CHARACTERS", "QUOTE", "OTHERS"]).optional().parse(request.query.theme);
  const category = categorySlug
    ? await prisma.category.findUnique({ where: { slug: categorySlug } })
    : null;

  if (categorySlug && !category) {
    return response.status(404).json({ error: "Category not found." });
  }

  const products = await prisma.product.findMany({
    where: {
      active: true,
      ...(category ? { categoryId: category.id } : {}),
      ...(magnetTheme ? { magnetTheme } : {})
    },
    orderBy: { updatedAt: "desc" },
    include: {
      category: true,
      options: true,
      variants: { where: { active: true }, orderBy: { price: "asc" } },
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
      variants: { where: { active: true }, orderBy: { price: "asc" } },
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

async function createCustomerOrderCode() {
  const now = new Date();
  const ist = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
  const dd = String(ist.getDate()).padStart(2, "0");
  const mm = String(ist.getMonth() + 1).padStart(2, "0");
  const yy = String(ist.getFullYear()).slice(-2);
  const start = new Date(ist);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const count = await prisma.order.count({
    where: { createdAt: { gte: start, lt: end } }
  });
  const sequence = String(count + 1).padStart(2, "0");
  return `OID${dd}${mm}${yy}${sequence}`;
}

app.post("/api/orders", (_request, response) => {
  response.status(410).json({ error: "Use /api/checkout for test-mode Razorpay payment." });
});

app.post("/api/orders/deprecated", async (request, response) => {
  const itemSchema = z.object({
    productId: z.string().min(1),
    variantId: z.string().min(1).optional(),
    quantity: z.number().int().min(1).max(99),
    options: z.record(z.string(), z.unknown()).default({}),
    uploadId: z.string().min(1).optional()
  });
  const schema = z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(254).optional(),
    phone: z.string().trim().regex(/^[0-9]{10,15}$/),
    address: z.string().trim().min(5).max(500),
    pincode: z.string().trim().regex(/^[0-9]{5,6}$/),
    items: z.array(itemSchema).min(1).max(100)
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Please check the order details." });

  const productIds = [...new Set(parsed.data.items.map((item) => item.productId))];
  const products = await prisma.product.findMany({
    where: { id: { in: productIds }, active: true },
    include: { category: true, variants: { where: { active: true } } }
  });
  const productMap = new Map();

  for (const item of parsed.data.items) {
    const product = products.find((candidate) => candidate.id === item.productId);
    if (!product) return response.status(400).json({ error: "One or more products are no longer available." });
    if (product.category?.orderMode === "WHATSAPP") {
      return response.status(400).json({ error: "This product must be ordered through WhatsApp." });
    }

    const variant = item.variantId
      ? product.variants.find((candidate) => candidate.id === item.variantId)
      : null;
    if (product.variants.length > 0 && !variant) {
      return response.status(400).json({ error: `Choose a size for ${product.name}.` });
    }

    const pricedProduct = {
      ...product,
      price: variant?.price ?? product.price,
      stock: variant?.stock ?? product.stock
    };
    productMap.set(`${item.productId}:${item.variantId || ""}`, pricedProduct);
    productMap.set(item.productId, pricedProduct);

    if (variant ? variant.stock < item.quantity : !hasEnoughStock(product, item.quantity)) {
      return response.status(400).json({ error: `${product.name} has insufficient stock.` });
    }
  }

  const uploadIds = parsed.data.items
    .map((item) => item.uploadId)
    .filter((uploadId) => typeof uploadId === "string");
  const uploads = uploadIds.length
    ? await prisma.upload.findMany({
        where: { id: { in: uploadIds } },
        select: { id: true, orderItemId: true, deleteAfterAt: true }
      })
    : [];
  const uploadMap = new Map(uploads.map((upload) => [upload.id, upload]));
  for (const uploadId of uploadIds) {
    const upload = uploadMap.get(uploadId);
    if (!upload || upload.orderItemId) {
      return response.status(400).json({ error: "One or more uploaded photos are unavailable or already used." });
    }
  }

  const total = calculateOrderTotal(parsed.data.items, productMap);

  let code = await createCustomerOrderCode();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const exists = await prisma.order.findUnique({ where: { code } });
    if (!exists) break;
    code = await createCustomerOrderCode();
  }

  let order;
  try {
    order = await prisma.$transaction(async (transaction) => {
      const created = await transaction.order.create({
        data: {
          code,
          userId: customer?.id || null,
          customerEmail: customer?.email || parsed.data.email || null,
          name: parsed.data.name,
          phone: parsed.data.phone,
          address: parsed.data.address,
          pincode: parsed.data.pincode,
          status: "NEW",
          total,
          items: {
            create: parsed.data.items.map((item) => {
              const product = productMap.get(`${item.productId}:${item.variantId || ""}`) || productMap.get(item.productId);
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

      for (let index = 0; index < parsed.data.items.length; index += 1) {
        const uploadId = parsed.data.items[index].uploadId;
        if (!uploadId) continue;
        const upload = await transaction.upload.findUnique({
          where: { id: uploadId },
          select: { id: true, orderItemId: true }
        });
        if (!upload || upload.orderItemId) {
          throw new Error("UPLOAD_ALREADY_USED");
        }
        await transaction.upload.update({
          where: { id: uploadId },
          data: {
            orderItemId: created.items[index].id,
            deleteAfterAt: null
          }
        });
      }
      return created;
    });
  } catch (error) {
    if (error.message === "UPLOAD_ALREADY_USED") {
      return response.status(409).json({ error: "One or more uploaded photos are already used." });
    }
    throw error;
  }

  response.status(201).json({ order });
});

app.post("/api/checkout", async (request, response) => {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId?.startsWith("rzp_test_") || !keySecret) {
    return response.status(503).json({ error: "Razorpay test mode is not configured." });
  }

  const itemSchema = z.object({
    productId: z.string().min(1).optional(),
    variantId: z.string().min(1).optional(),
    quantity: z.number().int().min(1).max(99),
    options: z.record(z.string(), z.unknown()).default({}),
    uploadId: z.string().min(1).optional(),
    bundleId: z.string().min(1).optional(),
    uploadIds: z.array(z.string().min(1)).max(20).optional()
  });
  const schema = z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(254).optional(),
    accessToken: z.string().min(1).optional(),
    phone: z.string().trim().regex(/^[0-9]{10,15}$/),
    address: z.string().trim().min(5).max(500),
    pincode: z.string().trim().regex(/^[0-9]{5,6}$/),
    items: z.array(itemSchema).min(1).max(100)
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Please check the checkout details." });

  const customer = await getCustomerFromRequest(request, parsed.data.accessToken);
  if (parsed.data.accessToken && !customer) {
    return response.status(401).json({ error: "Please sign in again." });
  }

  const productItems = parsed.data.items.filter((item) => item.productId);
  const bundleItems = parsed.data.items.filter((item) => item.bundleId);
  if (bundleItems.length === 0 && productItems.length === 0) {
    return response.status(400).json({ error: "The cart contains no paid items." });
  }

  const productIds = [...new Set(productItems.map((item) => item.productId))];
  const products = await prisma.product.findMany({
    where: { id: { in: productIds }, active: true },
    include: { category: true, variants: { where: { active: true } } }
  });
  const productMap = new Map();

  for (const item of productItems) {
    const product = products.find((candidate) => candidate.id === item.productId);
    if (!product) return response.status(400).json({ error: "One or more products are no longer available." });
    if (product.category?.orderMode === "WHATSAPP") {
      return response.status(400).json({ error: "WhatsApp products cannot be checked out with payment." });
    }
    const variant = item.variantId
      ? product.variants.find((candidate) => candidate.id === item.variantId)
      : null;
    if (product.variants.length > 0 && !variant) {
      return response.status(400).json({ error: `Choose a size for ${product.name}.` });
    }
    if (variant ? variant.stock < item.quantity : !hasEnoughStock(product, item.quantity)) {
      return response.status(400).json({ error: `${product.name} has insufficient stock.` });
    }
    const pricedProduct = {
      ...product,
      price: variant?.price ?? product.price,
      stock: variant?.stock ?? product.stock
    };
    productMap.set(`${item.productId}:${item.variantId || ""}`, pricedProduct);
  }

  const bundleIds = [...new Set(bundleItems.map((item) => item.bundleId))];
  const bundles = await prisma.magnetBundle.findMany({
    where: { id: { in: bundleIds }, active: true, price: { gt: 0 } }
  });
  const bundleMap = new Map(bundles.map((bundle) => [bundle.id, bundle]));

  const uploadIds = [
    ...new Set([
      ...productItems.map((item) => item.uploadId).filter(Boolean),
      ...bundleItems.flatMap((item) => item.uploadIds || [])
    ])
  ];
  const uploads = await prisma.upload.findMany({
    where: { id: { in: uploadIds } },
    select: { id: true, orderItemId: true }
  });
  if (uploadIds.length !== uploads.length || uploads.some((upload) => upload.orderItemId)) {
    return response.status(400).json({ error: "One or more uploaded photos are unavailable or already used." });
  }

  for (const item of bundleItems) {
    const bundle = bundleMap.get(item.bundleId);
    if (!bundle) return response.status(400).json({ error: "One or more bundles are unavailable." });
    if ((item.uploadIds || []).length !== bundle.pieces) {
      return response.status(400).json({ error: `This bundle requires exactly ${bundle.pieces} photos.` });
    }
  }

  let productTotal = calculateOrderTotal(productItems, productMap);
  let bundleTotal = bundleItems.reduce((sum, item) => sum + bundleMap.get(item.bundleId).price, 0);
  const shippingFee = bundleItems.length === 0
    ? 0
    : (bundleItems.every((item) => bundleMap.get(item.bundleId).shippingFee === 0)
        ? 0
        : Math.max(...bundleItems.map((item) => bundleMap.get(item.bundleId).shippingFee)));
  const total = productTotal + bundleTotal + shippingFee;
  let code = await createCustomerOrderCode();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (!await prisma.order.findUnique({ where: { code } })) break;
    code = await createCustomerOrderCode();
  }

  let order;
  try {
    order = await prisma.$transaction(async (transaction) => {
      const created = await transaction.order.create({
        data: {
          code,
          name: parsed.data.name,
          phone: parsed.data.phone,
          address: parsed.data.address,
          pincode: parsed.data.pincode,
          status: "NEW",
          paymentStatus: "PENDING",
          total,
          items: {
            create: [
              ...productItems.map((item) => {
                const product = productMap.get(`${item.productId}:${item.variantId || ""}`);
                return {
                  productId: product.id,
                variantId: item.variantId || null,
                variantLabel: item.variantId
                  ? product.variants.find((candidate) => candidate.id === item.variantId)?.label || null
                  : null,
                name: product.name,
                price: product.price,
                quantity: item.quantity,
                options: item.options
                };
              }),
              ...bundleItems.map((item) => {
                const bundle = bundleMap.get(item.bundleId);
                const sizeName = bundle.size === "SQUARE_50" ? "Square 50 × 50 mm" : "Rectangle 63.5 × 89 mm";
                return {
                  productId: null,
                  bundleId: bundle.id,
                  bundleSize: bundle.size,
                  bundlePieces: bundle.pieces,
                  bundlePrice: bundle.price,
                  name: `Custom ${sizeName} magnet bundle`,
                  price: bundle.price,
                  quantity: 1,
                  options: {
                    size: sizeName,
                    pieces: bundle.pieces,
                    notes: item.options?.notes || ""
                  }
                };
              })
            ]
          }
        },
        include: { items: true }
      });

      let createdIndex = 0;
      for (const item of productItems) {
        const uploadId = item.uploadId;
        if (!uploadId) {
          createdIndex += 1;
          continue;
        }
        const upload = await transaction.upload.findUnique({
          where: { id: uploadId },
          select: { id: true, orderItemId: true }
        });
        if (!upload || upload.orderItemId) throw new Error("UPLOAD_ALREADY_USED");
        await transaction.upload.update({
          where: { id: uploadId },
          data: { orderItemId: created.items[createdIndex].id, deleteAfterAt: null }
        });
        createdIndex += 1;
      }

      for (const item of bundleItems) {
        const createdItem = created.items[createdIndex];
        for (let photoIndex = 0; photoIndex < (item.uploadIds || []).length; photoIndex += 1) {
          const uploadId = item.uploadIds[photoIndex];
          const upload = await transaction.upload.findUnique({
            where: { id: uploadId },
            select: { id: true, orderItemId: true }
          });
          if (!upload || upload.orderItemId) throw new Error("UPLOAD_ALREADY_USED");
          await transaction.upload.update({
            where: { id: uploadId },
            data: {
              orderItemId: createdItem.id,
              deleteAfterAt: null,
              order: photoIndex
            }
          });
        }
        createdIndex += 1;
      }
      return created;
    });
  } catch (error) {
    if (error.message === "UPLOAD_ALREADY_USED") {
      return response.status(409).json({ error: "One or more uploaded photos are already used." });
    }
    throw error;
  }

  try {
    const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
    const razorpayOrder = await razorpay.orders.create({
      amount: total,
      currency: "INR",
      receipt: code,
      notes: { orderCode: code }
    });
    const updated = await prisma.order.update({
      where: { id: order.id },
      data: { razorpayOrderId: razorpayOrder.id }
    });
    response.status(201).json({
      orderId: updated.id,
      orderCode: updated.code,
      razorpayOrderId: razorpayOrder.id,
      amount: razorpayOrder.amount,
      keyId
    });
  } catch {
    await prisma.order.update({
      where: { id: order.id },
      data: { paymentStatus: "FAILED" }
    });
    response.status(502).json({ error: "Could not create the Razorpay test order." });
  }
});

app.post("/api/checkout/verify", async (request, response) => {
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  const schema = z.object({
    razorpay_order_id: z.string().min(1),
    razorpay_payment_id: z.string().min(1),
    razorpay_signature: z.string().min(1)
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success || !keySecret) {
    return response.status(400).json({ error: "Invalid payment verification details." });
  }

  if (!verifyRazorpaySignature(
    parsed.data.razorpay_order_id,
    parsed.data.razorpay_payment_id,
    parsed.data.razorpay_signature,
    keySecret
  )) {
    await prisma.order.updateMany({
      where: { razorpayOrderId: parsed.data.razorpay_order_id },
      data: { paymentStatus: "FAILED" }
    });
    return response.status(400).json({ error: "Payment verification failed." });
  }

  const order = await prisma.order.findUnique({
    where: { razorpayOrderId: parsed.data.razorpay_order_id },
    include: { items: true }
  });
  if (!order) return response.status(404).json({ error: "Order not found." });

  const paidOrder = await markOrderPaid(order.id, parsed.data.razorpay_payment_id);
  response.json({
    orderCode: order.code,
    total: order.total,
    items: paidOrder.items?.length ? paidOrder.items : order.items,
    paymentStatus: paidOrder.paymentStatus
  });
});

app.post("/api/bookings/verify", async (request, response) => {
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  const schema = z.object({
    razorpay_order_id: z.string().min(1),
    razorpay_payment_id: z.string().min(1),
    razorpay_signature: z.string().min(1)
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success || !keySecret) {
    return response.status(400).json({ error: "Invalid booking verification details." });
  }
  if (!verifyRazorpaySignature(
    parsed.data.razorpay_order_id,
    parsed.data.razorpay_payment_id,
    parsed.data.razorpay_signature,
    keySecret
  )) {
    return response.status(400).json({ error: "Booking payment verification failed." });
  }

  const booking = await prisma.booking.findUnique({
    where: { razorpayOrderId: parsed.data.razorpay_order_id },
    include: { workshop: true, slots: true }
  });
  if (!booking) return response.status(404).json({ error: "Booking not found." });

  if (booking.type === "WORKSHOP" && booking.workshopId) {
    const occupied = await prisma.booking.count({
      where: {
        workshopId: booking.workshopId,
        OR: [
          { bookingStatus: "PAID" },
          {
            bookingStatus: "PENDING",
            holdExpiresAt: { gt: new Date() },
            id: { not: booking.id }
          }
        ]
      }
    });
    if (occupied >= booking.workshop.seats) {
      await prisma.booking.update({
        where: { id: booking.id },
        data: {
          paymentStatus: "NEEDS_ATTENTION",
          bookingStatus: "NEEDS_ATTENTION",
          razorpayPaymentId: parsed.data.razorpay_payment_id
        }
      });
    } else {
      await prisma.booking.update({
        where: { id: booking.id },
        data: {
          paymentStatus: "PAID",
          bookingStatus: "PAID",
          holdExpiresAt: new Date(0),
          razorpayPaymentId: parsed.data.razorpay_payment_id
        }
      });
    }
  } else {
    await prisma.booking.update({
      where: { id: booking.id },
      data: {
        paymentStatus: "PAID",
        bookingStatus: "PAID",
        holdExpiresAt: new Date(0),
        razorpayPaymentId: parsed.data.razorpay_payment_id
      }
    });
  }

  response.json({
    bookingCode: booking.code,
    type: booking.type,
    total: booking.total,
    advance: booking.advance,
    balance: booking.balance,
    customerName: booking.customerName,
    paymentStatus: "PAID"
  });
});

app.get("/api/event-settings", async (_request, response) => {
  const settings = await prisma.eventSettings.findUnique({
    where: { id: "default" },
    include: {
      packages: {
        where: { active: true },
        orderBy: { order: "asc" },
        include: { tiers: { where: { active: true }, orderBy: { minPieces: "asc" } } }
      }
    }
  });
  response.json({
    settings: settings || {
      id: "default",
      advancePercent: 90,
      travelFee: 0,
      baseCity: "",
      extraPiecePrice: 0,
      eventTypes: [],
      faq: [],
      blockedDates: []
    },
    packages: settings?.packages || []
  });
});

app.post("/api/bookings/event", async (request, response) => {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  const schema = z.object({
    eventType: z.string().trim().min(2).max(100),
    date: z.string().datetime(),
    slot: z.enum(["MORNING", "EVENING", "ENTIRE_DAY"]),
    size: z.enum(["SQUARE_50", "RECTANGLE_63_89"]),
    pieces: z.number().int().min(100).max(100000),
    venueMode: z.enum(["BASE", "OUTSIDE"]),
    address: z.string().trim().max(500).default(""),
    city: z.string().trim().max(100).default(""),
    name: z.string().trim().min(2).max(100),
    phone: z.string().trim().regex(/^[0-9]{10,15}$/),
    email: z.string().trim().email().max(254),
    notes: z.string().trim().max(2000).default("")
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Please check the event booking details." });

  const eventDate = new Date(parsed.data.date);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (eventDate < today) return response.status(400).json({ error: "Past dates cannot be booked." });

  const settings = await prisma.eventSettings.findUnique({
    where: { id: "default" },
    include: {
      packages: {
        where: { active: true },
        include: { tiers: { where: { active: true }, orderBy: { minPieces: "asc" } } }
      }
    }
  });
  if (!settings) return response.status(503).json({ error: "Event settings are not configured." });

  const blockedDates = Array.isArray(settings.blockedDates) ? settings.blockedDates : [];
  const dateKey = eventDate.toISOString().slice(0, 10);
  if (blockedDates.includes(dateKey)) return response.status(409).json({ error: "This date is blocked." });

  const eventTypes = Array.isArray(settings.eventTypes) ? settings.eventTypes : [];
  if (eventTypes.length > 0 && !eventTypes.includes(parsed.data.eventType)) {
    return response.status(400).json({ error: "Choose a configured event type." });
  }

  const packageRow = settings.packages.find((item) => item.size === parsed.data.size);
  if (!packageRow) return response.status(400).json({ error: "This magnet size is not available." });
  const tier = packageRow.tiers.find((item) =>
    parsed.data.pieces >= item.minPieces &&
    (item.maxPieces === null || parsed.data.pieces <= item.maxPieces)
  );
  if (!tier) return response.status(400).json({ error: "No package tier matches this quantity." });

  const total = parsed.data.pieces * tier.pricePerPiece +
    (parsed.data.venueMode === "BASE" ? settings.travelFee : 0);
  const advance = parsed.data.venueMode === "BASE"
    ? Math.round(total * settings.advancePercent / 100)
    : 0;
  const balance = parsed.data.venueMode === "BASE" ? total - advance : 0;
  const holdExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
  const code = `HWE-${randomInt(10000, 99999)}`;

  if (parsed.data.venueMode === "OUTSIDE") {
    const booking = await prisma.booking.create({
      data: {
        code,
        type: "EVENT",
        customerName: parsed.data.name,
        email: parsed.data.email,
        phone: parsed.data.phone,
        details: {
          eventType: parsed.data.eventType,
          date: dateKey,
          slot: parsed.data.slot,
          size: parsed.data.size,
          pieces: parsed.data.pieces,
          venueMode: "OUTSIDE",
          address: parsed.data.address,
          city: parsed.data.city,
          notes: parsed.data.notes,
          quoteRequired: true
        },
        total: 0,
        advance: 0,
        balance: 0,
        paymentStatus: "PENDING",
        bookingStatus: "PENDING",
        holdExpiresAt
      }
    });
    return response.status(201).json({ bookingCode: booking.code, quoteRequired: true });
  }

  if (!keyId?.startsWith("rzp_test_") || !keySecret) {
    return response.status(503).json({ error: "Razorpay test mode is not configured." });
  }

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const existing = await transaction.eventSlotHold.findMany({
        where: { date: eventDate },
        include: { booking: true }
      });
      for (const hold of existing) {
        if (
          hold.booking.paymentStatus !== "PAID" &&
          hold.booking.holdExpiresAt <= new Date()
        ) {
          await transaction.eventSlotHold.delete({ where: { id: hold.id } });
        }
      }
      const occupied = await transaction.eventSlotHold.findMany({
        where: { date: eventDate },
        select: { slot: true }
      });
      const occupiedSlots = occupied.map((hold) => hold.slot);
      if (
        occupiedSlots.includes("ENTIRE_DAY") ||
        (parsed.data.slot === "ENTIRE_DAY" && occupiedSlots.length > 0) ||
        occupiedSlots.includes(parsed.data.slot)
      ) {
        throw new Error("SLOT_TAKEN");
      }
      const booking = await transaction.booking.create({
        data: {
          code,
          type: "EVENT",
          customerName: parsed.data.name,
          email: parsed.data.email,
          phone: parsed.data.phone,
          details: {
            eventType: parsed.data.eventType,
            date: dateKey,
            slot: parsed.data.slot,
            size: parsed.data.size,
            pieces: parsed.data.pieces,
            venueMode: "BASE",
            address: parsed.data.address,
            city: parsed.data.city,
            notes: parsed.data.notes
          },
          total,
          advance,
          balance,
          paymentStatus: "PENDING",
          bookingStatus: "PENDING",
          holdExpiresAt
        }
      });
      await transaction.eventSlotHold.create({
        data: { date: eventDate, slot: parsed.data.slot, bookingId: booking.id }
      });
      return booking;
    }, { isolationLevel: "Serializable" });

    const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
    const razorpayOrder = await razorpay.orders.create({
      amount: advance,
      currency: "INR",
      receipt: result.code
    });
    await prisma.booking.update({
      where: { id: result.id },
      data: { razorpayOrderId: razorpayOrder.id }
    });
    return response.status(201).json({
      bookingCode: result.code,
      razorpayOrderId: razorpayOrder.id,
      amount: razorpayOrder.amount,
      keyId,
      total,
      advance,
      balance
    });
  } catch (error) {
    if (error.message === "SLOT_TAKEN") {
      return response.status(409).json({ error: "This slot is already held or booked." });
    }
    throw error;
  }
});

app.get("/api/admin/csrf", requireAdmin, (request, response) => {
  const token = setCsrf(response);
  response.json({ csrfToken: token });
});

app.post("/api/uploads/signature", async (request, response) => {
  if (!(await takeDatabaseRateSlot(request, "upload-signature", 30, 15 * 60 * 1000))) {
    return response.status(429).json({ error: "Too many upload attempts. Please try again later." });
  }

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
    type: "authenticated"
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
  active: z.boolean().optional().default(true),
  sortOrder: z.number().int().min(0).max(1000).optional(),
  orderMode: z.enum(["CART", "WHATSAPP"]).optional(),
  showInHome: z.boolean().optional(),
  imagePublicId: z.string().trim().max(255).optional()
});

app.post("/api/admin/categories", requireAdmin, requireCsrf, async (request, response) => {
  const parsed = categorySchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid category details." });
  try {
    if (parsed.data.showInHome) {
      const count = await prisma.category.count({ where: { showInHome: true, active: true } });
      if (count >= 3) return response.status(409).json({ error: "Only three categories can show on the Home page." });
    }
    const slug = await generateUniqueSlug(prisma.category, parsed.data.name);
    const category = await prisma.category.create({ data: { ...parsed.data, slug } });
    response.status(201).json({ category });
  } catch {
    response.status(409).json({ error: "A category with that slug already exists." });
  }
});

app.patch("/api/admin/categories/:id", requireAdmin, requireCsrf, async (request, response) => {
  const parsed = categorySchema.partial().safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid category details." });
  try {
    if (parsed.data.showInHome) {
      const count = await prisma.category.count({
        where: { showInHome: true, active: true, id: { not: request.params.id } }
      });
      if (count >= 3) return response.status(409).json({ error: "Only three categories can show on the Home page." });
    }
    const category = await prisma.category.update({
      where: { id: request.params.id },
      data: parsed.data
    });
    response.json({ category });
  } catch {
    response.status(404).json({ error: "Category not found." });
  }
});

app.post("/api/admin/categories/:id/duplicate", requireAdmin, requireCsrf, async (request, response) => {
  try {
    const category = await prisma.category.findUnique({ where: { id: request.params.id }, include: { products: true } });
    if (!category) return response.status(404).json({ error: "Category not found." });
    const slug = await generateUniqueSlug(prisma.category, `${category.name} Copy`);
    const duplicate = await prisma.category.create({
      data: {
        name: `${category.name} Copy`,
        slug,
        sortOrder: category.sortOrder,
        orderMode: category.orderMode,
        showInHome: false,
        imagePublicId: category.imagePublicId,
        active: false
      }
    });
    response.status(201).json({ category: duplicate });
  } catch {
    response.status(500).json({ error: "Could not duplicate category." });
  }
});

app.delete("/api/admin/categories/:id", requireAdmin, requireCsrf, async (request, response) => {
  const productCount = await prisma.product.count({ where: { categoryId: request.params.id } });
  if (productCount > 0) {
    await prisma.category.update({ where: { id: request.params.id }, data: { active: false } });
    return response.json({ hidden: true });
  }
  try {
    await prisma.category.delete({ where: { id: request.params.id } });
    response.status(204).end();
  } catch {
    response.status(404).json({ error: "Category not found." });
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
  description: z.string().trim().max(5000).default(""),
  price: z.number().int().min(0),
  compareAtPrice: z.number().int().min(0).nullable().optional(),
  stockMode: z.enum(["IN_STOCK", "MADE_TO_ORDER"]).default("MADE_TO_ORDER"),
  stock: z.number().int().min(0).default(0),
  needsPhoto: z.boolean().default(false),
  magnetTheme: z.enum(["RELIGION","CHARACTERS","QUOTE","OTHERS"]).nullable().optional(),
  active: z.boolean().default(true),
  categoryId: z.string().min(1)
});

app.post("/api/admin/products", requireAdmin, requireCsrf, async (request, response) => {
  const parsed = productSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid product details." });
  try {
    const slug = await generateUniqueSlug(prisma.product, parsed.data.name);
    const product = await prisma.product.create({
      data: { ...parsed.data, slug },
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

app.post("/api/admin/products/:id/duplicate", requireAdmin, requireCsrf, async (request, response) => {
  try {
    const product = await prisma.product.findUnique({
      where: { id: request.params.id },
      include: { variants: true, images: true }
    });
    if (!product) return response.status(404).json({ error: "Product not found." });
    const slug = await generateUniqueSlug(prisma.product, `${product.name} Copy`);
    const duplicate = await prisma.product.create({
      data: {
        categoryId: product.categoryId,
        name: `${product.name} Copy`,
        slug,
        description: product.description,
        price: product.price,
        compareAtPrice: product.compareAtPrice,
        stockMode: product.stockMode,
        stock: product.stock,
        needsPhoto: product.needsPhoto,
        magnetTheme: product.magnetTheme,
        active: false,
        variants: {
          create: product.variants.map((variant) => ({
            label: variant.label,
            price: variant.price,
            compareAtPrice: variant.compareAtPrice,
            stock: variant.stock,
            active: variant.active
          }))
        },
        images: {
          create: product.images.map((image) => ({
            publicId: image.publicId,
            order: image.order
          }))
        }
      }
    });
    response.status(201).json({ product: duplicate });
  } catch {
    response.status(500).json({ error: "Could not duplicate product." });
  }
});

app.delete("/api/admin/products/:id", requireAdmin, requireCsrf, async (request, response) => {
  const orderItems = await prisma.orderItem.count({
    where: { productId: request.params.id }
  });
  if (orderItems > 0) {
    await prisma.product.update({
      where: { id: request.params.id },
      data: { active: false }
    });
    return response.json({ hidden: true });
  }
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

app.post("/api/admin/products/:id/variants", requireAdmin, requireCsrf, async (request, response) => {
  const schema = z.object({
    label: z.string().trim().min(1).max(80),
    price: z.number().int().min(0),
    compareAtPrice: z.number().int().min(0).nullable().optional(),
    stock: z.number().int().min(0),
    active: z.boolean().default(true)
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid variant." });
  try {
    const variant = await prisma.productVariant.create({
      data: { productId: request.params.id, ...parsed.data }
    });
    response.status(201).json({ variant });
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

app.patch("/api/admin/products/:id/images/:imageId", requireAdmin, requireCsrf, async (request, response) => {
  const parsed = z.object({ order: z.number().int().min(0) }).safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid image order." });
  try {
    const image = await prisma.productImage.update({
      where: { id: request.params.imageId },
      data: { order: parsed.data.order }
    });
    response.json({ image });
  } catch {
    response.status(404).json({ error: "Image not found." });
  }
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
    { timestamp, folder: parsed.data.folder },
    process.env.CLOUDINARY_API_SECRET
  );
  response.json({
    timestamp,
    signature,
    folder: parsed.data.folder,
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY
  });
});

app.get("/api/admin/orders", requireAdmin, async (request, response) => {
  const search = z.string().trim().max(100).optional().parse(request.query.search);
  const page = z.coerce.number().int().min(1).max(100000).optional().parse(request.query.page) || 1;
  const limit = z.coerce.number().int().min(1).max(100).optional().parse(request.query.limit) || 24;
  const where = search ? {
      OR: [
        { code: { contains: search, mode: "insensitive" } },
        { phone: { contains: search } }
      ]
    } : undefined;
  const [total, orders] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * limit,
    take: limit,
    include: {
      items: {
        include: { uploads: true }
      }
    }
    })
  ]);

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
  response.json({ orders: data, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });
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
    } else {
      await prisma.upload.updateMany({
        where: { orderItem: { orderId: order.id } },
        data: { deleteAfterAt: null }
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

app.get("/api/workshops/:slug", async (request, response) => {
  const workshop = await prisma.workshop.findFirst({
    where: { slug: request.params.slug, active: true }
  });
  if (!workshop) return response.status(404).json({ error: "Workshop not found." });
  const paidSeats = await prisma.booking.aggregate({
    where: {
      workshopId: workshop.id,
      bookingStatus: { in: ["PAID", "PENDING"] },
      OR: [
        { bookingStatus: "PAID" },
        { holdExpiresAt: { gt: new Date() } }
      ]
    },
    _sum: { advance: true }
  });
  const pendingCount = await prisma.booking.count({
    where: {
      workshopId: workshop.id,
      bookingStatus: { in: ["PAID", "PENDING"] },
      OR: [
        { bookingStatus: "PAID" },
        { holdExpiresAt: { gt: new Date() } }
      ]
    }
  });
  const heldOrPaidSeats = pendingCount;
  response.json({
    workshop,
    soldOut: heldOrPaidSeats >= workshop.seats,
    seatsLeft: Math.max(0, workshop.seats - heldOrPaidSeats)
  });
});

app.post("/api/bookings/workshop", async (request, response) => {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId?.startsWith("rzp_test_") || !keySecret) {
    return response.status(503).json({ error: "Razorpay test mode is not configured." });
  }
  const schema = z.object({
    workshopId: z.string().min(1),
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(254),
    phone: z.string().trim().regex(/^[0-9]{10,15}$/)
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Please check the booking details." });

  try {
    const holdExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    const code = `HWB-${randomInt(10000, 99999)}`;
    const result = await prisma.$transaction(async (transaction) => {
      const workshop = await transaction.workshop.findUnique({
        where: { id: parsed.data.workshopId }
      });
      if (!workshop || !workshop.active) throw new Error("WORKSHOP_NOT_FOUND");

      const occupied = await transaction.booking.count({
        where: {
          workshopId: workshop.id,
          OR: [
            { bookingStatus: "PAID" },
            {
              bookingStatus: "PENDING",
              holdExpiresAt: { gt: new Date() }
            }
          ]
        }
      });

      app.get("/api/event-settings", async (_request, response) => {
        const settings = await prisma.eventSettings.findUnique({
          where: { id: "default" },
          include: {
            packages: {
              where: { active: true },
              orderBy: { order: "asc" },
              include: { tiers: { where: { active: true }, orderBy: { minPieces: "asc" } } }
            }
          }
        });
        response.json({
          settings: settings || {
            id: "default",
            advancePercent: 90,
            travelFee: 0,
            baseCity: "",
            extraPiecePrice: 0,
            eventTypes: [],
            faq: [],
            blockedDates: []
          },
          packages: settings?.packages || []
        });
      });

      app.post("/api/bookings/event", async (request, response) => {
        const keyId = process.env.RAZORPAY_KEY_ID;
        const keySecret = process.env.RAZORPAY_KEY_SECRET;
        const schema = z.object({
          eventType: z.string().trim().min(2).max(100),
          date: z.string().datetime(),
          slot: z.enum(["MORNING", "EVENING", "ENTIRE_DAY"]),
          size: z.enum(["SQUARE_50", "RECTANGLE_63_89"]),
          pieces: z.number().int().min(100).max(100000),
          venueMode: z.enum(["BASE", "OUTSIDE"]),
          address: z.string().trim().max(500).default(""),
          city: z.string().trim().max(100).default(""),
          name: z.string().trim().min(2).max(100),
          phone: z.string().trim().regex(/^[0-9]{10,15}$/),
          email: z.string().trim().email().max(254),
          notes: z.string().trim().max(2000).default("")
        });
        const parsed = schema.safeParse(request.body);
        if (!parsed.success) return response.status(400).json({ error: "Please check the event booking details." });

        const eventDate = new Date(parsed.data.date);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (eventDate < today) return response.status(400).json({ error: "Past dates cannot be booked." });

        const settings = await prisma.eventSettings.findUnique({
          where: { id: "default" },
          include: {
            packages: {
              where: { active: true },
              include: { tiers: { where: { active: true }, orderBy: { minPieces: "asc" } } }
            }
          }
        });
        if (!settings) return response.status(503).json({ error: "Event settings are not configured." });

        const blockedDates = Array.isArray(settings.blockedDates) ? settings.blockedDates : [];
        const dateKey = eventDate.toISOString().slice(0, 10);
        if (blockedDates.includes(dateKey)) return response.status(409).json({ error: "This date is blocked." });

        const eventTypes = Array.isArray(settings.eventTypes) ? settings.eventTypes : [];
        if (eventTypes.length > 0 && !eventTypes.includes(parsed.data.eventType)) {
          return response.status(400).json({ error: "Choose a configured event type." });
        }

        const packageRow = settings.packages.find((item) => item.size === parsed.data.size);
        if (!packageRow) return response.status(400).json({ error: "This magnet size is not available." });
        const tier = packageRow.tiers.find((item) => (
          parsed.data.pieces >= item.minPieces &&
          (item.maxPieces === null || parsed.data.pieces <= item.maxPieces)
        ));
        if (!tier) return response.status(400).json({ error: "No package tier matches this quantity." });

        const piecesTotal = parsed.data.pieces * tier.pricePerPiece;
        const travel = parsed.data.venueMode === "BASE" ? settings.travelFee : 0;
        const total = piecesTotal + travel;
        const advance = parsed.data.venueMode === "BASE"
          ? Math.round(total * settings.advancePercent / 100)
          : 0;
        const balance = parsed.data.venueMode === "BASE" ? total - advance : total;
        const code = `HWE-${randomInt(10000, 99999)}`;
        const holdExpiresAt = new Date(Date.now() + 15 * 60 * 1000);

        if (parsed.data.venueMode === "OUTSIDE") {
          const booking = await prisma.booking.create({
            data: {
              code,
              type: "EVENT",
              customerName: parsed.data.name,
              email: parsed.data.email,
              phone: parsed.data.phone,
              details: {
                eventType: parsed.data.eventType,
                date: dateKey,
                slot: parsed.data.slot,
                size: parsed.data.size,
                pieces: parsed.data.pieces,
                venueMode: "OUTSIDE",
                address: parsed.data.address,
                city: parsed.data.city,
                notes: parsed.data.notes,
                quoteRequired: true
              },
              total: 0,
              advance: 0,
              balance: 0,
              paymentStatus: "PENDING",
              bookingStatus: "PENDING",
              holdExpiresAt
            }
          });
          return response.status(201).json({
            bookingCode: booking.code,
            quoteRequired: true
          });
        }

        if (!keyId?.startsWith("rzp_test_") || !keySecret) {
          return response.status(503).json({ error: "Razorpay test mode is not configured." });
        }

        try {
          const result = await prisma.$transaction(async (transaction) => {
            const existing = await transaction.eventSlotHold.findMany({
              where: { date: eventDate },
              include: { booking: true }
            });
            for (const hold of existing) {
              if (
                hold.booking.paymentStatus !== "PAID" &&
                hold.booking.holdExpiresAt <= new Date()
              ) {
                await transaction.eventSlotHold.delete({ where: { id: hold.id } });
              }
            }

            const occupied = await transaction.eventSlotHold.findMany({
              where: { date: eventDate },
              select: { slot: true }
            });
            const occupiedSlots = occupied.map((hold) => hold.slot);
            if (
              occupiedSlots.includes("ENTIRE_DAY") ||
              parsed.data.slot === "ENTIRE_DAY" && occupiedSlots.length > 0 ||
              occupiedSlots.includes(parsed.data.slot)
            ) {
              throw new Error("SLOT_TAKEN");
            }

            const booking = await transaction.booking.create({
              data: {
                code,
                type: "EVENT",
                customerName: parsed.data.name,
                email: parsed.data.email,
                phone: parsed.data.phone,
                details: {
                  eventType: parsed.data.eventType,
                  date: dateKey,
                  slot: parsed.data.slot,
                  size: parsed.data.size,
                  pieces: parsed.data.pieces,
                  venueMode: "BASE",
                  address: parsed.data.address,
                  city: parsed.data.city,
                  notes: parsed.data.notes
                },
                total,
                advance,
                balance,
                paymentStatus: "PENDING",
                bookingStatus: "PENDING",
                holdExpiresAt
              }
            });
            await transaction.eventSlotHold.create({
              data: {
                date: eventDate,
                slot: parsed.data.slot,
                bookingId: booking.id
              }
            });
            return booking;
          }, { isolationLevel: "Serializable" });

          const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
          const razorpayOrder = await razorpay.orders.create({
            amount: advance,
            currency: "INR",
            receipt: result.code
          });
          await prisma.booking.update({
            where: { id: result.id },
            data: { razorpayOrderId: razorpayOrder.id }
          });
          return response.status(201).json({
            bookingCode: result.code,
            razorpayOrderId: razorpayOrder.id,
            amount: razorpayOrder.amount,
            keyId,
            total,
            advance,
            balance
          });
        } catch (error) {
          if (error.message === "SLOT_TAKEN") {
            return response.status(409).json({ error: "This slot is already held or booked." });
          }
          throw error;
        }
      });
      if (occupied >= workshop.seats) throw new Error("WORKSHOP_FULL");

      const booking = await transaction.booking.create({
        data: {
          code,
          type: "WORKSHOP",
          workshopId: workshop.id,
          customerName: parsed.data.name,
          email: parsed.data.email,
          phone: parsed.data.phone,
          details: { seats: 1 },
          total: workshop.price,
          advance: workshop.price,
          balance: 0,
          paymentStatus: "PENDING",
          bookingStatus: "PENDING",
          holdExpiresAt
        }
      });
      return { booking, workshop };
    }, { isolationLevel: "Serializable" });

    const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
    const razorpayOrder = await razorpay.orders.create({
      amount: result.workshop.price,
      currency: "INR",
      receipt: result.booking.code
    });
    await prisma.booking.update({
      where: { id: result.booking.id },
      data: { razorpayOrderId: razorpayOrder.id }
    });
    return response.status(201).json({
      bookingCode: result.booking.code,
      razorpayOrderId: razorpayOrder.id,
      amount: razorpayOrder.amount,
      keyId
    });
  } catch (error) {
    if (error.message === "WORKSHOP_FULL") {
      return response.status(409).json({ error: "This workshop is sold out." });
    }
    if (error.message === "WORKSHOP_NOT_FOUND") {
      return response.status(404).json({ error: "Workshop not found." });
    }
    throw error;
  }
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

app.get("/api/admin/dashboard", requireAdmin, async (_request, response) => {
  const [newOrders, paidOrders, newEnquiries, upcomingWorkshops, lowStock, recentOrders] = await Promise.all([
    prisma.order.count({ where: { status: "NEW" } }),
    prisma.order.count({ where: { paymentStatus: "PAID" } }),
    prisma.enquiry.count({ where: { status: "NEW" } }),
    prisma.workshop.count({ where: { active: true, date: { gte: new Date() } } }),
    prisma.product.count({ where: { stockMode: "IN_STOCK", stock: { lte: 5 }, active: true } }),
    prisma.order.findMany({ orderBy: { createdAt: "desc" }, take: 8 })
  ]);
  response.json({ newOrders, paidOrders, newEnquiries, upcomingWorkshops, lowStock, recentOrders });
});

app.get("/api/admin/bundles", requireAdmin, async (_request, response) => {
  const bundles = await prisma.magnetBundle.findMany({
    orderBy: [{ size: "asc" }, { order: "asc" }]
  });
  response.json({ bundles });
});

app.post("/api/admin/bundles", requireAdmin, requireCsrf, async (request, response) => {
  const schema = z.object({
    size: z.enum(["SQUARE_50", "RECTANGLE_63_89"]),
    pieces: z.number().int().min(1).max(100),
    price: z.number().int().min(0),
    shippingFee: z.number().int().min(0),
    active: z.boolean(),
    order: z.number().int().min(0).default(0)
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid bundle details." });
  try {
    const bundle = await prisma.magnetBundle.create({ data: parsed.data });
    response.status(201).json({ bundle });
  } catch {
    response.status(409).json({ error: "This size and piece count already exists." });
  }
});

app.patch("/api/admin/bundles/:id", requireAdmin, requireCsrf, async (request, response) => {
  const schema = z.object({
    size: z.enum(["SQUARE_50", "RECTANGLE_63_89"]).optional(),
    pieces: z.number().int().min(1).max(100).optional(),
    price: z.number().int().min(0).optional(),
    shippingFee: z.number().int().min(0).optional(),
    active: z.boolean().optional(),
    order: z.number().int().min(0).optional()
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid bundle details." });
  try {
    const bundle = await prisma.magnetBundle.update({
      where: { id: request.params.id },
      data: parsed.data
    });
    response.json({ bundle });
  } catch {
    response.status(404).json({ error: "Bundle not found." });
  }
});

app.post("/api/admin/bundles/:id/duplicate", requireAdmin, requireCsrf, async (request, response) => {
  try {
    const bundle = await prisma.magnetBundle.findUnique({ where: { id: request.params.id } });
    if (!bundle) return response.status(404).json({ error: "Bundle not found." });
    let duplicatePieces = bundle.pieces;
    let duplicate;
    for (let candidate = 1; candidate <= 1000; candidate += 1) {
      duplicate = await prisma.magnetBundle.findUnique({
        where: { size_pieces: { size: bundle.size, pieces: duplicatePieces } }
      });
      if (!duplicate) break;
      duplicatePieces += 1;
    }
    duplicate = await prisma.magnetBundle.create({
      data: {
        size: bundle.size,
        pieces: duplicatePieces,
        price: bundle.price,
        shippingFee: bundle.shippingFee,
        active: false,
        order: bundle.order + 1
      }
    });
    response.status(201).json({ bundle: duplicate });
  } catch {
    response.status(500).json({ error: "Could not duplicate bundle." });
  }
});

app.delete("/api/admin/bundles/:id", requireAdmin, requireCsrf, async (request, response) => {
  try {
    await prisma.magnetBundle.delete({ where: { id: request.params.id } });
    response.status(204).end();
  } catch {
    response.status(404).json({ error: "Bundle not found." });
  }
});

app.get("/api/admin/events", requireAdmin, async (_request, response) => {
  const settings = await prisma.eventSettings.findUnique({
    where: { id: "default" },
    include: {
      packages: { orderBy: { order: "asc" }, include: { tiers: { orderBy: { minPieces: "asc" } } } }
    }
  });
  const bookings = await prisma.booking.findMany({
    where: { type: "EVENT" },
    orderBy: { createdAt: "desc" },
    take: 100
  });
  response.json({ settings, bookings });
});

app.patch("/api/admin/events", requireAdmin, requireCsrf, async (request, response) => {
  const schema = z.object({
    advancePercent: z.number().int().min(0).max(100).optional(),
    travelFee: z.number().int().min(0).optional(),
    baseCity: z.string().max(100).optional(),
    extraPiecePrice: z.number().int().min(0).optional(),
    eventTypes: z.array(z.string()).optional(),
    faq: z.array(z.object({ question: z.string(), answer: z.string() })).optional(),
    blockedDates: z.array(z.string()).optional()
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid event settings." });
  const settings = await prisma.eventSettings.upsert({
    where: { id: "default" },
    update: parsed.data,
    create: { id: "default", ...parsed.data }
  });
  response.json({ settings });
});

app.get("/api/admin/photos", requireAdmin, async (_request, response) => {
  const request = _request;
  const search = z.string().trim().max(200).optional().parse(request.query.search);
  const status = z.enum(["all", "linked", "unlinked", "expired", "active"]).optional().parse(request.query.status) || "all";
  const page = z.coerce.number().int().min(1).max(100000).optional().parse(request.query.page) || 1;
  const limit = z.coerce.number().int().min(1).max(60).optional().parse(request.query.limit) || 24;
  const now = new Date();

  const searchFilter = search ? {
    OR: [
      { id: { contains: search, mode: "insensitive" } },
      { publicId: { contains: search, mode: "insensitive" } },
      {
        orderItem: {
          is: {
            order: {
              OR: [
                { code: { contains: search, mode: "insensitive" } },
                { phone: { contains: search } }
              ]
            }
          }
        }
      }
    ]
  } : {};

  let statusFilter = {};
  if (status === "linked") statusFilter = { orderItemId: { not: null } };
  if (status === "unlinked") statusFilter = { orderItemId: null };
  if (status === "expired") statusFilter = { deleteAfterAt: { lte: now } };
  if (status === "active") statusFilter = {
    OR: [
      { deleteAfterAt: null },
      { deleteAfterAt: { gt: now } }
    ]
  };

  const where = {
    AND: [searchFilter, statusFilter]
  };

  const [expiredCount, activeCount, linkedCount, unlinkedCount, total, uploads] = await Promise.all([
    prisma.upload.count({ where: { deleteAfterAt: { lte: now } } }),
    prisma.upload.count({
      where: {
        OR: [
          { deleteAfterAt: null },
          { deleteAfterAt: { gt: now } }
        ]
      }
    }),
    prisma.upload.count({ where: { orderItemId: { not: null } } }),
    prisma.upload.count({ where: { orderItemId: null } }),
    prisma.upload.count({ where }),
    prisma.upload.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        orderItem: {
          include: {
            order: {
              select: { id: true, code: true, phone: true, name: true, status: true }
            }
          }
        }
      }
    })
  ]);

  const photos = uploads.map((upload) => {
    const expired = upload.deleteAfterAt ? upload.deleteAfterAt <= now : false;
    const linked = Boolean(upload.orderItemId);
    const baseOptions = {
      secure: true,
      sign_url: true,
      type: "authenticated"
    };
    return {
      id: upload.id,
      publicId: upload.publicId,
      createdAt: upload.createdAt,
      deleteAfterAt: upload.deleteAfterAt,
      order: upload.order,
      linked,
      expired,
      status: expired ? "expired" : linked ? "linked" : "unlinked",
      orderItem: upload.orderItem
        ? {
            id: upload.orderItem.id,
            name: upload.orderItem.name,
            quantity: upload.orderItem.quantity,
            order: upload.orderItem.order
          }
        : null,
      previewUrl: process.env.CLOUDINARY_CLOUD_NAME
        ? cloudinary.url(upload.publicId, {
            ...baseOptions,
            transformation: [
              { width: 700, height: 700, crop: "limit" },
              { quality: "auto", fetch_format: "auto" }
            ]
          })
        : null,
      downloadUrl: process.env.CLOUDINARY_CLOUD_NAME
        ? cloudinary.url(upload.publicId, {
            ...baseOptions,
            flags: "attachment",
            format: "jpg"
          })
        : null
    };
  });

  response.json({
    expiredCount,
    activeCount,
    linkedCount,
    unlinkedCount,
    total,
    page,
    limit,
    pages: Math.max(1, Math.ceil(total / limit)),
    photos
  });
});

app.post("/api/admin/workshops", requireAdmin, requireCsrf, async (request, response) => {
  const schema = z.object({
    title: z.string().trim().min(1).max(160).optional(),
    description: z.string().max(5000).optional(),
    posterImage: z.string().trim().max(500).optional(),
    posterPublicId: z.string().trim().max(255).optional(),
    date: z.string().datetime(),
    startTime: z.string().trim().max(20).optional(),
    endTime: z.string().trim().max(20).optional(),
    venue: z.string().trim().min(2).max(200),
    seats: z.number().int().min(1).max(100000),
    price: z.number().int().min(0),
    active: z.boolean().default(true)
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid workshop details." });
  const workshop = await prisma.workshop.create({
    data: {
      title: parsed.data.title || "Workshop",
      slug: await generateUniqueSlug(prisma.workshop, parsed.data.title || parsed.data.venue),
      description: parsed.data.description || "",
      posterImage: parsed.data.posterImage || "",
      posterPublicId: parsed.data.posterPublicId || "",
      date: new Date(parsed.data.date),
      startTime: parsed.data.startTime || "",
      endTime: parsed.data.endTime || "",
      venue: parsed.data.venue,
      seats: parsed.data.seats,
      price: parsed.data.price,
      active: parsed.data.active
    }
  });
  response.status(201).json({ workshop });
});

app.patch("/api/admin/workshops/:id", requireAdmin, requireCsrf, async (request, response) => {
  const schema = z.object({
    title: z.string().trim().min(1).max(160).optional(),
    slug: z.string().trim().min(1).max(160).optional(),
    description: z.string().max(5000).optional(),
    posterImage: z.string().trim().max(500).optional(),
    posterPublicId: z.string().trim().max(255).optional(),
    date: z.string().datetime().optional(),
    startTime: z.string().trim().max(20).optional(),
    endTime: z.string().trim().max(20).optional(),
    venue: z.string().trim().min(1).max(200).optional(),
    seats: z.number().int().min(1).optional(),
    price: z.number().int().min(0).optional(),
    active: z.boolean().optional()
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid workshop details." });
  try {
    const workshop = await prisma.workshop.update({
      where: { id: request.params.id },
      data: {
        ...parsed.data,
        ...(parsed.data.date ? { date: new Date(parsed.data.date) } : {})
      }
    });

    app.post("/api/admin/workshops/:id/duplicate", requireAdmin, requireCsrf, async (request, response) => {
      try {
        const workshop = await prisma.workshop.findUnique({ where: { id: request.params.id } });
        if (!workshop) return response.status(404).json({ error: "Workshop not found." });
        const slug = await generateUniqueSlug(prisma.workshop, `${workshop.title} Copy`);
        const duplicate = await prisma.workshop.create({
          data: {
            title: `${workshop.title} Copy`,
            slug,
            description: workshop.description,
            posterImage: workshop.posterImage,
            posterPublicId: workshop.posterPublicId,
            date: workshop.date,
            startTime: workshop.startTime,
            endTime: workshop.endTime,
            venue: workshop.venue,
            seats: workshop.seats,
            price: workshop.price,
            active: false
          }
        });
        response.status(201).json({ workshop: duplicate });
      } catch {
        response.status(500).json({ error: "Could not duplicate workshop." });
      }
    });

    app.delete("/api/admin/workshops/:id", requireAdmin, requireCsrf, async (request, response) => {
      const bookingCount = await prisma.booking.count({ where: { workshopId: request.params.id } });
      if (bookingCount > 0) {
        await prisma.workshop.update({ where: { id: request.params.id }, data: { active: false } });
        return response.json({ hidden: true });
      }
      try {
        await prisma.workshop.delete({ where: { id: request.params.id } });
        response.status(204).end();
      } catch {
        response.status(404).json({ error: "Workshop not found." });
      }
    });

    app.get("/api/admin/dashboard", requireAdmin, async (_request, response) => {
      const [newOrders, paidOrders, newEnquiries, upcomingWorkshops, lowStock, recentOrders] = await Promise.all([
        prisma.order.count({ where: { status: "NEW" } }),
        prisma.order.count({ where: { paymentStatus: "PAID" } }),
        prisma.enquiry.count({ where: { status: "NEW" } }),
        prisma.workshop.count({ where: { active: true, date: { gte: new Date() } } }),
        prisma.product.count({ where: { stockMode: "IN_STOCK", stock: { lte: 5 }, active: true } }),
        prisma.order.findMany({ orderBy: { createdAt: "desc" }, take: 8 })
      ]);
      response.json({ newOrders, paidOrders, newEnquiries, upcomingWorkshops, lowStock, recentOrders });
    });

    app.get("/api/admin/bundles", requireAdmin, async (_request, response) => {
      const bundles = await prisma.magnetBundle.findMany({ orderBy: [{ size: "asc" }, { order: "asc" }] });
      response.json({ bundles });
    });

    app.post("/api/admin/bundles", requireAdmin, requireCsrf, async (request, response) => {
      const schema = z.object({
        size: z.enum(["SQUARE_50", "RECTANGLE_63_89"]),
        pieces: z.number().int().min(1).max(100),
        price: z.number().int().min(0),
        shippingFee: z.number().int().min(0),
        active: z.boolean(),
        order: z.number().int().min(0).default(0)
      });
      const parsed = schema.safeParse(request.body);
      if (!parsed.success) return response.status(400).json({ error: "Invalid bundle details." });
      try {
        const bundle = await prisma.magnetBundle.create({ data: parsed.data });
        response.status(201).json({ bundle });
      } catch {
        response.status(409).json({ error: "This size and piece count already exists." });
      }
    });

    app.patch("/api/admin/bundles/:id", requireAdmin, requireCsrf, async (request, response) => {
      const schema = z.object({
        size: z.enum(["SQUARE_50", "RECTANGLE_63_89"]).optional(),
        pieces: z.number().int().min(1).max(100).optional(),
        price: z.number().int().min(0).optional(),
        shippingFee: z.number().int().min(0).optional(),
        active: z.boolean().optional(),
        order: z.number().int().min(0).optional()
      });
      const parsed = schema.safeParse(request.body);
      if (!parsed.success) return response.status(400).json({ error: "Invalid bundle details." });
      try {
        const bundle = await prisma.magnetBundle.update({
          where: { id: request.params.id },
          data: parsed.data
        });
        response.json({ bundle });
      } catch {
        response.status(404).json({ error: "Bundle not found." });
      }
    });

    app.get("/api/admin/events", requireAdmin, async (_request, response) => {
      const settings = await prisma.eventSettings.findUnique({
        where: { id: "default" },
        include: {
          packages: { orderBy: { order: "asc" }, include: { tiers: { orderBy: { minPieces: "asc" } } } }
        }
      });
      const bookings = await prisma.booking.findMany({
        where: { type: "EVENT" },
        orderBy: { createdAt: "desc" },
        take: 100
      });
      response.json({ settings, bookings });
    });

    app.patch("/api/admin/events", requireAdmin, requireCsrf, async (request, response) => {
      const schema = z.object({
        advancePercent: z.number().int().min(0).max(100).optional(),
        travelFee: z.number().int().min(0).optional(),
        baseCity: z.string().max(100).optional(),
        extraPiecePrice: z.number().int().min(0).optional(),
        eventTypes: z.array(z.string()).optional(),
        faq: z.array(z.object({ question: z.string(), answer: z.string() })).optional(),
        blockedDates: z.array(z.string()).optional()
      });
      const parsed = schema.safeParse(request.body);
      if (!parsed.success) return response.status(400).json({ error: "Invalid event settings." });
      const settings = await prisma.eventSettings.upsert({
        where: { id: "default" },
        update: parsed.data,
        create: { id: "default", ...parsed.data }
      });
      response.json({ settings });
    });

    app.get("/api/admin/photos", requireAdmin, async (_request, response) => {
      const expired = await prisma.upload.count({
        where: { deleteAfterAt: { lte: new Date() } }
      });
      const active = await prisma.upload.count({
        where: { deleteAfterAt: { gt: new Date() } }
      });
      response.json({ expiredCount: expired, activeCount: active });
    });
    response.json({ workshop });
  } catch {
    response.status(404).json({ error: "Workshop not found." });
  }
});

app.post("/api/uploads/register", async (request, response) => {
  if (!(await takeDatabaseRateSlot(request, "upload-register", 30, 15 * 60 * 1000))) {
    return response.status(429).json({ error: "Too many upload attempts. Please try again later." });
  }

  const schema = z.object({
    publicId: z.string().trim().min(1).max(255)
  });
  const parsed = schema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid uploaded photo." });

  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_SECRET) {
    return response.status(503).json({ error: "Cloudinary is not configured." });
  }

  try {
    const asset = await cloudinary.api.resource(parsed.data.publicId, {
      type: "authenticated",
      resource_type: "image"
    });
    const assetFolder = asset.folder || asset.asset_folder;
    if (asset.type !== "authenticated" || assetFolder !== "happywrap/customer-photos") {
      return response.status(400).json({ error: "Invalid customer photo asset." });
    }
  } catch {
    return response.status(400).json({ error: "The uploaded photo could not be verified." });
  }

  try {
    const upload = await prisma.upload.create({
      data: {
        publicId: parsed.data.publicId,
        deleteAfterAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      }
    });
    response.status(201).json({ uploadId: upload.id });
  } catch {
    const existing = await prisma.upload.findUnique({ where: { publicId: parsed.data.publicId } });
    if (existing) {
      return response.status(200).json({ uploadId: existing.id });
    }
    response.status(500).json({ error: "Could not register the uploaded photo." });
  }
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
