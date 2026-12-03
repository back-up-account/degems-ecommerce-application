import type { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '@api/lib/prisma';
import type { GuestCheckoutDetails } from '@api/lib/checkout-validation';
import { calculateDeliveryCalendarRange } from '@api/lib/delivery-estimate';

type DeliveryDatabase = Pick<PrismaClient, 'deliveryZone' | 'shippingSettings' | 'pickupLocation'>
  | Pick<Prisma.TransactionClient, 'deliveryZone' | 'shippingSettings' | 'pickupLocation'>;

export type ActiveDeliveryZone = {
  id: string;
  name: string;
  deliveryFee: number;
  estimatedDeliveryMinBusinessDays: number | null;
  estimatedDeliveryMaxBusinessDays: number | null;
};

export type DeliveryEstimate = {
  minBusinessDays: number;
  maxBusinessDays: number;
};

export type PickupLocationSummary = {
  id: string;
  name: string;
  address: string;
  phone: string;
  email: string | null;
  instructions: string | null;
  openingHours: string;
};

export type ShippingSettingsSummary = {
  freeShippingEnabled: boolean;
  pickupStationsEnabled: boolean;
  freeShippingThreshold: number;
};

export class DeliveryZoneUnavailableError extends Error {
  constructor() {
    super('That delivery area is no longer available. Choose another option.');
    this.name = 'DeliveryZoneUnavailableError';
  }
}

export class PickupLocationUnavailableError extends Error {
  constructor(message = 'That pickup location is no longer available. Choose another option.') {
    super(message);
    this.name = 'PickupLocationUnavailableError';
  }
}

export function calculateDoorDeliveryFee(
  baseFee: number,
  subtotal: number,
  settings: ShippingSettingsSummary,
) {
  return settings.freeShippingEnabled && subtotal >= settings.freeShippingThreshold ? 0 : baseFee;
}

export function formatDeliveryEstimate(estimate: DeliveryEstimate) {
  if (estimate.minBusinessDays === estimate.maxBusinessDays) {
    return `${estimate.minBusinessDays} business ${estimate.minBusinessDays === 1 ? 'day' : 'days'}`;
  }
  return `${estimate.minBusinessDays}-${estimate.maxBusinessDays} business days`;
}

export async function listActiveDeliveryZones(): Promise<ActiveDeliveryZone[]> {
  return prisma.deliveryZone.findMany({
    where: { active: true },
    select: {
      id: true,
      name: true,
      deliveryFee: true,
      estimatedDeliveryEnabled: true,
      estimatedDeliveryMinBusinessDays: true,
      estimatedDeliveryMaxBusinessDays: true,
    },
    orderBy: { name: 'asc' },
  }).then((zones) => zones.map((zone) => ({
    id: zone.id,
    name: zone.name,
    deliveryFee: zone.deliveryFee,
    estimatedDeliveryMinBusinessDays: zone.estimatedDeliveryEnabled
      ? zone.estimatedDeliveryMinBusinessDays
      : null,
    estimatedDeliveryMaxBusinessDays: zone.estimatedDeliveryEnabled
      ? zone.estimatedDeliveryMaxBusinessDays
      : null,
  })));
}

export async function getShippingOptions() {
  const settings = await prisma.shippingSettings.findUniqueOrThrow({ where: { id: 1 } });
  const [zones, pickupLocations] = await Promise.all([
    listActiveDeliveryZones(),
    settings.pickupStationsEnabled
      ? prisma.pickupLocation.findMany({
        where: { active: true },
        select: {
          id: true,
          name: true,
          address: true,
          phone: true,
          email: true,
          instructions: true,
          openingHours: true,
        },
        orderBy: { name: 'asc' },
      })
      : Promise.resolve([]),
  ]);
  return {
    zones,
    settings: {
      freeShippingEnabled: settings.freeShippingEnabled,
      pickupStationsEnabled: settings.pickupStationsEnabled,
      freeShippingThreshold: settings.freeShippingThreshold,
    },
    pickupLocations,
  };
}

export async function quoteDelivery(
  customer: GuestCheckoutDetails,
  database: DeliveryDatabase = prisma,
  subtotal = 0,
  now = new Date(),
) {
  const settings = await database.shippingSettings.findUniqueOrThrow({ where: { id: 1 } });

  if (customer.deliveryMethod === 'pickup') {
    let pickupLocation: PickupLocationSummary | null = null;
    if (customer.pickupLocationId) {
      if (!settings.pickupStationsEnabled) throw new PickupLocationUnavailableError();
      pickupLocation = await database.pickupLocation.findFirst({
        where: { id: customer.pickupLocationId, active: true },
        select: {
          id: true,
          name: true,
          address: true,
          phone: true,
          email: true,
          instructions: true,
          openingHours: true,
        },
      });
      if (!pickupLocation) throw new PickupLocationUnavailableError();
    } else if (settings.pickupStationsEnabled && await database.pickupLocation.count({ where: { active: true } }) > 0) {
      throw new PickupLocationUnavailableError('Choose an available pickup location.');
    }

    return {
      deliveryMethod: 'pickup' as const,
      deliveryFee: 0,
      deliveryZoneId: null,
      deliveryZoneName: null,
      deliveryAddress: null,
      pickupLocationId: pickupLocation?.id ?? null,
      pickupLocationSnapshot: pickupLocation,
      freeShippingApplied: false,
      estimatedDeliveryMinBusinessDays: null,
      estimatedDeliveryMaxBusinessDays: null,
      estimatedDeliveryStartDate: null,
      estimatedDeliveryEndDate: null,
    };
  }

  const zone = await database.deliveryZone.findFirst({
    where: { id: customer.deliveryZoneId, active: true },
    select: {
      id: true,
      name: true,
      deliveryFee: true,
      estimatedDeliveryEnabled: true,
      estimatedDeliveryMinBusinessDays: true,
      estimatedDeliveryMaxBusinessDays: true,
    },
  });
  if (!zone) throw new DeliveryZoneUnavailableError();
  const deliveryFee = calculateDoorDeliveryFee(zone.deliveryFee, subtotal, settings);
  const estimate = zone.estimatedDeliveryEnabled
    ? calculateDeliveryCalendarRange(
      zone.estimatedDeliveryMinBusinessDays,
      zone.estimatedDeliveryMaxBusinessDays,
      now,
    )
    : null;

  return {
    deliveryMethod: 'door_delivery' as const,
    deliveryFee,
    deliveryZoneId: zone.id,
    deliveryZoneName: zone.name,
    deliveryAddress: customer.deliveryAddress,
    pickupLocationId: null,
    pickupLocationSnapshot: null,
    freeShippingApplied: deliveryFee === 0 && zone.deliveryFee > 0,
    estimatedDeliveryMinBusinessDays: zone.estimatedDeliveryEnabled
      ? zone.estimatedDeliveryMinBusinessDays
      : null,
    estimatedDeliveryMaxBusinessDays: zone.estimatedDeliveryEnabled
      ? zone.estimatedDeliveryMaxBusinessDays
      : null,
    estimatedDeliveryStartDate: estimate?.startDate ?? null,
    estimatedDeliveryEndDate: estimate?.endDate ?? null,
  };
}
