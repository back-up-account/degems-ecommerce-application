import type { UserRole } from '@prisma/client';

export type AdminPermission =
  | 'catalog.view'
  | 'catalog.manage'
  | 'inventory.adjust'
  | 'orders.view'
  | 'orders.fulfill'
  | 'orders.cancel'
  | 'payments.confirm'
  | 'payments.refund'
  | 'customers.manage'
  | 'customers.view'
  | 'delivery.manage'
  | 'notifications.manage'
  | 'campaigns.manage'
  | 'campaigns.publish'
  | 'banners.manage'
  | 'banners.publish'
  | 'fulfillment.overview'
  | 'packaging.assign'
  | 'packaging.manage'
  | 'dispatch.manage'
  | 'staff.manage'
  | 'security.manage'
  | 'audit.view';

const permissionsByRole: Record<UserRole, ReadonlySet<AdminPermission>> = {
  ADMIN: new Set([
    'catalog.view',
    'catalog.manage',
    'inventory.adjust',
    'orders.view',
    'orders.fulfill',
    'orders.cancel',
    'payments.confirm',
    'payments.refund',
    'customers.manage',
    'customers.view',
    'delivery.manage',
    'notifications.manage',
    'campaigns.manage',
    'campaigns.publish',
    'banners.manage',
    'banners.publish',
    'fulfillment.overview',
    'packaging.assign',
    'packaging.manage',
    'dispatch.manage',
    'staff.manage',
    'security.manage',
    'audit.view',
  ]),
  CATALOG_STAFF: new Set(['catalog.view', 'catalog.manage', 'campaigns.manage', 'banners.manage']),
  INVENTORY_STAFF: new Set(['catalog.view', 'inventory.adjust']),
  FULFILLMENT_STAFF: new Set(['orders.view', 'orders.fulfill']),
  FINANCE_STAFF: new Set(['orders.view', 'payments.confirm', 'payments.refund']),
  PACKAGING_STAFF: new Set(['fulfillment.overview', 'packaging.manage']),
  DISPATCH_MANAGER: new Set(['orders.view', 'fulfillment.overview', 'dispatch.manage']),
  RIDER: new Set(),
  DEMO_ADMIN: new Set([
    'catalog.view',
    'catalog.manage',
    'inventory.adjust',
    'orders.view',
    'orders.fulfill',
    'orders.cancel',
    'payments.confirm',
    'payments.refund',
    'customers.view',
    'delivery.manage',
    'notifications.manage',
    'campaigns.manage',
    'campaigns.publish',
    'banners.manage',
    'banners.publish',
    'fulfillment.overview',
    'packaging.assign',
    'packaging.manage',
    'dispatch.manage',
    'audit.view',
  ]),
  CUSTOMER: new Set(),
};

export const STAFF_ROLES = [
  'CATALOG_STAFF',
  'INVENTORY_STAFF',
  'FULFILLMENT_STAFF',
  'FINANCE_STAFF',
  'PACKAGING_STAFF',
  'DISPATCH_MANAGER',
  'RIDER',
] as const satisfies readonly UserRole[];

const roleDescriptions: Record<UserRole, string> = {
  ADMIN: 'Full store access, including staff roles, customer accounts, and security settings. Reserved for the owner.',
  DEMO_ADMIN: 'Operational access to synthetic demo catalog, promotions, banners, inventory, orders, delivery, and simulated payment/notification workflows. Campaign and banner publishing are available; staff and security controls remain unavailable.',
  CATALOG_STAFF: 'Create and edit listings, prices, promotion drafts, and banner drafts. Cannot publish promotions or storefront content, adjust stock, or manage orders and payments.',
  INVENTORY_STAFF: 'View product identifiers and adjust stock with an audit reason. Cannot edit listings, prices, or orders.',
  FULFILLMENT_STAFF: 'View delivery details and advance order fulfillment. Cannot manage payments, refunds, or cancellations.',
  FINANCE_STAFF: 'View order values and confirm or refund payments. Cannot manage delivery, fulfillment, or cancellations.',
  PACKAGING_STAFF: 'View and update assigned packaging work only. Cannot view general orders, assign staff or riders, or manage payments.',
  DISPATCH_MANAGER: 'View dispatch work, assign riders, and manage handover operations. Cannot confirm payment or change packaging work.',
  RIDER: 'Access only assigned deliveries through rider-specific delivery endpoints.',
  CUSTOMER: 'Storefront access only; no administration permissions.',
};

export function isStaffRole(role: UserRole | null | undefined): role is Exclude<UserRole, 'CUSTOMER'> {
  return Boolean(role && role !== 'CUSTOMER');
}

export function hasAdminPermission(role: UserRole | null | undefined, permission: AdminPermission) {
  return role ? permissionsByRole[role]?.has(permission) ?? false : false;
}

export function getStaffRoleLabel(role: UserRole) {
  const labels: Partial<Record<UserRole, string>> = {
    ADMIN: 'Owner / administrator',
    DEMO_ADMIN: 'Demo administrator (sandbox)',
    CATALOG_STAFF: 'Catalog staff',
    INVENTORY_STAFF: 'Inventory staff',
    FULFILLMENT_STAFF: 'Fulfillment staff',
    FINANCE_STAFF: 'Finance staff',
    PACKAGING_STAFF: 'Packaging staff',
    DISPATCH_MANAGER: 'Dispatch manager',
    RIDER: 'Dispatch rider',
  };
  return labels[role] ?? 'Customer';
}

export function getStaffRoleDescription(role: UserRole) {
  return roleDescriptions[role];
}
