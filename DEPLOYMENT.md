# Deployment checklist

## Netlify

- Connect the repository and use the settings in `netlify.toml`.
- Build command: `npm run build`.
- Publish directory: `dist`.
- Configure the server-only variables listed in `.env.example` in the Netlify site environment.
- Deploy a preview first and inspect the build log and function logs.

## Supabase

- Review SQL migrations before applying them to the production database.
- Deploy Edge Functions separately from the Netlify frontend.
- Configure Edge Function secrets in Supabase, not in the browser bundle.
- Confirm Row Level Security policies and function authorization before enabling public traffic.

## Payments

- Configure Flutterwave secrets only in the server environment.
- Test checkout, webhook signature validation, payment verification and subscription activation in the provider's test environment before live mode.
