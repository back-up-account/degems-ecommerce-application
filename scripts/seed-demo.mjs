import nextEnv from '@next/env';
import { PrismaClient, UserRole } from '@prisma/client';

const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd(), process.env.NODE_ENV !== 'production', true);

if (process.env.DEMO_MODE !== 'true') {
  throw new Error('Refusing to seed demo accounts unless DEMO_MODE=true.');
}
if (process.env.CHECKOUT_ORDERS_ENABLED === 'true') {
  throw new Error('Refusing to seed demo accounts while production checkout is enabled.');
}

if (!isIsolatedDemoEnvironment(process.env)) {
  throw new Error('Refusing to seed demo accounts; DATABASE_URL must target an isolated degems_demo_<suffix> database with outbound mail/webhooks disabled.');
}

const customerEmail = (process.env.DEMO_CUSTOMER_EMAIL ?? 'demo@store.com').trim().toLowerCase();
const adminEmail = (process.env.DEMO_ADMIN_EMAIL ?? 'demo-admin@store.com').trim().toLowerCase();
const riderEmail = (process.env.DEMO_RIDER_EMAIL ?? 'demo-rider@store.com').trim().toLowerCase();
if (!isValidEmail(customerEmail) || !isValidEmail(adminEmail) || !isValidEmail(riderEmail)
  || new Set([customerEmail, adminEmail, riderEmail]).size !== 3) {
  throw new Error('DEMO_CUSTOMER_EMAIL, DEMO_ADMIN_EMAIL, and DEMO_RIDER_EMAIL must be distinct valid email addresses.');
}

const prisma = new PrismaClient();
try {
  const customer = await upsertDemoUser(customerEmail, 'DEGEMS Demo Customer', UserRole.CUSTOMER);
  await upsertDemoUser(adminEmail, 'DEGEMS Demo Admin', UserRole.DEMO_ADMIN);
  const rider = await upsertDemoUser(riderEmail, 'DEGEMS Demo Rider', UserRole.RIDER);
  await prisma.dispatchRider.upsert({
    where: { userId: rider.id },
    create: {
      userId: rider.id,
      name: 'DEGEMS Demo Rider',
      phone: '+2348000000000',
      active: true,
      vehicleType: 'Demo motorcycle',
      vehiclePlate: 'DEMO-RIDER-1',
    },
    update: {
      name: 'DEGEMS Demo Rider',
      phone: '+2348000000000',
      active: true,
      vehicleType: 'Demo motorcycle',
      vehiclePlate: 'DEMO-RIDER-1',
    },
  });
  const category = await prisma.category.upsert({
    where: { slug: 'demo-home' },
    create: {
      name: 'Demo Home',
      slug: 'demo-home',
      description: 'Synthetic catalog fixtures for the isolated DEGEMS demo.',
    },
    update: {
      name: 'Demo Home',
      description: 'Synthetic catalog fixtures for the isolated DEGEMS demo.',
    },
  });
  const product = await prisma.product.upsert({
    where: { sku: 'DEMO-LAMP-001' },
    create: {
      name: 'Demo Ceramic Table Lamp',
      slug: 'demo-ceramic-table-lamp',
      shortDescription: 'A sample product for trying the DEGEMS demo storefront.',
      description: 'Synthetic demo catalog item. It is not a real product listing.',
      price: 1_500_000,
      image: 'https://images.unsplash.com/photo-1507473885765-e6ed057f782c',
      sku: 'DEMO-LAMP-001',
      stock: 25,
      featured: true,
      published: true,
      categoryId: category.id,
    },
    update: {
      name: 'Demo Ceramic Table Lamp',
      shortDescription: 'A sample product for trying the DEGEMS demo storefront.',
      description: 'Synthetic demo catalog item. It is not a real product listing.',
      price: 1_500_000,
      featured: true,
      published: true,
      categoryId: category.id,
    },
  });
  const zone = await prisma.deliveryZone.upsert({
    where: { name: 'Demo Delivery Zone' },
    create: {
      name: 'Demo Delivery Zone',
      deliveryFee: 150_000,
      estimatedDeliveryEnabled: true,
      estimatedDeliveryMinBusinessDays: 1,
      estimatedDeliveryMaxBusinessDays: 3,
      active: true,
    },
    update: {
      deliveryFee: 150_000,
      estimatedDeliveryEnabled: true,
      estimatedDeliveryMinBusinessDays: 1,
      estimatedDeliveryMaxBusinessDays: 3,
      active: true,
    },
  });
  await prisma.pickupLocation.upsert({
    where: { name: 'DEGEMS Demo Pickup Point' },
    create: {
      name: 'DEGEMS Demo Pickup Point',
      address: '1 Demo Street, Demo District',
      phone: '+2348000000000',
      instructions: 'Synthetic pickup location. No physical collection is available.',
      openingHours: 'Demo only - no physical opening hours.',
      active: true,
    },
    update: {
      address: '1 Demo Street, Demo District',
      phone: '+2348000000000',
      instructions: 'Synthetic pickup location. No physical collection is available.',
      openingHours: 'Demo only - no physical opening hours.',
      active: true,
    },
  });
  await prisma.shippingSettings.upsert({
    where: { id: 1 },
    create: { id: 1, pickupStationsEnabled: true },
    update: { pickupStationsEnabled: true },
  });

  const seededOrder = await prisma.order.findUnique({
    where: { idempotencyKey: 'demo-seed-delivered-order-v1' },
    select: { id: true },
  });
  if (!seededOrder) {
    const total = product.price + zone.deliveryFee;
    await prisma.order.create({
      data: {
        userId: customer.id,
        idempotencyKey: 'demo-seed-delivered-order-v1',
        customerName: customer.name,
        customerEmail: customer.email,
        customerPhone: '+2348000000000',
        deliveryMethod: 'door_delivery',
        deliveryFee: zone.deliveryFee,
        deliveryZoneId: zone.id,
        deliveryZoneName: zone.name,
        deliveryAddress: '1 Demo Street, Demo District',
        status: 'delivered',
        total,
        items: {
          create: {
            productId: product.id,
            name: product.name,
            quantity: 1,
            unitPrice: product.price,
          },
        },
        payment: {
          create: {
            method: 'demo',
            reference: 'DEMO-ORDER-PAID-001',
            status: 'confirmed',
            amount: total,
            provider: 'demo',
            confirmedAt: new Date('2026-01-15T10:00:00.000Z'),
          },
        },
      },
    });
  }

  console.info('Synthetic demo accounts, catalog, delivery zone, and order are ready.');
} finally {
  await prisma.$disconnect();
}

