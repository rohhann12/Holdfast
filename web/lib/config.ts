export type CheckoutMode = 'demo' | 'dodo' | 'off';

export type Config = {
  baseUrl: string;
  local: boolean;
  checkout: CheckoutMode;
  dodo: { key: string; webhookKey: string; productId: string } | null;
  mail: { key: string; from: string } | null;
  authSecret: string;
  entitlementSecret: string;
  iphoneAppUrl: string | null;
};

type Env = Record<string, string | undefined>;

function required(env: Env, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`${name} is not set. See .env.example.`);
  return value;
}

export function readConfig(env: Env): Config {
  const url = new URL(env.BASE_URL || 'http://127.0.0.1:4310');
  const local = url.hostname === '127.0.0.1' || url.hostname === 'localhost';
  if (!local && url.protocol !== 'https:') throw new Error('BASE_URL must be https unless it is localhost.');

  const checkout = env.CHECKOUT_MODE || 'off';
  if (checkout !== 'demo' && checkout !== 'dodo' && checkout !== 'off') {
    throw new Error('CHECKOUT_MODE must be demo, dodo or off.');
  }
  if (checkout === 'demo' && !local) throw new Error('Demo checkout only runs on localhost.');

  let dodo: Config['dodo'] = null;
  if (checkout === 'dodo') {
    const key = required(env, 'DODO_PAYMENTS_API_KEY');
    if (!key.startsWith('dodo_test_')) throw new Error('Only Dodo test keys (dodo_test_…) are accepted.');
    dodo = {
      key,
      webhookKey: required(env, 'DODO_PAYMENTS_WEBHOOK_KEY'),
      productId: required(env, 'DODO_PRODUCT_ID'),
    };
  }

  const mail = env.RESEND_API_KEY ? { key: env.RESEND_API_KEY, from: required(env, 'EMAIL_FROM') } : null;
  if (!mail && !local) throw new Error('RESEND_API_KEY is required outside localhost.');

  return {
    baseUrl: url.origin,
    local,
    checkout,
    dodo,
    mail,
    authSecret: required(env, 'BETTER_AUTH_SECRET'),
    entitlementSecret: required(env, 'ENTITLEMENT_SECRET'),
    iphoneAppUrl: env.IPHONE_APP_URL || null,
  };
}

let cached: Config | undefined;
export const config = () => (cached ??= readConfig(process.env));
