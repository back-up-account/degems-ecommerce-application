# Migration validation report

## Result

**Implementation status: ready for isolated PostgreSQL 16 CI validation.**
**Runtime validation status: not executed in this task.**

The instruction not to connect to a database or run migrations was followed.
Accordingly, this report does not claim that Flyway successfully applied the
baseline against a running PostgreSQL server. The new CI workflow is the
required next verification step; its result must be reviewed before using this
baseline beyond isolated CI.

## Reviewed source

- Repository commit `751a6bf0d6a7e353588fd22e1615943d18a939e5`.
- `prisma/schema.prisma`.
- All 23 tracked migrations under `prisma/migrations/`, ordered by migration
  directory timestamp, plus the PostgreSQL provider lock file.
- Current package scripts, existing CI workflow, and the integration-test
  runner to avoid running Prisma deploy against a Flyway-initialized database.

## Static reconciliation

- Confirmed 23 migration SQL files at the requested commit.
- Generated the model-backed DDL with Prisma's offline `migrate diff
  --from-empty --to-schema-datamodel` command; it did not connect to a
  database or deploy a migration.
- Reconciled migration-authored enum order, native timestamp types, defaults,
  nullability, 17 CHECK constraints, five unique partial indexes, and the
  migration-created `ShippingSettings` row.
- Final baseline inventory: 35 tables, 350 columns, 10 enums, 79 index
  statements plus 34 primary-key indexes and two unique-constraint backing
  indexes, 56 foreign keys, 17 CHECK constraints, and no application sequences.
- Kept V1 as the only baseline SQL file; the future migrations location is
  empty. `baselineOnMigrate` is false and no credentials are stored in
  `flyway.conf`.
- Preserved the existing Prisma schema and migration chain. No existing
  Prisma migration-deployment workflow was disabled.

## Required PG16 runtime gate

`.github/workflows/flyway-validation.yml` starts PostgreSQL 16 using
ephemeral CI-only credentials. It runs `scripts/test-flyway.sh`, which checks
the dedicated database is empty, applies V1, runs Flyway validation, and
compares installed schema catalog objects to the baseline. The workflow then
runs `npx prisma generate` and the unit tests.

The workflow deliberately does not run the existing integration-test command:
that command invokes `prisma migrate deploy`, which would attempt to apply the
Prisma history to the Flyway-created schema. The separate pre-cutover Prisma
CI workflow remains unchanged.

For a manual run, start PostgreSQL 16 locally with an empty database named
`degems_flyway_test_<suffix>`, install `psql`, Python 3, Flyway CLI, and its
PostgreSQL JDBC driver, then set `DATABASE_URL`, `FLYWAY_URL`, `FLYWAY_USER`,
and `FLYWAY_PASSWORD` for that disposable database before running
`scripts/test-flyway.sh`. The script refuses any database name outside that
test-only prefix and refuses a non-empty database.

## Remaining blockers

1. Run and review the new PostgreSQL 16 Flyway workflow. A successful static
   review is not a substitute for its runtime DDL/catalog validation.
2. No live database baseline or production certification is authorized. The
   repository documents no live DEV/UAT/STAGING/PRODUCTION database, and the
   DBA evidence, drift reconciliation, backup, and ownership-transition gates
   remain outstanding for any future deployment.

