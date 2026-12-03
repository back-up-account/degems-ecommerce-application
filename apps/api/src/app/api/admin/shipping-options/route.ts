import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { authorizeAdminPermission } from '@api/lib/admin-api-auth';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { prisma } from '@api/lib/prisma';
import { pickupLocationInputSchema, shippingSettingsActionSchema } from '@api/lib/shipping-settings-validation';

async function postPickupLocation(request: Request) {
  const authorization = await authorizeAdminPermission('delivery.manage');
  if ('response' in authorization) return authorization.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }

  const parsed = pickupLocationInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: 'Enter valid pickup location details.' }, { status: 400 });
  }

  try {
    const location = await prisma.$transaction(async (transaction) => {
      const created = await transaction.pickupLocation.create({
        data: parsed.data,
        select: { id: true, name: true, active: true },
      });
      await transaction.auditLog.create({
        data: {
          actorId: authorization.userId,
          action: 'shipping.pickup_location.created',
          entityType: 'PickupLocation',
          entityId: created.id,
          details: { name: created.name, active: created.active },
        },
      });
      return created;
    });
    return NextResponse.json({ location }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json({ message: 'A pickup location with that name already exists.' }, { status: 409 });
    }
    throw error;
  }
}

async function patchShippingOptions(request: Request) {
  const authorization = await authorizeAdminPermission('delivery.manage');
  if ('response' in authorization) return authorization.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }

  const parsed = shippingSettingsActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: 'Choose a valid shipping setting or pickup location action.' }, { status: 400 });
  }

  try {
    const result = await prisma.$transaction(async (transaction) => {
      if (parsed.data.action === 'update_settings') {
        const existing = await transaction.shippingSettings.findUniqueOrThrow({ where: { id: 1 } });
        if (existing.freeShippingEnabled === parsed.data.freeShippingEnabled
          && existing.pickupStationsEnabled === parsed.data.pickupStationsEnabled
          && existing.freeShippingThreshold === parsed.data.freeShippingThresholdNaira
          && existing.deliveryDeadlineDays === parsed.data.deliveryDeadlineDays) {
          return { settings: existing };
        }

        const updated = await transaction.shippingSettings.updateMany({
          where: {
            id: 1,
            freeShippingEnabled: existing.freeShippingEnabled,
            pickupStationsEnabled: existing.pickupStationsEnabled,
            freeShippingThreshold: existing.freeShippingThreshold,
            updatedAt: existing.updatedAt,
          },
          data: {
            freeShippingEnabled: parsed.data.freeShippingEnabled,
            pickupStationsEnabled: parsed.data.pickupStationsEnabled,
            freeShippingThreshold: parsed.data.freeShippingThresholdNaira,
            deliveryDeadlineDays: parsed.data.deliveryDeadlineDays,
          },
        });
        if (updated.count !== 1) throw new ShippingOptionsUpdateConflictError();

        const settings = await transaction.shippingSettings.findUniqueOrThrow({ where: { id: 1 } });
        await transaction.auditLog.create({
          data: {
            actorId: authorization.userId,
            action: 'shipping.settings.updated',
            entityType: 'ShippingSettings',
            entityId: '1',
            details: {
              freeShippingEnabled: settings.freeShippingEnabled,
              pickupStationsEnabled: settings.pickupStationsEnabled,
              previousFreeShippingThresholdKobo: existing.freeShippingThreshold,
              freeShippingThresholdKobo: settings.freeShippingThreshold,
              previousDeliveryDeadlineDays: existing.deliveryDeadlineDays,
              deliveryDeadlineDays: settings.deliveryDeadlineDays,
            },
          },
        });
        return { settings };
      }

      if (parsed.data.action === 'update_pickup_location') {
        const existing = await transaction.pickupLocation.findUnique({
          where: { id: parsed.data.locationId },
          select: { id: true, name: true, updatedAt: true },
        });
        if (!existing) return null;

        const updated = await transaction.pickupLocation.updateMany({
          where: { id: existing.id, updatedAt: existing.updatedAt },
          data: {
            name: parsed.data.name,
            address: parsed.data.address,
            phone: parsed.data.phone,
            email: parsed.data.email,
            instructions: parsed.data.instructions,
            openingHours: parsed.data.openingHours,
            latitude: parsed.data.latitude,
            longitude: parsed.data.longitude,
          },
        });
        if (updated.count !== 1) throw new ShippingOptionsUpdateConflictError();
        await transaction.auditLog.create({
          data: {
            actorId: authorization.userId,
            action: 'shipping.pickup_location.updated',
            entityType: 'PickupLocation',
            entityId: existing.id,
            details: { previousName: existing.name, name: parsed.data.name },
          },
        });
        return { location: { id: existing.id, name: parsed.data.name } };
      }

      const existing = await transaction.pickupLocation.findUnique({
        where: { id: parsed.data.locationId },
        select: { id: true, name: true, active: true, updatedAt: true },
      });
      if (!existing) return null;
      if (existing.active === parsed.data.active) return { location: existing };

      const updated = await transaction.pickupLocation.updateMany({
        where: { id: existing.id, active: existing.active, updatedAt: existing.updatedAt },
        data: { active: parsed.data.active },
      });
      if (updated.count !== 1) throw new ShippingOptionsUpdateConflictError();
      await transaction.auditLog.create({
        data: {
          actorId: authorization.userId,
          action: parsed.data.active
            ? 'shipping.pickup_location.activated'
            : 'shipping.pickup_location.deactivated',
          entityType: 'PickupLocation',
          entityId: existing.id,
          details: { name: existing.name, active: parsed.data.active },
        },
      });
      return { location: { ...existing, active: parsed.data.active } };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (!result) return NextResponse.json({ message: 'Pickup location not found.' }, { status: 404 });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json({ message: 'A pickup location with that name already exists.' }, { status: 409 });
    }
    if (error instanceof ShippingOptionsUpdateConflictError
      || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034')) {
      return NextResponse.json({ message: 'Shipping options changed at the same time. Reload and try again.' }, { status: 409 });
    }
    throw error;
  }
}

class ShippingOptionsUpdateConflictError extends Error {}

export const POST = instrumentHttpHandler('/api/admin/shipping-options', 'POST', postPickupLocation);
export const PATCH = instrumentHttpHandler('/api/admin/shipping-options', 'PATCH', patchShippingOptions);
