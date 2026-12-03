import { describe, expect, it } from 'vitest';
import { hasAdminPermission } from '@api/lib/admin-permissions';

describe('fulfillment role permissions', () => {
  it('grants packaging staff only packaging operations', () => {
    expect(hasAdminPermission('PACKAGING_STAFF', 'packaging.manage')).toBe(true);
    expect(hasAdminPermission('PACKAGING_STAFF', 'packaging.assign')).toBe(false);
    expect(hasAdminPermission('PACKAGING_STAFF', 'dispatch.manage')).toBe(false);
    expect(hasAdminPermission('PACKAGING_STAFF', 'orders.view')).toBe(false);
  });

  it('reserves packaging assignment for administrators and isolated demo administration', () => {
    expect(hasAdminPermission('ADMIN', 'packaging.assign')).toBe(true);
    expect(hasAdminPermission('DEMO_ADMIN', 'packaging.assign')).toBe(true);
    expect(hasAdminPermission('DISPATCH_MANAGER', 'packaging.assign')).toBe(false);
  });

  it('grants dispatch managers access to the administrative dispatch API', () => {
    expect(hasAdminPermission('DISPATCH_MANAGER', 'dispatch.manage')).toBe(true);
    expect(hasAdminPermission('DISPATCH_MANAGER', 'packaging.manage')).toBe(false);
    expect(hasAdminPermission('DISPATCH_MANAGER', 'staff.manage')).toBe(false);
  });

  it('keeps rider roles out of every administrator permission surface', () => {
    expect(hasAdminPermission('RIDER', 'fulfillment.overview')).toBe(false);
    expect(hasAdminPermission('RIDER', 'orders.view')).toBe(false);
    expect(hasAdminPermission('RIDER', 'dispatch.manage')).toBe(false);
    expect(hasAdminPermission('RIDER', 'packaging.manage')).toBe(false);
    expect(hasAdminPermission('RIDER', 'staff.manage')).toBe(false);
  });

  it('keeps demo administration limited to sandbox operations', () => {
    expect(hasAdminPermission('DEMO_ADMIN', 'fulfillment.overview')).toBe(true);
    expect(hasAdminPermission('DEMO_ADMIN', 'packaging.manage')).toBe(true);
    expect(hasAdminPermission('DEMO_ADMIN', 'dispatch.manage')).toBe(true);
    expect(hasAdminPermission('DEMO_ADMIN', 'staff.manage')).toBe(false);
  });
});
