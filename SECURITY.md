# Security notes

- Keep Supabase secret/service credentials and Flutterwave secrets on the server only.
- Never commit `.env` files or real credentials.
- Keep Supabase Row Level Security enabled and test policies for anonymous, authenticated, partner and administrator roles.
- Do not trust browser-supplied prices, payment status, verification status or administrator claims.
- Verify payments with the payment provider on the server before granting paid access.
- Review webhook signature validation and idempotency before production use.
- Apply database changes only after reviewing the migration and confirming a backup/rollback plan.
- Treat `.patch` files as unapplied until the live function source has been checked.
