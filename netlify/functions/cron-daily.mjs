// Daily job (was the Vercel cron for /api/cron): syncs orders from Stripe and sends basket reminders.
import { appRequire } from '../app-require.mjs';

export default async () => {
  await appRequire('lib/admin.js').cron(process.env.URL);
};

export const config = {
  schedule: '0 8 * * *',
};
