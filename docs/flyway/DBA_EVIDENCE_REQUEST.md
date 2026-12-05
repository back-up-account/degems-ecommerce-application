# DBA Evidence Request

## Purpose

Request read-only database evidence needed to certify a future Flyway baseline. This request does not authorize baseline creation, Flyway registration, migration execution, credential creation, or Flyway ownership cutover.

## Requestor and approvals

- Application owner:
- DBA/database owner:
- Security approver:
- Change approver:
- Requested by:
- Request date:

## Evidence to collect

The DBA must collect one complete evidence package for each of:

- `DEV`
- `UAT`
- `STAGING`
- `PRODUCTION`

All collection is read-only. The DBA must not modify `_prisma_migrations`, application tables, migration metadata, or schema objects.

For every environment, collect the following:

1. PostgreSQL server version and edition.
2. Database name, environment, and schema inventory.
3. `public` and application schema object inventory:
   - tables
   - columns and types
   - constraints
   - CHECK constraints and constraint validation state
   - indexes, including index predicates
   - partial indexes and their predicates
   - sequences
   - views
   - functions
   - triggers
   - enums
   - partitions
   - extensions
   - object ownership
   - privileges
4. Existing migration metadata:
   - `_prisma_migrations` records and migration statuses
   - `_prisma_migrations` migration names and applied timestamps
   - any existing Flyway history table and records, if present
5. Current Prisma migration directory mapping against applied migration names.
6. Database users and roles with privileges relevant to migrations, plus schema ownership.
7. Row counts or other safe validation for migration-sensitive tables, if requested by the DBA.
8. Backup configuration and last successful restore test or documented recovery evidence.
9. Database change/audit configuration and recent manual schema changes, if available.
10. Maintenance, deployment, and cutover windows.
11. Read-only evidence export location and checksum.

## Required environment procedures

### DEV evidence package

The `DEV` evidence package must contain one complete, timestamped set of the required catalog, migration, Prisma, checksum, and schema-dump evidence described below.

### UAT evidence package

The `UAT` evidence package must contain one complete, timestamped set of the required catalog, migration, Prisma, checksum, and schema-dump evidence described below.

### STAGING evidence package

The `STAGING` evidence package must contain one complete, timestamped set of the required catalog, migration, Prisma, checksum, and schema-dump evidence described below.

### PRODUCTION evidence package

The `PRODUCTION` evidence package must contain one complete, timestamped set of the required catalog, migration, Prisma, checksum, and schema-dump evidence described below. Store its schema dump and supporting evidence in restricted storage.

Use the following procedure for `DEV`, `UAT`, `STAGING`, and `PRODUCTION`. Do not substitute a partial or filtered procedure for a different environment.

1. Record the collection metadata listed below.
2. Capture PostgreSQL version and installed extensions.
3. Capture `_prisma_migrations`.
4. Capture migration status using the approved read-only Prisma inspection process.
5. Capture migration diff using the approved read-only Prisma inspection process.
6. Capture the complete schema dump using the procedure below.
7. Capture catalogs for schemas, tables, columns, constraints, indexes, partial indexes, enums, sequences, views, functions, triggers, ownership, and privileges.
8. Validate that the evidence archive is complete and checksum it.
9. Store the evidence in the environment-appropriate restricted location.
10. Add DBA and application-owner sign-off only after completeness review.

Repeat this procedure independently for each environment. Evidence from one environment must not be reused as evidence for another.

## Required collection metadata

Every environment evidence package must include:

- `Environment`
- `Collection Timestamp UTC`
- `Collector`
- `Collector Role`
- `Repository Commit`
- `Prisma Version`
- `PostgreSQL Version`
- `Evidence Storage Location`
- `Access Profile Identifier`

The repository commit for migration comparison is `751a6bf0d6a7e353588fd22e1615943d18a939e5`. The expected source migration inventory at that commit contains 23 migration SQL files.

## Migration history and checksum reconciliation

The DBA or reconciliation reviewer must compare database migration history with the 23 migration SQL files in `prisma/migrations/` at repository commit `751a6bf0d6a7e353588fd22e1615943d18a939e5`.

The package must report:

- missing migrations
- unexpected migrations
- checksum mismatches
- failed migrations
- rolled-back migrations
- duplicate migrations

Run the duplicate migration history query in the read-only evidence session:

```sql
SELECT migration_name, COUNT(*) AS record_count
FROM _prisma_migrations
GROUP BY migration_name
HAVING COUNT(*) > 1
ORDER BY migration_name;
```

The DBA must not modify `_prisma_migrations`. No row deletion, row update, sequence repair, or checksum rewrite is permitted while collecting evidence.

Capture migration names, applied timestamps, started timestamps, finished timestamps, rollback or failure fields, and stored checksums where available. Preserve the original evidence even when a mismatch is found.

## Prisma migration evidence

Prisma migration evidence must include read-only observations:

- `prisma migrate status`
- `prisma migrate diff`
- the Prisma CLI/version used
- repository commit
- environment
- complete command output or a documented equivalent output artifact
- migration names and status for every repository migration

Commands must not be executed as part of evidence collection. This request defines the evidence package that the DBA must provide using an approved, read-only process.

## Schema dump procedure

The approved read-only schema dump procedure is:

```sh
pg_dump \
  --schema-only \
  --format=plain \
  --file="$ARTIFACT_DIR/<environment>-schema.sql" \
  "service=<approved-read-only-profile>"
```

Replace `<environment>` with `DEV`, `UAT`, `STAGING`, or `PRODUCTION`. Replace `ARTIFACT_DIR` with the approved restricted evidence directory.

The schema dump must include:

- schemas
- tables and columns
- constraints and constraint validation state
- indexes and index predicates
- partial indexes
- sequences
- enums and enum ordering
- views
- functions
- triggers
- extensions
- object ownership
- privileges

The dump must preserve ownership and privileges. Production dumps must be stored in restricted storage. Credentials, password lines, connection strings, and secret-bearing environment variables must not be included in evidence.

## PostgreSQL-specific review coverage

Each evidence package must include explicit coverage of:

- CHECK constraints
- constraint validation state, including `convalidated`
- partial indexes
- index predicates
- enum type names and ordering
- installed extensions
- functions
- triggers
- schema, table, sequence, function, and trigger ownership
- object privileges and migration-role privileges

## Schema and migration checksums

The evidence package must include:

- each migration SQL file checksum for the referenced repository commit
- `_prisma_migrations` recorded checksum values
- the delivered schema dump checksum
- the evidence archive checksum
- the method and tool used to calculate every checksum

Checksum mismatches must be preserved as findings and must not be repaired during evidence collection.

## Output requirements

- Evidence must be read-only and collected by the DBA/database owner.
- Provide environment, collection timestamp, database version, evidence method, and approver.
- Do not include passwords, connection strings, secrets, or personal data.
- Preserve output integrity with a secure artifact location and checksum.
- Record any gaps, exceptions, or inaccessible objects.

## Explicitly excluded actions

The requester will not:

- create credentials or secrets;
- connect application services to the database;
- run Flyway or Prisma migration commands;
- create a Flyway history table;
- create or register a baseline;
- change migration ownership;
- alter CI or deployment behavior.

## Evidence delivery

- Delivery location:
- Delivery checksum:
- Delivery timestamp:
- DBA sign-off:
- Application owner sign-off:
