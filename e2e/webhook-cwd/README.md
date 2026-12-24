The end-to-end tests start the webhook service from this folder on purpose.

The service reads `.env.local` from the folder it is started in. This folder has
none, so the service gets only the values that `playwright.config.ts` passes. It
has no Resend key and cannot send email. Do not add a `.env` or `.env.local` here.
