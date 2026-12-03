if (process.env.DEMO_MODE !== 'true'
  || process.env.DEMO_CHECKOUT_ENABLED !== 'true'
  || process.env.CHECKOUT_ORDERS_ENABLED === 'true'
  || !/^degems_demo_[a-z0-9_]+$/.test(databaseName(process.env.DATABASE_URL))
  || !process.env.ORDER_EXPIRY_SECRET
  || process.env.ORDER_EXPIRY_SECRET.length < 32) {
  throw new Error('Demo expiry worker requires enabled demo checkout, an isolated demo database, and a valid expiry secret.');
}

const apiOrigin = new URL(process.env.DEMO_API_ORIGIN ?? 'http://127.0.0.1:3003');
if (!['http:', 'https:'].includes(apiOrigin.protocol)
  || apiOrigin.username
  || apiOrigin.password
  || apiOrigin.pathname !== '/'
  || apiOrigin.search
  || apiOrigin.hash) {
  throw new Error('DEMO_API_ORIGIN must be a valid HTTP(S) origin without credentials or URL parameters.');
}

console.info(`Demo order expiry worker started for ${apiOrigin.origin}.`);
await runExpiry();
setInterval(() => {
  void runExpiry();
}, 60_000);

async function runExpiry() {
  try {
    const response = await fetch(new URL('/api/internal/orders/expire', apiOrigin), {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.ORDER_EXPIRY_SECRET}` },
      signal: AbortSignal.timeout(15_000),
    });
    const result = await response.json();
    if (!response.ok) {
      console.error(`Demo order expiry request failed (${response.status}): ${result.message ?? 'unknown error'}`);
      return;
    }
    if (result.expiredCount > 0) {
      console.info(`Expired ${result.expiredCount} demo order(s) and released their reservations.`);
    }
  } catch (error) {
    console.error('Demo order expiry request failed:', error);
  }
}

function databaseName(value) {
  try {
    return decodeURIComponent(new URL(value ?? '').pathname.slice(1));
  } catch {
    return '';
  }
}
