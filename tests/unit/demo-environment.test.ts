import { describe, expect, it } from 'vitest';
import { getDemoEnvironmentErrors, isDemoEnvironment } from '@api/lib/demo-environment';
import { getProductionEnvironmentErrors } from '@api/lib/production-config';

const demoEnvironment: Record<string, string | undefined> = {
  DEMO_MODE: 'true',
  DEMO_CHECKOUT_ENABLED: 'true',
  DATABASE_URL: 'postgresql://demo:secret@db.example.test/degems_demo_preview',
  NEXTAUTH_SECRET: 'n'.repeat(32),
  NEXTAUTH_URL: 'https://demo.example.test',
  ADMIN_MFA_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
  METRICS_BEARER_TOKEN: 'm'.repeat(32),
  ORDER_EXPIRY_SECRET: 'o'.repeat(32),
  NOTIFICATION_WORKER_SECRET: 'w'.repeat(32),
};

describe('isolated demo environment', () => {
  it('accepts a separate demo database with checkout enabled only through the demo flag', () => {
    expect(isDemoEnvironment(demoEnvironment)).toBe(true);
    expect(getDemoEnvironmentErrors(demoEnvironment)).toEqual([]);
  });

  it('rejects production databases and outbound notification providers', () => {
    expect(isDemoEnvironment({ ...demoEnvironment, DATABASE_URL: 'postgresql://store@db/store' })).toBe(false);
    expect(isDemoEnvironment({ ...demoEnvironment, SMTP_HOST: 'mail.example.test' })).toBe(false);
    expect(isDemoEnvironment({ ...demoEnvironment, NOTIFICATION_WEBHOOK_URL: 'https://example.test/hook' })).toBe(false);
    expect(isDemoEnvironment({ ...demoEnvironment, DEGEMS_BANK_ACCOUNT_NUMBER: '0123456789' })).toBe(false);
    expect(isDemoEnvironment({ ...demoEnvironment, CHECKOUT_ORDERS_ENABLED: 'true' })).toBe(false);
  });

  it('fails closed if standard checkout is enabled in the demo runtime', () => {
    const errors = getDemoEnvironmentErrors({
      ...demoEnvironment,
      CHECKOUT_ORDERS_ENABLED: 'true',
    });

    expect(errors).toContain(
      'Keep CHECKOUT_ORDERS_ENABLED false in demo deployments; use DEMO_CHECKOUT_ENABLED for isolated demo orders.',
    );
    expect(isDemoEnvironment({ ...demoEnvironment, CHECKOUT_ORDERS_ENABLED: 'true' })).toBe(false);
  });

  it('validates demo mode with production settings and permits the non-email demo workflow', async () => {
    await expect(getProductionEnvironmentErrors(demoEnvironment)).resolves.toEqual([]);
  });

  it('requires expiry handling before demo orders can be enabled', () => {
    expect(getDemoEnvironmentErrors({
      ...demoEnvironment,
      ORDER_EXPIRY_SECRET: undefined,
    })).toContain('DEMO_CHECKOUT_ENABLED requires ORDER_EXPIRY_SECRET with at least 32 characters.');
  });
});
