type Environment = Record<string, string | undefined>;

const DEMO_DATABASE_NAME = /^degems_demo_[a-z0-9_]+$/;
const SMTP_VARIABLES = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'] as const;
const BANK_VARIABLES = [
  'DEGEMS_BANK_NAME',
  'DEGEMS_BANK_ACCOUNT_NAME',
  'DEGEMS_BANK_ACCOUNT_NUMBER',
] as const;

export function isDemoEnvironment(env: Environment = process.env) {
  if (env.DEMO_MODE !== 'true' || !isDemoDatabaseUrl(env.DATABASE_URL, env.NODE_ENV === 'test')) return false;
  if (env.CHECKOUT_ORDERS_ENABLED !== undefined && env.CHECKOUT_ORDERS_ENABLED !== 'false') return false;
  if (env.NOTIFICATION_WEBHOOK_URL?.trim()) return false;
  return SMTP_VARIABLES.every((name) => !env[name]?.trim())
    && BANK_VARIABLES.every((name) => !env[name]?.trim());
}

export function getDemoEnvironmentErrors(env: Environment = process.env) {
  const errors: string[] = [];
  if (env.DEMO_MODE !== undefined && env.DEMO_MODE !== 'true' && env.DEMO_MODE !== 'false') {
    errors.push('DEMO_MODE must be either "true" or "false".');
  }

  if (env.DEMO_MODE === 'true') {
    if (!isDemoDatabaseUrl(env.DATABASE_URL, env.NODE_ENV === 'test')) {
      errors.push('DEMO_MODE requires DATABASE_URL to target a PostgreSQL database named degems_demo_<suffix>.');
    }
    if (env.CHECKOUT_ORDERS_ENABLED !== undefined && env.CHECKOUT_ORDERS_ENABLED !== 'false') {
      errors.push('Keep CHECKOUT_ORDERS_ENABLED false in demo deployments; use DEMO_CHECKOUT_ENABLED for isolated demo orders.');
    }
    if (env.NOTIFICATION_WEBHOOK_URL?.trim()) {
      errors.push('NOTIFICATION_WEBHOOK_URL must be unset in demo deployments.');
    }
    if (SMTP_VARIABLES.some((name) => Boolean(env[name]?.trim()))) {
      errors.push('SMTP settings must be unset in demo deployments so demo notifications cannot reach real recipients.');
    }
    if (BANK_VARIABLES.some((name) => Boolean(env[name]?.trim()))) {
      errors.push('Bank transfer details must be unset in demo deployments; demo orders never request payment.');
    }
    if (env.DEMO_CHECKOUT_ENABLED !== undefined
      && env.DEMO_CHECKOUT_ENABLED !== 'true'
      && env.DEMO_CHECKOUT_ENABLED !== 'false') {
      errors.push('DEMO_CHECKOUT_ENABLED must be either "true" or "false".');
    }
    if (env.DEMO_CHECKOUT_ENABLED === 'true'
      && (!env.ORDER_EXPIRY_SECRET || env.ORDER_EXPIRY_SECRET.length < 32)) {
      errors.push('DEMO_CHECKOUT_ENABLED requires ORDER_EXPIRY_SECRET with at least 32 characters.');
    }
  } else if (env.DEMO_CHECKOUT_ENABLED === 'true') {
    errors.push('DEMO_CHECKOUT_ENABLED requires DEMO_MODE=true.');
  }

  return errors;
}

function isDemoDatabaseUrl(value: string | undefined, allowTestDatabase: boolean) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return ['postgres:', 'postgresql:'].includes(url.protocol)
      && Boolean(url.hostname)
      && (DEMO_DATABASE_NAME.test(decodeURIComponent(url.pathname.slice(1)))
        || allowTestDatabase && /^degems_test_[a-z0-9_]+$/.test(decodeURIComponent(url.pathname.slice(1))));
  } catch {
    return false;
  }
}
