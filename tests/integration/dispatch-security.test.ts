import { randomUUID } from 'node:crypto';
import type { Session } from 'next-auth';
import { PrismaClient, type UserRole } from '@prisma/client';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('next-auth', () => ({ getServerSession: vi.fn() }));

import { GET as getAdminFulfillment } from '@api/app/api/admin/fulfillment/route';
import { PATCH as patchAdminFulfillment } from '@api/app/api/admin/fulfillment/route';
import { PATCH as patchLegacyFulfillment } from '@api/app/api/admin/orders/fulfillment/route';
import { GET as getRiderDeliveries, PATCH as patchRiderDelivery } from '@api/app/api/rider/deliveries/route';
import { GET as getAccountOrders } from '@api/app/api/account/orders/route';
import { PATCH as patchStaffRole } from '@api/app/api/admin/staff/route';
import { FulfillmentOperationError, performFulfillmentOperation } from '@api/lib/fulfillment-operations';
import { prisma } from '@api/lib/prisma';
import { getServerSession } from 'next-auth';

const database = new PrismaClient();
const fixtures: Array<{ orderId: string; userIds: string[]; riderIds: string[] }> = [];

beforeAll(async () => {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl || !/^degems_test_[a-z0-9_]+$/.test(decodeURIComponent(new URL(databaseUrl).pathname.slice(1)))) {
    throw new Error('Integration tests must use an isolated degems_test_<suffix> database.');
  }
  await database.$connect();
});

afterEach(() => {
  vi.mocked(getServerSession).mockReset();
  vi.restoreAllMocks();
});

afterAll(async () => {
  for (const fixture of fixtures) {
    await database.deliveryAttempt.deleteMany({ where: { orderId: fixture.orderId } });
    await database.fulfillmentEvent.deleteMany({ where: { orderId: fixture.orderId } });
    await database.dispatchAssignment.deleteMany({ where: { orderId: fixture.orderId } });
    await database.order.deleteMany({ where: { id: fixture.orderId } });
  }
  for (const fixture of fixtures) {
    await database.dispatchRider.deleteMany({ where: { id: { in: fixture.riderIds } } });
    await database.user.deleteMany({ where: { id: { in: fixture.userIds } } });
  }
  await database.$disconnect();
  await prisma.$disconnect();
});

async function createFixture() {
  const suffix = randomUUID();
  const admin = await database.user.create({
    data: { email: `dispatch-admin-${suffix}@example.test`, role: 'ADMIN', mfaEnabledAt: new Date() },
  });
  const riderUser = await database.user.create({
    data: {
      email: `dispatch-rider-${suffix}@example.test`,
      role: 'RIDER',
      password: 'test-password-hash',
      emailVerified: new Date(),
      mfaEnabledAt: new Date(),
    },
  });
  const rider = await database.dispatchRider.create({
    data: { userId: riderUser.id, name: 'Test Rider', phone: '+2340000000000' },
  });
  const order = await database.order.create({
    data: {
      customerName: 'Dispatch Test Customer',
      customerEmail: `customer-${suffix}@example.test`,
      customerPhone: '+2341111111111',
      deliveryMethod: 'door_delivery',
      deliveryAddress: 'Test delivery address',
      deliveryZoneName: 'Test zone',
      status: 'ready_for_dispatch',
      total: 25_000,
      items: {
        create: { name: 'Test item', quantity: 1, unitPrice: 25_000 },
      },
      payment: {
        create: { method: 'test', reference: `dispatch-${suffix}`, status: 'confirmed', amount: 25_000 },
      },
      packaging: { create: { status: 'READY_FOR_DISPATCH' } },
    },
  });
  const fixture = { orderId: order.id, userIds: [admin.id, riderUser.id], riderIds: [rider.id] };
  fixtures.push(fixture);
  return { admin, riderUser, rider, order, fixture };
}

async function addRider(fixture: { userIds: string[]; riderIds: string[] }, active = true) {
  const suffix = randomUUID();
  const user = await database.user.create({
    data: {
      email: `dispatch-rider-${suffix}@example.test`,
      role: 'RIDER',
      password: 'test-password-hash',
      emailVerified: new Date(),
      mfaEnabledAt: new Date(),
    },
  });
  const rider = await database.dispatchRider.create({
    data: { userId: user.id, name: 'Second Test Rider', phone: '+2340000000001', active },
  });
  fixture.userIds.push(user.id);
  fixture.riderIds.push(rider.id);
  return { user, rider };
}

