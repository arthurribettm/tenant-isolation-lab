[English](README.md) · [Português](README.pt-BR.md)

# tenant-isolation-lab

[![CI](https://github.com/arthurribettm/tenant-isolation-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/arthurribettm/tenant-isolation-lab/actions/workflows/ci.yml)

A study project about testing **API permissions and tenant isolation**.
It is a small API for two fictional bike workshops. All data and tokens are made up,
and nobody uses it in production.

## The problem

In a multi-tenant system, one database holds the data of many companies.
Two bugs are serious and easy to miss in manual testing:

- a user of one company reads or changes another company's data by guessing an id;
- a user sees or does something their role should not allow.

This lab enforces isolation in Postgres with Row-Level Security (RLS), and roles in the API.
Then it tests both, and checks that the tests really fail when the protection is broken.

```
request -> token -> role check -> transaction: set tenant, SET LOCAL ROLE app_user -> RLS -> response filter
```

Stack: TypeScript, Fastify, [PGlite](https://pglite.dev) (Postgres in-process, no Docker),
Zod, Playwright Test.

## Run it

Needs Node 20 or newer. No browser download is needed.

```sh
npm ci
npm run typecheck
npm test                 # API and database tests
npm run verify:defects   # proves the tests catch the planted defects
npm start                # optional: run the API on a free port
```

With the API running:

```sh
curl -H "Authorization: Bearer demo-north-owner" http://127.0.0.1:PORT/work-orders
```

Tokens follow `demo-<north|south>-<owner|mechanic|reception>`.

## Permission matrix

| Resource | Action | owner | mechanic | reception |
| --- | --- | :-: | :-: | :-: |
| customers | list, get | yes | yes | yes |
| customers | create, update | yes | no | yes |
| customers | delete | yes | no | no |
| bikes | list, get | yes | yes | yes |
| bikes | create | yes | no | yes |
| bikes | update | yes | yes | yes |
| bikes | delete | yes | no | no |
| work-orders | list, get | yes | yes | yes |
| work-orders | create | yes | no | yes |
| work-orders | update | yes | yes | no |
| work-orders | delete | yes | no | no |
| work-orders | read or write `internalCostCents` | yes | no | no |

[`tests/matrix.spec.ts`](tests/matrix.spec.ts) holds this table as data and generates one test
per cell. It is written by hand, not imported from the server code: if the tests read the
server's own rules, a wrong rule would still pass.

The suite has 97 tests. It checks isolation in both directions between `north` and `south`.
Another tenant's record returns `404`, the same as a record that does not exist.

The matrix test names any registered route missing from the table. It includes the automatic HEAD routes.
Validation tests reject malformed JSON, empty patches, negative prices and unknown work order statuses.
They also check that deleting a customer with a bike returns `409`.
After each rejection, the tests read the data again and check that it stayed the same.

## Where to look

| File | Content |
| --- | --- |
| [`migrations/`](migrations) | schema, `app_user` role, RLS policies |
| [`src/db.ts`](src/db.ts) | the transaction that sets the tenant and drops privileges |
| [`src/app.ts`](src/app.ts) | routes and SQL. Queries have no `where tenant_id`, on purpose |
| [`tests/`](tests) | matrix, cross-tenant, financial field and database tests |

Two details that are easy to get wrong:

- **Superusers skip RLS.** PGlite connects as a superuser, so every business query switches
  to `app_user` first. A test checks which role is really running the queries.
- **Foreign key checks skip RLS.** The keys include `tenant_id`, so a bike cannot point to
  another shop's customer.

## Planted defects

Each one is a realistic bug, switched on with `PLANTED_DEFECT=<name>`.
It only works with `NODE_ENV=test`; otherwise the app refuses to start.

| Name | The bug | What catches it |
| --- | --- | --- |
| `rls-bypass` | the app forgets `SET LOCAL ROLE`, so queries run as superuser and see every tenant | cross-tenant and database tests |
| `finance-leak` | the response filter lets every role see `internalCostCents` | finance tests and strict response schemas |
| `reception-delete` | reception is allowed to delete | the "reception cannot delete" rows of the matrix |
| `empty-patch-status` | an empty patch returns `422` instead of `400` | the empty patch validation test |

`npm run verify:defects` runs the suite once without defects (must pass) and once per defect
(must fail in the expected area). A crash or a load error does not count as detection.

## CI

GitHub Actions runs typecheck, tests and the defect check on Node 20 and 22, and keeps the
reports as an artifact.

## Honest limits

- This is a lab, not a real product. Authentication is a fake static token.
- The process still holds a superuser connection (used for migrations and token lookup).
  `SET LOCAL ROLE` can be undone by SQL run in the same session, so RLS here does not protect
  against SQL injection. Queries use parameters, but no test attacks them. A real system should
  connect with a separate login that has no superuser rights.
- PGlite has a single connection. Nothing here tests connection pools or concurrent requests,
  which is where a tenant setting can leak between requests.
- The financial field is hidden by the API, not by database column permissions.
- Four planted defects show that the tests can fail for those bugs. They do not show that
  the suite finds every permission bug.
- No pagination, rate limiting, audit log or load testing.

## What I would do next

- Run the same tests against a real Postgres server with a non-superuser login and a pool.
- Add a concurrency test that mixes requests from both tenants.
- Protect `internal_cost_cents` in the database too.
- Check automatically that every table with `tenant_id` has RLS enabled.

## How it was built

Built with Claude Code as a study project. The permission matrix and the planted defects are there
so the result can be checked by running it, not by trusting the author or the AI.

## License

[MIT](LICENSE)
