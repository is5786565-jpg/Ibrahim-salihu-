# Local setup

1. Install a Node.js version satisfying the `engines` requirement of every installed dependency. Check `npm ci` output for engine warnings.
2. From the project root, run `npm ci`.
3. Configure secrets in the relevant platform dashboard. Use `.env.example` as a names-only checklist; do not put real values in source control.
4. Start the frontend with `npm run dev`.
5. Run `npm run typecheck` and `npm run build` before creating a deployment.

The frontend's Supabase URL and publishable key are currently defined in `src/lib/config.ts`. They are public client configuration, not secret credentials. Database access must be constrained by Row Level Security.
