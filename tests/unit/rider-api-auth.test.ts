import { afterEach, describe, expect, it, vi } from 'vitest';

const { findUserMock, getServerSessionMock } = vi.hoisted(() => ({
  findUserMock: vi.fn(),
  getServerSessionMock: vi.fn(),
}));

vi.mock('next-auth', () => ({ getServerSession: getServerSessionMock }));
vi.mock('@api/lib/auth', () => ({ authConfig: {} }));
vi.mock('@api/lib/prisma', () => ({
  prisma: { user: { findUnique: findUserMock } },
}));

import { authorizeRiderAccount } from '@api/lib/rider-api-auth';

const userId = 'rider-user-id';

function onboardedRider() {
  return {
    role: 'RIDER',
    disabledAt: null,
    staffSetupRequired: false,
    emailVerified: new Date(),
    password: 'password-hash',
    mfaEnabledAt: new Date(),
    riderProfile: { id: 'rider-profile-id', userId, active: true },
  };
}

describe('rider API authorization', () => {
  afterEach(() => {
    findUserMock.mockReset();
    getServerSessionMock.mockReset();
  });

  it('requires a signed-in identity before loading rider account data', async () => {
    getServerSessionMock.mockResolvedValue(null);

    const result = await authorizeRiderAccount();

    expect('response' in result && result.response.status).toBe(401);
    expect(findUserMock).not.toHaveBeenCalled();
  });

  it('authorizes a fully onboarded rider using current account and profile state', async () => {
    getServerSessionMock.mockResolvedValue({ user: { id: userId } });
    findUserMock.mockResolvedValue(onboardedRider());

    await expect(authorizeRiderAccount()).resolves.toEqual({
      userId,
      riderId: 'rider-profile-id',
    });
    expect(findUserMock).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: userId },
      select: expect.objectContaining({
        emailVerified: true,
        password: true,
      }),
    }));
  });

  it.each([
    ['missing account', null],
    ['non-rider role', { role: 'DISPATCH_MANAGER' }],
    ['disabled account', { disabledAt: new Date() }],
    ['incomplete setup', { staffSetupRequired: true }],
    ['unverified email', { emailVerified: null }],
    ['missing password', { password: null }],
    ['MFA not enrolled', { mfaEnabledAt: null }],
    ['unlinked profile', { riderProfile: null }],
    ['inactive rider profile', { riderProfile: { id: 'rider-profile-id', userId, active: false } }],
    ['profile linked to another account', {
      riderProfile: { id: 'rider-profile-id', userId: 'another-user-id', active: true },
    }],
  ])('denies access for a %s', async (_condition, overrides) => {
    getServerSessionMock.mockResolvedValue({ user: { id: userId } });
    findUserMock.mockResolvedValue(overrides === null ? null : { ...onboardedRider(), ...overrides });

    const result = await authorizeRiderAccount();

    expect('response' in result && result.response.status).toBe(403);
  });
});
