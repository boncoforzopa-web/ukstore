// Hourly job (was the Vercel cron for /api/cron/stripe-health): re-checks every Stripe
// account and sends a Telegram alert when a status changes.
import { appRequire } from '../app-require.mjs';

export default async () => {
  const r = await appRequire('lib/stripeslots.js').watchHealth();
  console.log('stripe health', JSON.stringify(r));
};

export const config = {
  schedule: '23 * * * *',
};
