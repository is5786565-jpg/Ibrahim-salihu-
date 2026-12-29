# GIG WORLD Cloudflare Preview

This is a frontend hosting preparation only. It does not migrate Netlify Functions,
Supabase Edge Functions, database schema/RLS, payment webhooks, or secrets.

## Cloudflare Pages settings
- Project: gig-world-preview
- Build command: npm run build
- Build output directory: dist
- Production branch: preview (keep this as a staging branch until full validation)
- Do not configure production custom domains or replace the Netlify site yet.

## Required before deployment
1. Connect a Git repository containing this source tree and push a dedicated `preview` branch.
2. Confirm the build succeeds with the supported Node version required by the lockfile dependencies.
3. Port the existing Netlify Functions to Cloudflare Pages Functions and test each endpoint.
4. Configure required secrets as encrypted Cloudflare environment variables; never commit `.env` files or secret values.
5. Test Supabase auth, RLS, AI quota fallback, and Flutterwave sandbox/webhook validation.
