import { describe, expect, it } from 'vitest';
import { canAuthenticateDemoAccount, getDemoAccountEmail } from '@api/lib/demo-auth';

describe('demo authentication account guards', () => {
  it('uses isolated demo account emails without exposing credentials', () => {
    expect(getDemoAccountEmail('customer', {})).toBe('demo@store.com');
    expect(getDemoAccountEmail('admin', { DEMO_ADMIN_EMAIL: 'Demo-Admin@Example.test' })).toBe('demo-admin@example.test');
    expect(getDemoAccountEmail('rider', { DEMO_RIDER_EMAIL: 'Demo-Rider@Example.test' })).toBe('demo-rider@example.test');
    expect(getDemoAccountEmail('customer', { DEMO_CUSTOMER_EMAIL: 'invalid' })).toBeNull();
  });

  it('allows only enabled, marked demo accounts with the requested role', () => {
    const activeCustomer = {
      role: 'CUSTOMER' as const,
      isDemo: true,
      disabledAt: null,
      emailVerified: new Date(),
    };
    const activeAdmin = { ...activeCustomer, role: 'DEMO_ADMIN' as const };
    const activeRider = { ...activeCustomer, role: 'RIDER' as const };

    expect(canAuthenticateDemoAccount('customer', activeCustomer)).toBe(true);
    expect(canAuthenticateDemoAccount('admin', activeAdmin)).toBe(true);
    expect(canAuthenticateDemoAccount('admin', activeCustomer)).toBe(false);
    expect(canAuthenticateDemoAccount('rider', activeRider)).toBe(true);
    expect(canAuthenticateDemoAccount('rider', activeCustomer)).toBe(false);
    expect(canAuthenticateDemoAccount('customer', { ...activeCustomer, isDemo: false })).toBe(false);
    expect(canAuthenticateDemoAccount('customer', { ...activeCustomer, disabledAt: new Date() })).toBe(false);
    expect(canAuthenticateDemoAccount('customer', { ...activeCustomer, emailVerified: null })).toBe(false);
  });
});
