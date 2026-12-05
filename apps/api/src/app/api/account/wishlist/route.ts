import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authConfig } from '@api/lib/auth';
import { getOrCreateCurrentCart } from '@api/lib/cart';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { prisma } from '@api/lib/prisma';

async function getWishlist() {
  const session = await getServerSession(authConfig);
  if (!session?.user.id) return unauthenticated();
  if (session.user.role !== 'CUSTOMER') return forbidden();
  const wishlist = await prisma.wishlist.findUnique({
    where: { userId_name: { userId: session.user.id, name: 'My wishlist' } },
    include: {
      items: {
        where: { product: { published: true } },
        include: {
          product: {
            select: {
              id: true, slug: true, name: true, image: true, price: true, stock: true,
              variants: { where: { active: true }, select: { id: true, name: true, stock: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      },
    },
  });
  return NextResponse.json({ items: wishlist?.items ?? [] }, { headers: { 'Cache-Control': 'private, no-store' } });
}

async function postWishlist(request: Request) {
  const session = await getServerSession(authConfig);
  if (!session?.user.id) return unauthenticated();
  if (session.user.role !== 'CUSTOMER') return forbidden();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = z.object({
    action: z.enum(['add', 'move_to_cart']),
    productId: z.string().uuid(),
    variantId: z.string().uuid().optional(),
  }).strict().safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: 'Choose a valid product and wishlist action.' }, { status: 400 });
  const product = await prisma.product.findFirst({
    where: { id: parsed.data.productId, published: true },
    select: { id: true, stock: true, variants: { where: { active: true }, select: { id: true, stock: true } } },
  });
  if (!product) return NextResponse.json({ message: 'This product is no longer available.' }, { status: 404 });

  const wishlist = await prisma.wishlist.upsert({
    where: { userId_name: { userId: session.user.id, name: 'My wishlist' } },
    create: { userId: session.user.id },
    update: {},
    select: { id: true },
  });
  if (parsed.data.action === 'add') {
    await prisma.wishlistItem.upsert({
      where: { wishlistId_productId: { wishlistId: wishlist.id, productId: product.id } },
      create: { wishlistId: wishlist.id, productId: product.id },
      update: {},
    });
    return NextResponse.json({ added: true }, { status: 201 });
  }

  const variant = parsed.data.variantId
    ? product.variants.find((candidate) => candidate.id === parsed.data.variantId)
    : null;
  if ((product.variants.length > 0 && !variant) || (parsed.data.variantId && !variant)) {
    return NextResponse.json({ message: 'Choose an available product option before moving to cart.' }, { status: 409 });
  }
  const stock = variant?.stock ?? product.stock;
  if (stock < 1) return NextResponse.json({ message: 'This product is currently out of stock.' }, { status: 409 });
  const cartId = await getOrCreateCurrentCart();
  const lineKey = variant ? `variant:${variant.id}` : `product:${product.id}`;
  try {
    await prisma.$transaction(async (transaction) => {
      const current = await transaction.cartItem.findUnique({
        where: { cartId_lineKey: { cartId, lineKey } },
        select: { id: true, quantity: true },
      });
      const quantity = (current?.quantity ?? 0) + 1;
      if (quantity > stock || quantity > 99) throw new WishlistCartConflictError();
      if (current) {
        await transaction.cartItem.update({ where: { id: current.id }, data: { quantity } });
      } else {
        await transaction.cartItem.create({
          data: { cartId, productId: product.id, variantId: variant?.id, lineKey, quantity: 1 },
        });
      }
      await transaction.wishlistItem.deleteMany({ where: { wishlistId: wishlist.id, productId: product.id } });
    }, { isolationLevel: 'Serializable' });
  } catch (error) {
    if (error instanceof WishlistCartConflictError) {
      return NextResponse.json({ message: 'The cart does not have enough stock for this item.' }, { status: 409 });
    }
    throw error;
  }
  return NextResponse.json({ movedToCart: true });
}

async function deleteWishlistItem(request: Request) {
  const session = await getServerSession(authConfig);
  if (!session?.user.id) return unauthenticated();
  if (session.user.role !== 'CUSTOMER') return forbidden();
  const productId = new URL(request.url).searchParams.get('productId');
  if (!productId || !z.string().uuid().safeParse(productId).success) {
    return NextResponse.json({ message: 'Choose a valid wishlist item.' }, { status: 400 });
  }
  const wishlist = await prisma.wishlist.findUnique({
    where: { userId_name: { userId: session.user.id, name: 'My wishlist' } },
    select: { id: true },
  });
  if (wishlist) await prisma.wishlistItem.deleteMany({ where: { wishlistId: wishlist.id, productId } });
  return NextResponse.json({ removed: true });
}

class WishlistCartConflictError extends Error {}

function unauthenticated() {
  return NextResponse.json({ message: 'Sign in to manage your wishlist.' }, { status: 401 });
}

function forbidden() {
  return NextResponse.json({ message: 'Customer access is required.' }, { status: 403 });
}

export const GET = instrumentHttpHandler('/api/account/wishlist', 'GET', getWishlist);
export const POST = instrumentHttpHandler('/api/account/wishlist', 'POST', postWishlist);
export const DELETE = instrumentHttpHandler('/api/account/wishlist', 'DELETE', deleteWishlistItem);