async function addPackagingStaff(fixture: { userIds: string[] }) {
  const suffix = randomUUID();
  const user = await database.user.create({
    data: {
      email: `packaging-staff-${suffix}@example.test`,
      role: 'PACKAGING_STAFF',
      password: 'test-password-hash',
      emailVerified: new Date(),
      mfaEnabledAt: new Date(),
    },
  });
  fixture.userIds.push(user.id);
  return user;
}

async function prepareOrderForPackaging(orderId: string, deliveryMethod: 'door_delivery' | 'pickup' = 'door_delivery') {
  await database.orderPackaging.deleteMany({ where: { orderId } });
  await database.order.update({
    where: { id: orderId },
    data: { status: 'confirmed', deliveryMethod },
  });
}

function sessionFor(userId: string, role: UserRole) {
  return {
    user: { id: userId, role, name: null, email: null, image: null },
    expires: new Date(Date.now() + 60_000).toISOString(),
  } as Session & { user: Session['user'] & { id: string; role: UserRole } };
}

describe('dispatch security and state integrity', () => {
  it('blocks legacy fulfillment writes while preserving authorization and historical state', async () => {
    const fixture = await createFixture();
    const fulfillmentStaff = await database.user.create({
      data: {
        email: `fulfillment-staff-${randomUUID()}@example.test`,
        role: 'FULFILLMENT_STAFF',
        mfaEnabledAt: new Date(),
      },
    });
    fixture.fixture.userIds.push(fulfillmentStaff.id);

    vi.mocked(getServerSession).mockResolvedValue(sessionFor(fulfillmentStaff.id, 'FULFILLMENT_STAFF'));
    const response = await patchLegacyFulfillment(new Request('http://localhost/api/admin/orders/fulfillment', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: fixture.order.id, status: 'delivered' }),
    }));
    expect(response.status).toBe(409);
    expect(await database.order.findUniqueOrThrow({ where: { id: fixture.order.id } }))
      .toMatchObject({ status: 'ready_for_dispatch' });

    vi.mocked(getServerSession).mockResolvedValue(sessionFor(fixture.riderUser.id, 'RIDER'));
    const unauthorized = await patchLegacyFulfillment(new Request('http://localhost/api/admin/orders/fulfillment', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: fixture.order.id, status: 'delivered' }),
    }));
    expect(unauthorized.status).toBe(403);
  });

  it('assigns and reassigns packaging work, scopes staff reads, and gates rider assignment', async () => {
    const fixture = await createFixture();
    const otherFixture = await createFixture();
    await prepareOrderForPackaging(fixture.order.id);
    await prepareOrderForPackaging(otherFixture.order.id);
    const firstPackager = await addPackagingStaff(fixture.fixture);
    const secondPackager = await addPackagingStaff(fixture.fixture);
    const otherPackager = await addPackagingStaff(otherFixture.fixture);

    vi.mocked(getServerSession).mockResolvedValue(sessionFor(fixture.admin.id, 'ADMIN'));
    const forwarded = await patchAdminFulfillment(new Request('http://localhost/api/admin/fulfillment', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'forward_packaging',
        orderId: fixture.order.id,
        staffId: firstPackager.id,
      }),
    }));
    expect(forwarded.status).toBe(200);
    const internalNote = 'Do not expose this admin-only note';
    await database.fulfillmentEvent.create({
      data: {
        orderId: fixture.order.id,
        status: 'AWAITING_PROCESSING',
        actorId: fixture.admin.id,
        customerVisible: false,
        description: internalNote,
      },
    });
    await expect(performFulfillmentOperation({
      action: 'forward_packaging',
      orderId: fixture.order.id,
      staffId: secondPackager.id,
    }, fixture.admin.id)).rejects.toMatchObject({ status: 409 });
    await performFulfillmentOperation({
      action: 'forward_packaging',
      orderId: otherFixture.order.id,
      staffId: otherPackager.id,
    }, otherFixture.admin.id);
    const inactivePackager = await addPackagingStaff(fixture.fixture);
    await database.user.update({ where: { id: inactivePackager.id }, data: { disabledAt: new Date() } });
    await expect(performFulfillmentOperation({
      action: 'reassign_packaging',
      orderId: fixture.order.id,
      staffId: inactivePackager.id,
    }, fixture.admin.id)).rejects.toMatchObject({ status: 400 });

    vi.mocked(getServerSession).mockResolvedValue(sessionFor(firstPackager.id, 'PACKAGING_STAFF'));
    const ownWork = await getAdminFulfillment();
    expect(ownWork.status).toBe(200);
    const ownPayload = await ownWork.json() as { orders: Array<Record<string, unknown>> };
    expect(ownPayload.orders).toHaveLength(1);
    expect(ownPayload.orders[0]).toMatchObject({ id: fixture.order.id });
    expect(ownPayload.orders[0]).not.toHaveProperty('total');
    expect(ownPayload.orders[0]).not.toHaveProperty('payment');
    expect(ownPayload.orders[0]).not.toHaveProperty('customerEmail');
    expect(JSON.stringify(ownPayload)).not.toContain(internalNote);

    const crossOrder = await patchAdminFulfillment(new Request('http://localhost/api/admin/fulfillment', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'start_packaging', orderId: otherFixture.order.id }),
    }));
    expect(crossOrder.status).toBe(403);
    const unauthorizedAssignment = await patchAdminFulfillment(new Request('http://localhost/api/admin/fulfillment', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'forward_packaging',
        orderId: fixture.order.id,
        staffId: secondPackager.id,
      }),
    }));
    expect(unauthorizedAssignment.status).toBe(403);

    vi.mocked(getServerSession).mockResolvedValue(sessionFor(fixture.admin.id, 'ADMIN'));
    const reassigned = await patchAdminFulfillment(new Request('http://localhost/api/admin/fulfillment', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'reassign_packaging',
        orderId: fixture.order.id,
        staffId: secondPackager.id,
      }),
    }));
    expect(reassigned.status).toBe(200);
    const assignmentAudit = await database.auditLog.findFirstOrThrow({
      where: { entityId: fixture.order.id, action: 'order.fulfillment.event' },
      orderBy: { createdAt: 'desc' },
    });
    expect(assignmentAudit.details).toMatchObject({
      actorRole: 'ADMIN',
      previousAssigneeId: firstPackager.id,
      newAssigneeId: secondPackager.id,
      previousState: 'ASSIGNED',
      newState: 'ASSIGNED',
    });

    vi.mocked(getServerSession).mockResolvedValue(sessionFor(firstPackager.id, 'PACKAGING_STAFF'));
    const oldAssigneeWork = await getAdminFulfillment();
    expect((await oldAssigneeWork.json() as { orders: unknown[] }).orders).toHaveLength(0);
    vi.mocked(getServerSession).mockResolvedValue(sessionFor(secondPackager.id, 'PACKAGING_STAFF'));
    const newAssigneeWork = await getAdminFulfillment();
    expect((await newAssigneeWork.json() as { orders: Array<{ id: string }> }).orders)
      .toMatchObject([{ id: fixture.order.id }]);

    await expect(performFulfillmentOperation({
      action: 'assign_rider',
      orderId: fixture.order.id,
      riderId: fixture.rider.id,
    }, fixture.admin.id)).rejects.toMatchObject({ status: 409 });
    await performFulfillmentOperation({ action: 'start_packaging', orderId: fixture.order.id }, secondPackager.id);
    await performFulfillmentOperation({ action: 'complete_packaging', orderId: fixture.order.id }, secondPackager.id);
    await performFulfillmentOperation({ action: 'ready_for_dispatch', orderId: fixture.order.id }, secondPackager.id);
    await performFulfillmentOperation({
      action: 'assign_rider',
      orderId: fixture.order.id,
      riderId: fixture.rider.id,
    }, fixture.admin.id);
    expect(await database.order.findUniqueOrThrow({ where: { id: fixture.order.id } }))
      .toMatchObject({ status: 'ready_for_dispatch' });
  });

  it('supports pickup handover after assigned packaging without creating a rider assignment', async () => {
    const fixture = await createFixture();
    const packager = await addPackagingStaff(fixture.fixture);
    await prepareOrderForPackaging(fixture.order.id, 'pickup');
    await performFulfillmentOperation({
      action: 'forward_packaging',
      orderId: fixture.order.id,
      staffId: packager.id,
    }, fixture.admin.id);
    await performFulfillmentOperation({ action: 'start_packaging', orderId: fixture.order.id }, packager.id);
    await performFulfillmentOperation({ action: 'complete_packaging', orderId: fixture.order.id }, packager.id);
    await performFulfillmentOperation({ action: 'ready_for_dispatch', orderId: fixture.order.id }, packager.id);

    await expect(performFulfillmentOperation({
      action: 'assign_rider',
      orderId: fixture.order.id,
      riderId: fixture.rider.id,
    }, fixture.admin.id)).rejects.toMatchObject({ status: 409 });
    await performFulfillmentOperation({
      action: 'confirm_pickup_handover',
      orderId: fixture.order.id,
    }, packager.id);

    expect(await database.order.findUniqueOrThrow({ where: { id: fixture.order.id } }))
      .toMatchObject({ status: 'delivered' });
    expect(await database.deliveryHandover.findUniqueOrThrow({ where: { orderId: fixture.order.id } }))
      .toMatchObject({ actorId: packager.id });
    expect(await database.dispatchAssignment.count({ where: { orderId: fixture.order.id } })).toBe(0);
  });

  it('restricts rider reads and mutations to their active linked assignments', async () => {
    const fixture = await createFixture();
    const otherRider = await addRider(fixture.fixture);
    const ownAssignment = await database.dispatchAssignment.create({
      data: { orderId: fixture.order.id, riderId: fixture.rider.id, assignedById: fixture.admin.id },
    });
    const otherOrder = await database.order.create({
      data: {
        customerName: 'Other Customer',
        customerEmail: 'private@example.test',
        deliveryAddress: 'Private address',
        status: 'ready_for_dispatch',
        total: 99_000,
        payment: {
          create: {
            method: 'test',
            reference: `dispatch-other-${randomUUID()}`,
            status: 'confirmed',
            amount: 99_000,
          },
        },
      },
    });
    const otherAssignment = await database.dispatchAssignment.create({
      data: { orderId: otherOrder.id, riderId: otherRider.rider.id, assignedById: fixture.admin.id },
    });
    fixtures.push({
      orderId: otherOrder.id,
      userIds: [],
      riderIds: [],
    });

    vi.mocked(getServerSession).mockResolvedValue(sessionFor(fixture.riderUser.id, 'RIDER'));
    const response = await getRiderDeliveries();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    const payload = await response.json() as { assignments: Array<{ id: string; order: Record<string, unknown> }> };
    expect(payload.assignments).toHaveLength(1);
    expect(payload.assignments[0].id).toBe(ownAssignment.id);
    expect(payload.assignments[0].order).not.toHaveProperty('customerEmail');
    expect(payload.assignments[0].order).not.toHaveProperty('total');
    expect(payload.assignments[0].order).not.toHaveProperty('payment');
    expect(payload.assignments[0].order).not.toHaveProperty('deliveryAttempts');

    const adminView = await getAdminFulfillment();
    expect(adminView.status).toBe(403);

    const crossRiderMutation = await patchRiderDelivery(new Request('http://localhost/api/rider/deliveries', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'accept_dispatch', assignmentId: otherAssignment.id }),
    }));
    expect(crossRiderMutation.status).toBe(404);

    const accepted = await patchRiderDelivery(new Request('http://localhost/api/rider/deliveries', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'accept_dispatch', assignmentId: ownAssignment.id }),
    }));
    expect(accepted.status).toBe(200);
    expect(await database.dispatchAssignment.findUniqueOrThrow({ where: { id: ownAssignment.id } }))
      .toMatchObject({ status: 'ACCEPTED' });

    vi.mocked(getServerSession).mockResolvedValue(sessionFor(fixture.admin.id, 'ADMIN'));
    const adminResponse = await getAdminFulfillment();
    expect(adminResponse.status).toBe(200);
  });

  it('rejects inactive and unlinked rider identities', async () => {
    const fixture = await createFixture();
    const customer = await database.user.create({
      data: { email: `not-a-rider-${randomUUID()}@example.test`, role: 'CUSTOMER' },
    });
    fixture.fixture.userIds.push(customer.id);

    vi.mocked(getServerSession).mockResolvedValue(sessionFor(randomUUID(), 'RIDER'));
    expect((await getRiderDeliveries()).status).toBe(403);
    vi.mocked(getServerSession).mockResolvedValue(sessionFor(fixture.riderUser.id, 'RIDER'));

    await expect(performFulfillmentOperation({
      action: 'create_rider',
      name: 'Incorrect Link',
      phone: '+2340000000099',
      userId: customer.id,
    }, fixture.admin.id)).rejects.toMatchObject({ status: 400 });

    await database.user.update({ where: { id: fixture.riderUser.id }, data: { disabledAt: new Date() } });
    expect((await getRiderDeliveries()).status).toBe(403);
    await database.user.update({ where: { id: fixture.riderUser.id }, data: { disabledAt: null } });

    await database.user.update({ where: { id: fixture.riderUser.id }, data: { staffSetupRequired: true } });
    expect((await getRiderDeliveries()).status).toBe(403);
    await database.user.update({ where: { id: fixture.riderUser.id }, data: { staffSetupRequired: false } });

    await database.user.update({ where: { id: fixture.riderUser.id }, data: { emailVerified: null } });
    expect((await getRiderDeliveries()).status).toBe(403);
    await database.user.update({ where: { id: fixture.riderUser.id }, data: { emailVerified: new Date() } });

    await database.user.update({ where: { id: fixture.riderUser.id }, data: { password: null } });
    expect((await getRiderDeliveries()).status).toBe(403);
    await database.user.update({
      where: { id: fixture.riderUser.id },
      data: { password: 'test-password-hash' },
    });

    await database.user.update({ where: { id: fixture.riderUser.id }, data: { mfaEnabledAt: null } });
    expect((await getRiderDeliveries()).status).toBe(403);
    await database.user.update({ where: { id: fixture.riderUser.id }, data: { mfaEnabledAt: new Date() } });

    await database.user.update({ where: { id: fixture.riderUser.id }, data: { role: 'CUSTOMER' } });
    expect((await getRiderDeliveries()).status).toBe(403);
    await database.user.update({ where: { id: fixture.riderUser.id }, data: { role: 'RIDER' } });

    await database.dispatchRider.update({ where: { id: fixture.rider.id }, data: { active: false } });
    expect((await getRiderDeliveries()).status).toBe(403);

    await database.dispatchRider.update({
      where: { id: fixture.rider.id },
      data: { active: true, userId: null },
    });
    expect((await getRiderDeliveries()).status).toBe(403);
  });

  it('links only fully onboarded rider accounts and detaches them when their role is removed', async () => {
    const fixture = await createFixture();
    const account = await database.user.create({
      data: {
        email: `available-rider-${randomUUID()}@example.test`,
        role: 'RIDER',
        password: 'test-password-hash',
        emailVerified: new Date(),
        mfaEnabledAt: new Date(),
      },
    });
    fixture.fixture.userIds.push(account.id);
    await database.dispatchRider.update({
      where: { id: fixture.rider.id },
      data: { userId: null },
    });

    vi.mocked(getServerSession).mockResolvedValue(sessionFor(fixture.admin.id, 'ADMIN'));
    const adminView = await getAdminFulfillment();
    const adminPayload = await adminView.json() as {
      availableRiderAccounts: Array<{ id: string; email: string }>;
    };
    expect(adminPayload.availableRiderAccounts).toContainEqual({ id: account.id, name: null, email: account.email });

    const linkResponse = await patchAdminFulfillment(new Request('http://localhost/api/admin/fulfillment', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'link_rider_account',
        riderId: fixture.rider.id,
        userId: account.id,
      }),
    }));
    expect(linkResponse.status).toBe(200);
    expect(await database.dispatchRider.findUniqueOrThrow({ where: { id: fixture.rider.id } }))
      .toMatchObject({ userId: account.id });

    const roleResponse = await patchStaffRole(new Request('http://localhost/api/admin/staff', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: account.id, role: 'CUSTOMER' }),
    }));
    expect(roleResponse.status).toBe(200);
    expect(await database.dispatchRider.findUniqueOrThrow({ where: { id: fixture.rider.id } }))
      .toMatchObject({ userId: null, active: true });
    expect(await database.auditLog.count({
      where: { entityId: fixture.rider.id, action: 'dispatch.rider.account.unlinked' },
    })).toBe(1);
  });

  it('prevents duplicate active assignments and preserves history on reassignment', async () => {
    const fixture = await createFixture();
    const secondRider = await addRider(fixture.fixture);
    const inactiveRider = await addRider(fixture.fixture, false);
    const newRiderAccount = await database.user.create({
      data: {
        email: `replacement-rider-${randomUUID()}@example.test`,
        role: 'RIDER',
        password: 'test-password-hash',
        emailVerified: new Date(),
        mfaEnabledAt: new Date(),
      },
    });
    fixture.fixture.userIds.push(newRiderAccount.id);

    await performFulfillmentOperation({
      action: 'assign_rider',
      orderId: fixture.order.id,
      riderId: fixture.rider.id,
    }, fixture.admin.id);
    await expect(performFulfillmentOperation({
      action: 'link_rider_account',
      riderId: fixture.rider.id,
      userId: newRiderAccount.id,
    }, fixture.admin.id)).rejects.toMatchObject({ status: 409 });
    const first = await database.dispatchAssignment.findFirstOrThrow({ where: { orderId: fixture.order.id } });
    await expect(performFulfillmentOperation({
      action: 'assign_rider',
      orderId: fixture.order.id,
      riderId: secondRider.rider.id,
    }, fixture.admin.id)).rejects.toMatchObject({ status: 409 });

    await performFulfillmentOperation({
      action: 'reassign_rider',
      orderId: fixture.order.id,
      riderId: secondRider.rider.id,
    }, fixture.admin.id);
    expect(await database.dispatchAssignment.findUniqueOrThrow({ where: { id: first.id } }))
      .toMatchObject({ status: 'REASSIGNED' });
    expect(await database.dispatchAssignment.findFirstOrThrow({
      where: { orderId: fixture.order.id, riderId: secondRider.rider.id, status: 'ASSIGNED' },
    })).toMatchObject({ riderId: secondRider.rider.id });
    await expect(performFulfillmentOperation({
      action: 'assign_rider',
      orderId: fixture.order.id,
      riderId: inactiveRider.rider.id,
    }, fixture.admin.id)).rejects.toMatchObject({ status: 400 });
  });

  it('serializes competing assignments and keeps failed or rescheduled attempts consistent', async () => {
    const fixture = await createFixture();
    const customer = await database.user.create({
      data: {
        email: `retry-tracking-${randomUUID()}@example.test`,
        role: 'CUSTOMER',
        emailVerified: new Date(),
      },
    });
    fixture.fixture.userIds.push(customer.id);
    await database.order.update({
      where: { id: fixture.order.id },
      data: { userId: customer.id },
    });
    const secondRider = await addRider(fixture.fixture);
    const outcomes = await Promise.allSettled([
      performFulfillmentOperation({
        action: 'assign_rider',
        orderId: fixture.order.id,
        riderId: fixture.rider.id,
      }, fixture.admin.id),
      performFulfillmentOperation({
        action: 'assign_rider',
        orderId: fixture.order.id,
        riderId: secondRider.rider.id,
      }, fixture.admin.id),
    ]);
    expect(outcomes.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(await database.dispatchAssignment.count({
      where: { orderId: fixture.order.id, status: { in: ['ASSIGNED', 'ACCEPTED', 'COLLECTED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'] } },
    })).toBe(1);

    const assignment = await database.dispatchAssignment.findFirstOrThrow({ where: { orderId: fixture.order.id } });
    const assignedRider = assignment.riderId === fixture.rider.id ? fixture.rider : secondRider.rider;
    await performFulfillmentOperation({ action: 'accept_dispatch', orderId: fixture.order.id }, assignedRider.userId!);
    await performFulfillmentOperation({ action: 'collect_dispatch', orderId: fixture.order.id }, assignedRider.userId!);
    await performFulfillmentOperation({
      action: 'update_dispatch',
      orderId: fixture.order.id,
      status: 'IN_TRANSIT',
    }, assignedRider.userId!);
    await expect(performFulfillmentOperation({
      action: 'update_dispatch',
      orderId: fixture.order.id,
      status: 'RESCHEDULED',
    }, assignedRider.userId!)).rejects.toMatchObject({ status: 400 });
    await performFulfillmentOperation({
      action: 'update_dispatch',
      orderId: fixture.order.id,
      status: 'FAILED',
      note: 'Customer unavailable',
    }, assignedRider.userId!);
    expect(await database.order.findUniqueOrThrow({ where: { id: fixture.order.id } }))
      .toMatchObject({ status: 'ready_for_dispatch' });
    expect(await database.dispatchAssignment.findUniqueOrThrow({ where: { id: assignment.id } }))
      .toMatchObject({ status: 'FAILED' });

    await performFulfillmentOperation({
      action: 'assign_rider',
      orderId: fixture.order.id,
      riderId: assignedRider.id,
    }, fixture.admin.id);
    const retry = await database.dispatchAssignment.findFirstOrThrow({
      where: { orderId: fixture.order.id, status: 'ASSIGNED' },
    });
    await performFulfillmentOperation({ action: 'accept_dispatch', orderId: fixture.order.id }, assignedRider.userId!);
    await performFulfillmentOperation({ action: 'collect_dispatch', orderId: fixture.order.id }, assignedRider.userId!);
    await performFulfillmentOperation({
      action: 'update_dispatch',
      orderId: fixture.order.id,
      status: 'RESCHEDULED',
      rescheduledAt: new Date(Date.now() + 60 * 60_000).toISOString(),
    }, assignedRider.userId!);
    expect(await database.dispatchAssignment.findUniqueOrThrow({ where: { id: retry.id } }))
      .toMatchObject({ status: 'RESCHEDULED' });
    expect(await database.order.findUniqueOrThrow({ where: { id: fixture.order.id } }))
      .toMatchObject({ status: 'ready_for_dispatch' });
    expect(await database.deliveryAttempt.count({ where: { orderId: fixture.order.id } })).toBe(2);

    const appointment = new Date(Date.now() + 60 * 60_000);
    await performFulfillmentOperation({
      action: 'assign_rider',
      orderId: fixture.order.id,
      riderId: assignedRider.id,
    }, fixture.admin.id);
    await performFulfillmentOperation({ action: 'accept_dispatch', orderId: fixture.order.id }, assignedRider.userId!);
    await performFulfillmentOperation({ action: 'collect_dispatch', orderId: fixture.order.id }, assignedRider.userId!);
    await performFulfillmentOperation({
      action: 'update_dispatch',
      orderId: fixture.order.id,
      status: 'IN_TRANSIT',
    }, assignedRider.userId!);
    await performFulfillmentOperation({
      action: 'update_dispatch',
      orderId: fixture.order.id,
      status: 'RESCHEDULED',
      rescheduledAt: appointment.toISOString(),
    }, assignedRider.userId!);
    expect(await database.deliveryAttempt.findFirstOrThrow({
      where: { orderId: fixture.order.id, status: 'RESCHEDULED' },
      orderBy: { occurredAt: 'desc' },
      select: { rescheduledAt: true },
    })).toMatchObject({ rescheduledAt: appointment });

    vi.mocked(getServerSession).mockResolvedValue(sessionFor(customer.id, 'CUSTOMER'));
    const trackingResponse = await getAccountOrders();
    expect(trackingResponse.status).toBe(200);
    const trackingPayload = await trackingResponse.json() as {
      orders: Array<{
        id: string;
        tracking: Array<{ status: string; createdAt: string; rescheduledAt?: string | null }>;
      }>;
    };
    const tracking = trackingPayload.orders[0].tracking;
    expect(tracking.map((event) => event.status)).toContain('DELIVERY_FAILED');
    expect(tracking.map((event) => event.status)).toContain('RESCHEDULED');
    const rescheduledEvent = tracking.filter((event) => event.status === 'RESCHEDULED').pop();
    expect(rescheduledEvent?.rescheduledAt).toBe(appointment.toISOString());
    expect(new Date(tracking[tracking.length - 1].createdAt).getTime())
      .toBeGreaterThan(new Date(tracking.find((event) => event.status === 'DELIVERY_FAILED')!.createdAt).getTime());

    const notifications = await database.notification.findMany({
      where: { orderId: fixture.order.id, eventType: 'fulfillment_status_changed' },
      select: { payload: true },
    });
    expect(notifications.some((notification) => (
      notification.payload
      && typeof notification.payload === 'object'
      && !Array.isArray(notification.payload)
      && notification.payload.status === 'RESCHEDULED'
      && notification.payload.rescheduledAt === appointment.toISOString()
    ))).toBe(true);
  });

  it('rejects duplicate handover and records assignment audit milestones', async () => {
    const fixture = await createFixture();
    await performFulfillmentOperation({
      action: 'assign_rider',
      orderId: fixture.order.id,
      riderId: fixture.rider.id,
    }, fixture.admin.id);
    await performFulfillmentOperation({ action: 'accept_dispatch', orderId: fixture.order.id }, fixture.riderUser.id);
    await performFulfillmentOperation({ action: 'collect_dispatch', orderId: fixture.order.id }, fixture.riderUser.id);

    await performFulfillmentOperation({
      action: 'confirm_handover',
      orderId: fixture.order.id,
      recipientName: 'Test Recipient',
      confirmationCode: '1234',
    }, fixture.riderUser.id);
    await expect(performFulfillmentOperation({
      action: 'confirm_handover',
      orderId: fixture.order.id,
    }, fixture.riderUser.id)).rejects.toBeInstanceOf(FulfillmentOperationError);
    await expect(performFulfillmentOperation({
      action: 'assign_rider',
      orderId: fixture.order.id,
      riderId: fixture.rider.id,
    }, fixture.admin.id)).rejects.toMatchObject({ status: 409 });

    expect(await database.deliveryHandover.count({ where: { orderId: fixture.order.id } })).toBe(1);
    const acceptedEvent = await database.fulfillmentEvent.findFirstOrThrow({
      where: { orderId: fixture.order.id, status: 'DISPATCH_ACCEPTED' },
    });
    expect(acceptedEvent).toMatchObject({ actorId: fixture.riderUser.id, customerVisible: false });
    const audit = await database.auditLog.findFirstOrThrow({
      where: { entityId: fixture.order.id, action: 'order.fulfillment.event', details: { path: ['status'], equals: 'DISPATCH_ACCEPTED' } },
    });
    expect(audit.details).toMatchObject({
      actorRole: 'RIDER',
      orderId: fixture.order.id,
      assignmentId: expect.any(String),
      previousState: 'ASSIGNED',
      newState: 'ACCEPTED',
    });
  });

  it('synchronizes rider delivery updates with customer tracking and notifications', async () => {
    const fixture = await createFixture();
    const customer = await database.user.create({
      data: {
        email: `tracking-customer-${randomUUID()}@example.test`,
        role: 'CUSTOMER',
        emailVerified: new Date(),
      },
    });
    fixture.fixture.userIds.push(customer.id);
    await database.order.update({
      where: { id: fixture.order.id },
      data: { userId: customer.id },
    });
    await performFulfillmentOperation({
      action: 'assign_rider',
      orderId: fixture.order.id,
      riderId: fixture.rider.id,
    }, fixture.admin.id);
    const assignment = await database.dispatchAssignment.findFirstOrThrow({
      where: { orderId: fixture.order.id },
    });

    vi.mocked(getServerSession).mockResolvedValue(sessionFor(fixture.riderUser.id, 'RIDER'));
    for (const action of [
      { action: 'accept_dispatch', assignmentId: assignment.id },
      { action: 'collect_dispatch', assignmentId: assignment.id },
      { action: 'update_dispatch', assignmentId: assignment.id, status: 'IN_TRANSIT' },
      { action: 'update_dispatch', assignmentId: assignment.id, status: 'OUT_FOR_DELIVERY' },
      { action: 'confirm_handover', assignmentId: assignment.id },
    ]) {
      const response = await patchRiderDelivery(new Request('http://localhost/api/rider/deliveries', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action),
      }));
      expect(response.status).toBe(200);
    }

    vi.mocked(getServerSession).mockResolvedValue({
      user: { id: customer.id, role: 'CUSTOMER', name: null, email: customer.email, image: null },
      expires: new Date(Date.now() + 60_000).toISOString(),
    } as Session);
    const trackingResponse = await getAccountOrders();
    expect(trackingResponse.status).toBe(200);
    const trackingPayload = await trackingResponse.json() as {
      orders: Array<{ id: string; status: string; tracking: Array<{ status: string }> }>;
    };
    expect(trackingPayload.orders).toHaveLength(1);
    expect(trackingPayload.orders[0]).toMatchObject({ id: fixture.order.id, status: 'delivered' });
    expect(trackingPayload.orders[0].tracking.map((event) => event.status)).toEqual(expect.arrayContaining([
      'DISPATCHED',
      'IN_TRANSIT',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ]));
    expect(trackingPayload.orders[0].tracking.map((event) => event.status)).not.toContain('DISPATCH_ACCEPTED');

    const notifications = await database.notification.findMany({
      where: { orderId: fixture.order.id, eventType: 'fulfillment_status_changed' },
      select: { payload: true },
    });
    const notificationStatuses = notifications.map((notification) => (
      notification.payload && typeof notification.payload === 'object' && !Array.isArray(notification.payload)
        ? notification.payload.status
        : undefined
    ));
    expect(notificationStatuses).toEqual(expect.arrayContaining([
      'DISPATCHED',
      'IN_TRANSIT',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ]));
  });
});
