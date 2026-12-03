export const CART_UPDATED_EVENT = 'degems:cart-updated';
export const CART_OPEN_EVENT = 'degems:cart-open';

export function publishCartUpdate(itemCount: number) {
  window.dispatchEvent(new CustomEvent<number>(CART_UPDATED_EVENT, { detail: itemCount }));
}

export function publishCartOpen() {
  window.dispatchEvent(new Event(CART_OPEN_EVENT));
}
