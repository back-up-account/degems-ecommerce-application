# DBA Drift Reconciliation Checklist

This checklist is for use after the DBA evidence packages arrive. It does not authorize reconciliation activity, baseline creation, migration execution, or database changes.

## Repository source

- Repository commit: `751a6bf0d6a7e353588fd22e1615943d18a939e5`
- Expected migration SQL inventory: 23 files
- Prisma schema source: `prisma/schema.prisma`
- Migration directory: `prisma/migrations/`

## 1. Migration SQL versus `_prisma_migrations`

For each of `DEV`, `UAT`, `STAGING`, and `PRODUCTION`, record:

- [ ] Repository migration name is present in `_prisma_migrations`
- [ ] `_prisma_migrations` name is present in the repository inventory
- [ ] Applied migration count matches the repository migration set
- [ ] Migration is not duplicated
- [ ] Migration is not failed or pending unexpectedly
- [ ] Migration is not recorded as rolled back unexpectedly
- [ ] Stored checksum matches the migration SQL checksum
- [ ] Applied timestamp and migration ordering are recorded
- [ ] Missing, unexpected, and unresolved entries have an owner and disposition

No `_prisma_migrations` record may be modified during reconciliation.

## 2. `schema.prisma` versus live schema

For each environment, compare:

- [ ] Models and table mappings
- [ ] Fields and database column names
- [ ] Data types and defaults
- [ ] Nullability
- [ ] Primary keys
- [ ] Foreign keys
- [ ] CHECK constraints
- [ ] Unique constraints
- [ ] Ordinary and partial indexes
- [ ] Enums and enum ordering
- [ ] Sequences
- [ ] Views
- [ ] Functions
- [ ] Triggers
- [ ] Extensions
- [ ] Ownership and privileges

Record each difference as expected, manual drift, migration gap, evidence gap, or unauthorized change.

## 3. Migration SQL versus live catalog

For each migration at commit `751a6bf0d6a7e353588fd22e1615943d18a939e5`, compare its declared SQL effects with the live PostgreSQL catalog:

- [ ] Schema and table creation
- [ ] Columns and defaults
- [ ] Constraint names and definitions
- [ ] Constraint validation state
- [ ] Index names, predicates, and uniqueness
- [ ] Partial-index predicates
- [ ] Enum names and ordering
- [ ] Sequence ownership and defaults
- [ ] View definitions
- [ ] Function definitions
- [ ] Trigger definitions
- [ ] Extensions
- [ ] Object ownership
- [ ] Privileges
- [ ] Drop or rename effects

## 4. Environment parity

Create a separate result for every pair:

- [ ] DEV versus UAT
- [ ] DEV versus STAGING
- [ ] DEV versus PRODUCTION
- [ ] UAT versus STAGING
- [ ] UAT versus PRODUCTION
- [ ] STAGING versus PRODUCTION

Compare:

- [ ] PostgreSQL version
- [ ] Migration history
- [ ] Migration checksums
- [ ] Schema dump
- [ ] Extensions
- [ ] Objects and definitions
- [ ] Enum ordering
- [ ] Partial indexes
- [ ] Constraints
- [ ] Ownership and privileges
- [ ] Approved environment exceptions

No environment difference is approved until a named owner records the disposition.

## Evidence disposition

For every discrepancy, record:

- [ ] Environment
- [ ] Object or migration identifier
- [ ] Evidence source
- [ ] Observed state
- [ ] Repository state
- [ ] Classification
- [ ] Owner
- [ ] Required remediation
- [ ] Approval
- [ ] Resolution status

This checklist only defines future reconciliation work. It must not be used to alter database objects or migration history.
