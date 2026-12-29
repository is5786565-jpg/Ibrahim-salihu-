# Architecture overview

## Browser application

`src/main.tsx` mounts the React application and its error boundary. `src/App.tsx` defines the application routes. Page-level views are under `src/pages/`, reusable interface pieces are under `src/components/`, shared browser-side helpers and types are under `src/lib/`, and global styles are in `src/styles.css`.

## Server-side endpoints

Netlify Functions are under `netlify/functions/`. Shared request, authentication and payment helpers are in `netlify/lib/server.ts`. These functions use server-side environment variables for privileged operations; privileged keys must never be moved into browser code.

## Supabase

Supabase Edge Function material is under `supabase/functions/`. Database changes are recorded under `supabase/migrations/`. Files ending in `.patch` are proposed changes/reference patches, not proof that the corresponding change has been applied to the live Edge Function.

## Deployment

Netlify builds the frontend with `npm run build` and publishes `dist/`, as configured in `netlify.toml`. Netlify Functions are discovered from `netlify/functions/`. Supabase Edge Functions and SQL migrations are deployed separately through Supabase tooling.
