import type { UserRole } from '@prisma/client';

export type DemoLoginKind = 'customer' | 'admin' | 'rider';
export type DemoLoginAccount = {
  role: UserRole;
  isDemo: boolean;
  disabledAt: Date | null;
  emailVerified: Date | null;
};

export function getDemoAccountEmail(kind: DemoLoginKind, env: Record<string, string | undefined> = process.env) {
  const email = (kind === 'customer'
    ? env.DEMO_CUSTOMER_EMAIL ?? 'demo@store.com'
    : kind === 'admin'
      ? env.DEMO_ADMIN_EMAIL ?? 'demo-admin@store.com'
      : env.DEMO_RIDER_EMAIL ?? 'demo-rider@store.com').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function canAuthenticateDemoAccount(
  kind: DemoLoginKind,
  user: DemoLoginAccount | null,
): user is DemoLoginAccount {
  if (!user || !user.isDemo || user.disabledAt) return false;
  if (kind === 'customer') return user.role === 'CUSTOMER' && user.emailVerified !== null;
  if (kind === 'admin') return user.role === 'DEMO_ADMIN' && user.emailVerified !== null;
  return user.role === 'RIDER' && user.emailVerified !== null;
}
