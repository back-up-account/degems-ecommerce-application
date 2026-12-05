# Flyway Ownership Transition Runbook

## Current State

Prisma owns migrations.

Prisma migration deployment and status commands remain active. Prisma schema generation and the existing migration workflow continue unchanged during preparation.

## Future State

Flyway owns migrations.

Prisma generates the application client only. Prisma migration deploy, migration status, and any future migration generation responsibility are retired only after authorized cutover.

## Pre-cutover prerequisites

- Baseline certification and DBA evidence gates passed.
- Flyway baseline is approved, created, and registered.
- Deployment credentials and execution controls are approved.
- A verified rollback/forward-fix package exists.
- CI and deployment owners approve the exact cutover window.
- The schema ownership and migration checksum transition are documented.

## Cutover steps

1. Freeze schema changes in the Prisma and application deployment paths.
2. Confirm repository migration history and live database migration history match.
3. Obtain change-window and database-owner approval.
4. Enable or deploy the approved Flyway migration configuration.
5. Deploy only the validated baseline/registration as authorized.
6. Deploy subsequent new migrations using Flyway.
7. Change Flyway from read/validation-only operation to the approved ownership state.
8. Remove Prisma migration execution only after Flyway cutover verification succeeds.
9. Leave Prisma client generation available for application use.
10. Update CI and deployment documentation only in the separately authorized cutover change.
11. Monitor deployment logs, Flyway history, application startup, and database health.
12. Record cutover sign-off.

## Rollback strategy

Rollback should prefer application-safe forward fixes. If the cutover introduced no schema changes, restore ownership configuration and preserve the database.

If schema changes are already deployed, do not manually reverse migration history or edit released migration SQL. Revert ownership configuration first, then use an approved forward migration or DBA-authorized restore procedure.

Before rollback:

- stop further deployments;
- capture logs and Flyway history;
- preserve database state;
- notify the DBA and application owner.

## Emergency rollback procedure

1. Disable or stop the Flyway deployment path.
2. Restore Prisma migration ownership only through the previously approved rollback change.
3. Do not run `prisma migrate dev`, `prisma db push`, or destructive Prisma commands.
4. Do not edit, rename, or delete migrated SQL.
5. If a Prisma migration execution rollback is needed, use DBA-approved recovery and the Prisma migration record recovery process.
6. Restore from the certified backup only with database-owner authorization.
7. Verify application health and database migration history.
8. Document the incident and block future cutover until a re-review passes.

## This preparation change

This document does not change CI, disable Prisma, alter deployment ownership, or execute any migration.
