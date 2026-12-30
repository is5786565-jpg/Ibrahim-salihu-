# GIG WORLD

GIG WORLD is a React + TypeScript + Vite application for discovering opportunities such as jobs, scholarships, grants, training, internships and fellowships. The project uses Supabase for data and authentication, Netlify Functions for server-side endpoints, and Flutterwave for payment processing.

## Project layout

- `src/` — browser application, pages, reusable components, styles and shared client configuration.
- `public/` — static assets served directly by Vite/Netlify.
- `netlify/functions/` — Netlify serverless endpoints.
- `netlify/lib/` — shared server-side helpers.
- Root-level Markdown files — setup, architecture, deployment, security and AI-verification notes.

## Quick start

1. Install Node.js and npm versions supported by the dependencies in `package.json`.
2. Run `npm ci` to install the exact locked dependencies.
3. Review `docs/SETUP.md` and configure the required secrets in the appropriate hosting platform.
4. Run `npm run dev` for local development.
5. Run `npm run build` before deploying.

## Important safety notes

- Never commit real secret keys, access tokens, service-role keys or payment secrets.
- The Supabase URL and publishable key currently live in `src/lib/config.ts`; the publishable key is intended for browser use and must be protected by correct Supabase Row Level Security policies.
- Review database migrations and Edge Function patches before applying them to a live project.
- A successful local build does not prove that production Supabase policies, Netlify environment variables or payment-provider settings are correct.

## Languages

The interface supports English, Hausa, Arabic and French. The language selector is in the site header; the selection is stored in the browser and the initial language follows a supported browser language when there is no saved selection. Arabic uses right-to-left page direction. GIG AI answers and match explanations use the currently selected language.

See the root-level setup and security notes for more details.
