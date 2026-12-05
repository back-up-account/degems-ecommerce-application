# Prisma and Flyway coexistence

## Current state

There is no live DEV, UAT, STAGING, or PRODUCTION database yet. Prisma remains
the source of truth for the checked-in 23-migration history and
`prisma/schema.prisma`. The existing Prisma migration metadata/history remains
in `prisma/migrations/`; it must not be removed, rewritten, or replaced by the
Flyway baseline.

The Flyway baseline and validation workflow add a prospective schema-management
path. They do not establish that Flyway has already been adopted by a live
environment.

## Ownership after cutover

After an explicitly approved ownership cutover, Flyway is the sole owner of
database schema changes. `prisma/schema.prisma` and the Prisma Client remain
for application model typing/client generation against the Flyway-managed
schema; new DDL is authored and deployed through versioned Flyway migrations.
Keep the Prisma schema synchronized with the resulting database contract so
that client generation remains valid.

## Before cutover

Do not disable or remove Prisma migration deployment yet. Existing Prisma
deployment commands and workflows remain unchanged until a separately approved
cutover plan is completed. Do not apply Flyway and Prisma migration deployment
to the same database as competing schema owners. Use the Flyway validation
workflow only with its isolated, empty CI test database.

Before any real environment is baselined, complete the existing DBA evidence,
drift, checksum, backup, access-control, and ownership-transition approvals in
the other `docs/flyway/` runbooks. Baseline registration or production rollout
is outside the scope of this repository change.

