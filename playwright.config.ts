import { defineConfig, devices } from 'playwright/test'

process.loadEnvFile('.env.local')

const APP_URL = 'http://localhost:3100'
const SERVICE_URL = 'http://127.0.0.1:4100'
const INTERNAL_TOKEN = 'e2e-token'

/**
 * These tests create users, bookings and test payments. Refuse to start unless
 * everything points at the local database and Stripe test mode.
 */
function requireEnv(name: string, isAllowed: (value: string) => boolean, rule: string): string {
  const value = process.env[name] ?? ''
  if (!isAllowed(value)) throw new Error(`End-to-end tests need ${name} to ${rule}.`)
  return value
}

const supabaseUrl = requireEnv(
  'NEXT_PUBLIC_SUPABASE_URL',
  (value) => /^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(value),
  'be the local Supabase address',
)
const stripeSecretKey = requireEnv(
  'STRIPE_SECRET_KEY',
  (value) => value.startsWith('sk_test_'),
  'be a Stripe test key',
)
requireEnv(
  'NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY',
  (value) => value.startsWith('pk_test_'),
  'be a Stripe test key',
)
const serviceRoleKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY', Boolean, 'be set')

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: {
    ...devices['Desktop Chrome'],
    baseURL: APP_URL,
    timezoneId: 'Asia/Manila',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      name: 'web',
      command: 'npm run build && npx next start -p 3100',
      url: APP_URL,
      timeout: 240_000,
      reuseExistingServer: false,
      env: { WEBHOOK_SERVICE_URL: SERVICE_URL, INTERNAL_NOTIFICATION_TOKEN: INTERNAL_TOKEN },
    },
    {
      name: 'webhook service',
      command:
        'npm --prefix ../../../quick-reserve-webhook-service run build && node ../../../quick-reserve-webhook-service/dist/index.js',
      // Not the service's own folder: see e2e/webhook-cwd/README.md.
      cwd: 'e2e/webhook-cwd',
      url: `${SERVICE_URL}/health`,
      reuseExistingServer: false,
      env: {
        PORT: '4100',
        SUPABASE_URL: supabaseUrl,
        SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
        STRIPE_SECRET_KEY: stripeSecretKey,
        STRIPE_WEBHOOK_SECRET: 'whsec_e2e',
        INTERNAL_NOTIFICATION_TOKEN: INTERNAL_TOKEN,
        // Overrides a key set in the shell, so no email can be sent.
        RESEND_API_KEY: '',
      },
    },
  ],
})
