# Architecture overview

## Browser application

`src/main.tsx` mounts the React application and its error boundary. `src/App.tsx` defines the application routes. Page-level views are under `src/pages/`, reusable interface pieces are under `src/components/`, shared browser-side helpers and types are under `src/lib/`, and global styles are in `src/styles.css`.

## Server-side endpoints

Netlify Functions are under `netlify/functions/`. Shared request, authentication and payment helpers are in `netlify/lib/server.ts`. These functions use server-side environment variables for privileged operations; privileged keys must never be moved into browser code.

## Supabase

Supabase Edge Function material is under `supabase/functions/`. Database changes are recorded under `supabase/migrations/`. Files ending in `.patch` are proposed changes/reference patches, not proof that the corresponding change has been applied to the live Edge Function.

## Opportunity discovery

`src/lib/opportunity-discovery.ts` contains an in-memory, reviewed-source registry and RSS/Atom, mapped JSON API, and configured JSON-LD adapters. `src/lib/opportunity-scheduling.ts` contains store-injected scheduled discovery and deadline-monitoring services. Both are database-independent; no live source list, persistence adapter, scheduled handler, or migration is enabled until the actual schema and RLS policies are available. See `OPPORTUNITY-DISCOVERY.md` for safety and activation requirements.

## Deployment

Netlify builds the frontend with `npm run build` and publishes `dist/`, as configured in `netlify.toml`. Netlify Functions are discovered from `netlify/functions/`. Supabase Edge Functions and SQL migrations are deployed separately through Supabase tooling.
