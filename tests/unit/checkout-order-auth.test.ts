import { afterEach, describe, expect, it, vi } from 'vitest';

const { getServerSessionMock } = vi.hoisted(() => ({
  getServerSessionMock: vi.fn(),
}));

vi.mock('next-auth', () => ({ getServerSession: getServerSessionMock }));
vi.mock('@api/lib/auth', () => ({ authConfig: {} }));

import { POST } from '@api/app/api/checkout/orders/route';

describe('checkout order authentication', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    getServerSessionMock.mockReset();
  });

  it('rejects anonymous order placement before checkout processing', async () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://test:test@localhost:5432/test');
    getServerSessionMock.mockResolvedValue(null);

    const response = await POST(new Request('http://localhost/api/checkout/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }));

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({
      message: 'Sign in to your customer account before placing an order.',
    });
  });

  it('does not allow staff accounts to place customer orders', async () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://test:test@localhost:5432/test');
    getServerSessionMock.mockResolvedValue({ user: { id: 'staff-id', role: 'ADMIN' } });

    const response = await POST(new Request('http://localhost/api/checkout/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }));

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      message: 'A customer account is required to place an order.',
    });
  });
});
