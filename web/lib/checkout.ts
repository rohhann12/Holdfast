import { config } from './config.ts';
import { demoCheckout } from './demo-checkout.ts';
import { dodoCheckout } from './dodo.ts';

export function checkout() {
  const { checkout: mode } = config();
  if (mode === 'off') return null;
  return mode === 'demo' ? demoCheckout : dodoCheckout();
}

/** What Pro costs, as set on the product. Null while there is no product, or it can't be read. */
export async function proPrice(): Promise<string | null> {
  if (config().checkout !== 'dodo') return null;
  try {
    return await dodoCheckout().price();
  } catch (error) {
    console.error('The price could not be read:', error);
    return null;
  }
}
