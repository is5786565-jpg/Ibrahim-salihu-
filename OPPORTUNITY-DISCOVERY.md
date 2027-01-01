# Opportunity discovery core

This repository now contains database-independent discovery primitives. They do not connect to Supabase, publish listings, or configure a live schedule. No official sources are preloaded: source ownership, permitted access, and feed/API terms must be reviewed before a source is registered.

`tests/fixtures/official-sources.example.json` and the adjacent RSS, JSON API, and JSON-LD fixtures are synthetic test data on reserved `.example` hosts. All example sources are disabled; the tests assert that disabled sources cannot fetch or schedule. They are not approved or live source configurations.

## Source registry and adapters

`src/lib/opportunity-discovery.ts` provides an in-memory `OfficialSourceRegistry` and three adapters:

- **RSS / Atom:** extracts the published title, opportunity page URL, description, and publication date. Publication dates are not treated as application deadlines.
- **JSON API:** uses explicit field-path mappings configured for each API; it does not guess field names or opportunity categories.
- **Official website JSON-LD:** reads only explicitly configured structured-data types. It does not crawl arbitrary links or infer facts from unrelated page metadata.

Each source requires an access-review note and timestamp, a reviewed HTTPS homepage and endpoint, and an explicit allowlist of official hosts. Application hosts can be separately allowlisted when the official page identifies a third-party application provider; the access-review note must record that relationship. Userinfo and common credential query parameters in endpoint URLs are rejected. Do not put credentials in URL paths; only unauthenticated public endpoints are supported until server-side secret handling is implemented. Requests do not follow redirects, have a 12-second timeout and a 1 MB response limit, and must return the expected content type. These checks reduce risk but do not replace a human's source and terms-of-use review; host allowlisting alone cannot prevent DNS rebinding.

Adapters return normalized `DiscoveryCandidate` records only. Every record is `pending_review`; funding remains `not_confirmed` unless a separate, evidence-backed funding classification is supplied; and unsupported fields remain empty. A full/half/partial percentage classification requires the source to specify that the percentage applies to overall program funding; a percentage for tuition alone is recorded only as tuition coverage. A link outside the configured host allowlist is marked suspicious, not verified or silently repaired. Category is only assigned when explicitly configured for the source.

## Scheduling and persistence boundary

`src/lib/opportunity-scheduling.ts` provides:

- `runScheduledDiscovery`, which requires a deterministic schedule slot and a `ScheduledDiscoveryStore` implementation.
- `monitorDeadlines`, which reads verified records through a `DeadlineMonitoringStore`, records unknown dates rather than guessing, and expires a listing only through an atomic “still verified and same deadline” operation.

The store contracts require atomic/idempotent run claims, lease recovery for abandoned claims, cross-source duplicate checks, idempotent candidate upserts that preserve `pending_review`, auditable run outcomes, and compare-and-set expiration. These contracts intentionally have no Supabase implementation until the current table definitions, constraints, RPCs, and RLS policies are available. No Netlify scheduled handler is enabled yet.

## Current UI behavior

The existing opportunity detail page continues to use the current `opportunities` row fields. It now explicitly shows funding, documents, age/education requirements, and application steps as unconfirmed or not recorded rather than inventing them. Search continues to use existing columns and now excludes past-deadline listings. The current administrator review queue remains for existing submissions; discovered candidates are not wired into it yet.

The source registry is currently in-memory only. Do not treat it as durable administration or rely on it for a production schedule. No SQL migration has been prepared because the database schema and RLS policies could not be read safely in this session.

## Required before activation

1. Provide a schema-only Supabase dump including table definitions, keys, constraints, indexes, triggers, grants, RLS policies, and relevant RPC signatures, or read-only catalog access.
2. Map the pending-candidate, source, evidence, and run-history records to the verified schema and prepare migrations for review.
3. Implement an admin-authorized persistent source registry and candidate-review path without bypassing existing RLS.
4. Configure source entries only after checking official ownership, permitted access, link hosts, and any API/RSS terms.
5. Add scheduled Netlify entry points and persistence integration; configure schedule secrets server-side only where needed.

Until then, adapters and scheduling logic are testable library code and do not write to production.
