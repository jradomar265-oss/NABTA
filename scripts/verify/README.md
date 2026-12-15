# Local verification

Tests that run without a real database, a real Paddle account or an AI provider.
All data is invented. Node 22+.

First time only, download the in-memory PostgreSQL (official npm registry, integrity checked):

```powershell
node scripts/verify/fetch-pglite.mjs scripts/verify/vendor/pglite.tgz
mkdir scripts/verify/vendor/pglite; tar -xzf scripts/verify/vendor/pglite.tgz -C scripts/verify/vendor/pglite
```

| Script | What it checks | Needs |
|---|---|---|
| `isolation.mjs` | Two schools: nobody in one reads or writes the other (13 tables, 5 reports, 8 writes); anon calls no privileged function | nothing |
| `entitlements.mjs` | Core, Growth, Scale and an expired plan: every limit and feature, enforced by the database | nothing |
| `billing-test.mjs` | Paddle webhook: signature, replay, order, grace period, cancellation, who reads billing data | `demo.mjs` running with `DEMO_PADDLE=1` |
| `portal.mjs` | School portal in a real browser (Edge): roles, account creation, set-password link, phone layout | `demo.mjs` running on a fresh database |
| `text-direction.mjs` | Question text keeps its own direction in the Arabic interface, so `<` and `>` are not swapped | `demo.mjs` running on a fresh database (run with `--experimental-strip-types`) |
| `cloud-readonly.sql` | Real Supabase project, read-only: RLS, privileged functions, anon grants, policy mistakes, plan catalog | `supabase db query --remote --read-only -f ...` |

```powershell
node scripts/verify/isolation.mjs
node scripts/verify/entitlements.mjs
$env:DEMO_PADDLE="1"; node scripts/verify/demo.mjs   # in another terminal, needs `npm run build` first
node scripts/verify/billing-test.mjs                  # restart demo.mjs before the next one
node scripts/verify/portal.mjs
```

`demo.mjs` starts a local stand-in for the Supabase API (port 54999) and the built app
(port 3100). `exfat.cjs` only works around a file-system quirk of exFAT drives on Windows.
