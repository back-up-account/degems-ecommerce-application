import type { UserRole } from '@prisma/client';
import { z } from 'zod';
import type {
  AdminAuditEvent,
  AdminCustomer,
  AdminDashboardData,
  AdminDeliveryZone,
  AdminOrder,
  AdminPickupLocation,
  AdminProduct,
} from '@api/lib/admin-dashboard-types';
import { prisma } from '@api/lib/prisma';
import { hasAdminPermission } from '@api/lib/admin-permissions';
import { isDemoEnvironment } from '@api/lib/demo-environment';
import { listAdminProducts } from '@api/lib/catalog';
import { calculateDeliveryCalendarRange } from '@api/lib/delivery-estimate';

const pickupLocationSnapshotSchema = z.object({
  name: z.string(),
  address: z.string(),
  phone: z.string(),
  email: z.string().nullable(),
  instructions: z.string().nullable(),
  openingHours: z.string(),
});

export async function getAdminDashboardData(role: UserRole): Promise<AdminDashboardData> {
  const canViewCatalog = hasAdminPermission(role, 'catalog.view');
  const canManageCatalog = hasAdminPermission(role, 'catalog.manage');
  const canAdjustInventory = hasAdminPermission(role, 'inventory.adjust');
  const canViewOrders = hasAdminPermission(role, 'orders.view');
  const canManagePayments = hasAdminPermission(role, 'payments.confirm')
    || hasAdminPermission(role, 'payments.refund');
  const canViewCustomers = hasAdminPermission(role, 'customers.view')
    || hasAdminPermission(role, 'customers.manage');
  const canManageCustomers = hasAdminPermission(role, 'customers.manage');
  const canManageCampaigns = hasAdminPermission(role, 'campaigns.manage');
  const canPublishCampaigns = hasAdminPermission(role, 'campaigns.publish');
  const canManageBanners = hasAdminPermission(role, 'banners.manage');
  const canPublishBanners = hasAdminPermission(role, 'banners.publish');
  const canManagePackaging = hasAdminPermission(role, 'packaging.manage');
  const canAssignPackaging = hasAdminPermission(role, 'packaging.assign');
  const canManageDispatch = hasAdminPermission(role, 'dispatch.manage');
  const canUpdateRider = canManageDispatch;
  const [rawProducts, rawOrders, rawDeliveryZones, rawShippingSettings, rawPickupLocations, rawCustomers, rawAuditEvents] = await Promise.all([
    canViewCatalog ? listAdminProducts() : Promise.resolve([]),
    canViewOrders ? prisma.order.findMany({
      include: {
        items: true,
        payment: canManagePayments ? {
          include: {
            attempts: {
              where: { provider: 'paystack' },
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
            refunds: { orderBy: { createdAt: 'desc' }, take: 10 },
          },
        } : { select: { status: true, confirmedAt: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }) : Promise.resolve([]),
    hasAdminPermission(role, 'delivery.manage') ? prisma.deliveryZone.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        deliveryFee: true,
        active: true,
        estimatedDeliveryEnabled: true,
        estimatedDeliveryMinBusinessDays: true,
        estimatedDeliveryMaxBusinessDays: true,
      },
    }) : Promise.resolve([]),
    hasAdminPermission(role, 'delivery.manage')
      ? prisma.shippingSettings.findUniqueOrThrow({ where: { id: 1 } })
      : Promise.resolve(null),
    hasAdminPermission(role, 'delivery.manage') ? prisma.pickupLocation.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        address: true,
        phone: true,
        email: true,
        instructions: true,
        openingHours: true,
        latitude: true,
        longitude: true,
        active: true,
      },
    }) : Promise.resolve([]),
    canViewCustomers ? prisma.user.findMany({
      where: { role: 'CUSTOMER' },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
        disabledAt: true,
        _count: { select: { orders: true } },
        orders: {
          where: { status: { notIn: ['cancelled', 'expired'] } },
          select: { total: true },
        },
      },
    }) : Promise.resolve([]),
    hasAdminPermission(role, 'audit.view') ? prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        createdAt: true,
        actor: { select: { name: true, email: true } },
      },
    }) : Promise.resolve([]),
  ]);
  const products: AdminProduct[] = rawProducts.map((product) => ({
    id: product.id,
    name: product.name,
    sku: product.sku,
    category: { name: product.category.name, slug: product.category.slug },
    subcategory: product.subcategory,
    brand: product.brand,
    tags: product.tags,
    shortDescription: canManageCatalog ? product.shortDescription : '',
    description: canManageCatalog ? product.description : '',
    price: canManageCatalog ? product.price : 0,
    compareAtPrice: canManageCatalog ? product.compareAtPrice : null,
    image: canManageCatalog ? product.image : '',
    gallery: canManageCatalog && Array.isArray(product.gallery)
      ? product.gallery.filter((image): image is string => typeof image === 'string')
      : [],
    variants: product.variants.map((variant) => ({
      id: variant.id,
      name: variant.name,
      sku: variant.sku,
      price: canManageCatalog ? variant.price : null,
      stock: canAdjustInventory ? variant.stock : 0,
      active: variant.active,
    })),
    stock: canAdjustInventory ? product.stock : 0,
    featured: product.featured,
    published: product.published,
  }));
  const estimateNow = new Date();
  const orders: AdminOrder[] = rawOrders.map((order) => {
    const showDeliveryEstimate = order.status !== 'cancelled' && order.status !== 'expired';
    const estimateAnchor = !showDeliveryEstimate
      ? null
      : order.payment?.confirmedAt ?? estimateNow;
    const estimateDates = estimateAnchor
      && order.estimatedDeliveryMinBusinessDays !== null
      && order.estimatedDeliveryMaxBusinessDays !== null
      ? calculateDeliveryCalendarRange(
        order.estimatedDeliveryMinBusinessDays,
        order.estimatedDeliveryMaxBusinessDays,
        estimateAnchor,
      )
      : null;
    return {
      id: order.id,
      status: order.status,
      deliveryDeadlineAt: order.deliveryDeadlineAt?.toISOString() ?? null,
      total: canManagePayments ? order.total : 0,
      createdAt: order.createdAt.toISOString(),
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      deliveryMethod: order.deliveryMethod,
      deliveryFee: canManagePayments ? order.deliveryFee : 0,
      deliveryZoneName: order.deliveryZoneName,
      deliveryAddress: hasAdminPermission(role, 'orders.fulfill') || role === 'ADMIN'
        ? order.deliveryAddress
        : null,
      estimatedDeliveryMinBusinessDays: showDeliveryEstimate ? order.estimatedDeliveryMinBusinessDays : null,
      estimatedDeliveryMaxBusinessDays: showDeliveryEstimate ? order.estimatedDeliveryMaxBusinessDays : null,
      estimatedDeliveryStartDate: estimateDates?.startDate ?? null,
      estimatedDeliveryEndDate: estimateDates?.endDate ?? null,
      pickupLocationSnapshot: hasAdminPermission(role, 'orders.fulfill') || role === 'ADMIN'
        ? pickupLocationSnapshotSchema.nullable().parse(order.pickupLocationSnapshot)
        : null,
      dispatchProvider: hasAdminPermission(role, 'orders.fulfill') || role === 'ADMIN'
        ? order.dispatchProvider
        : null,
      dispatchReference: hasAdminPermission(role, 'orders.fulfill') || role === 'ADMIN'
        ? order.dispatchReference
        : null,
      cancellationReason: order.cancellationReason,
      payment: order.payment ? {
        status: order.payment.status,
        ...(canManagePayments && 'reference' in order.payment ? {
          method: 'method' in order.payment ? order.payment.method : null,
          provider: 'provider' in order.payment ? order.payment.provider : null,
          amount: 'amount' in order.payment ? order.payment.amount : undefined,
          reference: order.payment.reference,
          bankTransferReference: order.payment.bankTransferReference,
          refundReference: order.payment.refundReference,
          attempts: 'attempts' in order.payment ? order.payment.attempts.map((attempt) => ({
            reference: attempt.reference,
            providerTransactionId: attempt.providerTransactionId,
            status: attempt.status,
            amount: attempt.amount,
            receivedAmount: attempt.receivedAmount,
            receivedCurrency: attempt.receivedCurrency,
            providerPaidAt: attempt.providerPaidAt?.toISOString() ?? null,
            lastVerifiedAt: attempt.lastVerifiedAt?.toISOString() ?? null,
          })) : [],
          refunds: 'refunds' in order.payment ? order.payment.refunds.map((refund) => ({
            reference: refund.reference,
            amount: refund.amount,
            status: refund.status,
            providerStatus: refund.providerStatus,
            createdAt: refund.createdAt.toISOString(),
            completedAt: refund.completedAt?.toISOString() ?? null,
          })) : [],
        } : {}),
      } : null,
      items: order.items.map((item) => ({
        id: item.id,
        name: item.name,
        variantName: item.variantName,
        quantity: item.quantity,
        unitPrice: canManagePayments ? item.unitPrice : 0,
      })),
    };
  });
  const deliveryZones: AdminDeliveryZone[] = rawDeliveryZones;
  const shippingSettings = rawShippingSettings
    ? {
      freeShippingEnabled: rawShippingSettings.freeShippingEnabled,
      pickupStationsEnabled: rawShippingSettings.pickupStationsEnabled,
      freeShippingThreshold: rawShippingSettings.freeShippingThreshold,
      deliveryDeadlineDays: rawShippingSettings.deliveryDeadlineDays,
    }
    : { freeShippingEnabled: false, pickupStationsEnabled: false, freeShippingThreshold: 5_000_000, deliveryDeadlineDays: 3 };
  const pickupLocations: AdminPickupLocation[] = rawPickupLocations;
  const customers: AdminCustomer[] = rawCustomers.map((customer) => ({
    id: customer.id,
    name: customer.name,
    email: customer.email,
    createdAt: customer.createdAt.toISOString(),
    disabledAt: customer.disabledAt?.toISOString() ?? null,
    orderCount: customer._count.orders,
    spend: 'orders' in customer ? customer.orders.reduce((sum, order) => sum + order.total, 0) : 0,
  }));
  const auditEvents: AdminAuditEvent[] = rawAuditEvents.map((event) => ({
    id: event.id,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId,
    actorLabel: event.actor
      ? event.actor.name
        ? `${event.actor.name} (${event.actor.email})`
        : event.actor.email
      : 'System',
    createdAt: event.createdAt.toISOString(),
  }));

  return {
    products,
    orders,
    customers,
    deliveryZones,
    shippingSettings,
    pickupLocations,
    auditEvents,
    permissions: {
      catalog: canViewCatalog,
      orders: canViewOrders,
      customers: canViewCustomers,
      delivery: hasAdminPermission(role, 'delivery.manage'),
      notifications: hasAdminPermission(role, 'notifications.manage'),
      fulfillment: hasAdminPermission(role, 'fulfillment.overview'),
      campaigns: canManageCampaigns,
      operations: canManagePayments || canManageCatalog || canManageCampaigns,
      banners: canManageBanners,
      staff: hasAdminPermission(role, 'staff.manage'),
      security: hasAdminPermission(role, 'security.manage'),
      audit: hasAdminPermission(role, 'audit.view'),
    },
    canManageCatalog,
    canAdjustInventory,
    canFulfill: hasAdminPermission(role, 'orders.fulfill'),
    canCancel: hasAdminPermission(role, 'orders.cancel'),
    canManagePayments,
    canViewOrderValues: canManagePayments,
    canViewDeliveryAddress: hasAdminPermission(role, 'orders.fulfill') || role === 'ADMIN',
    canManageCustomers,
    canManageCampaigns,
    canPublishCampaigns,
    canManageBanners,
    canPublishBanners,
    canManagePackaging,
    canAssignPackaging,
    canManageDispatch,
    canUpdateRider,
    demoMode: isDemoEnvironment(),
  };
}