async function upsertDemoUser(email, name, role) {
  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true, isDemo: true },
  });
  if (existing && !existing.isDemo) {
    throw new Error(`Refusing to replace non-demo account ${email}.`);
  }
  return prisma.user.upsert({
    where: { email },
    create: {
      email,
      name,
      role,
      isDemo: true,
      emailVerified: new Date(),
    },
    update: {
      name,
      role,
      isDemo: true,
      emailVerified: new Date(),
      disabledAt: null,
      password: null,
      mfaSecret: null,
      mfaEnabledAt: null,
      mfaLastStep: null,
      staffSetupRequired: false,
      staffSetupExpiresAt: null,
      authVersion: { increment: 1 },
    },
  });
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isIsolatedDemoEnvironment(env) {
  if (env.DEMO_MODE !== 'true'
    || env.CHECKOUT_ORDERS_ENABLED !== undefined && env.CHECKOUT_ORDERS_ENABLED !== 'false'
    || env.NOTIFICATION_WEBHOOK_URL?.trim()) return false;
  if (['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM']
    .some((name) => env[name]?.trim())) return false;
  if (['DEGEMS_BANK_NAME', 'DEGEMS_BANK_ACCOUNT_NAME', 'DEGEMS_BANK_ACCOUNT_NUMBER']
    .some((name) => env[name]?.trim())) return false;
  try {
    const url = new URL(env.DATABASE_URL ?? '');
    return ['postgres:', 'postgresql:'].includes(url.protocol)
      && /^degems_demo_[a-z0-9_]+$/.test(decodeURIComponent(url.pathname.slice(1)));
  } catch {
    return false;
  }
}
