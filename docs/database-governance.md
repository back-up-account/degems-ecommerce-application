# Database Migration Governance

## Scope

This policy applies to all schema migration artifacts in the Prisma migration history and the future Flyway migration repository. It governs review, release, checksum, and emergency handling without changing current migration ownership or CI behavior.

## Migration immutability

- Released migration SQL files are immutable.
- Never edit, rename, reorder, delete, or recheck any migration SQL file after it has been applied to an environment.
- A correction or follow-up change must be implemented as a new migration.
- Migration directories and file names must remain stable once released.
- Application changes must not rewrite existing migration history.

## Checksum governance

- Migration checksums are integrity records and must not be manually rewritten to conceal drift.
- Record the original checksum, observed checksum, migration identifier, environment, and timestamp for every mismatch.
- Stop affected migration execution on a checksum mismatch until a DBA or database owner investigates.
- Compare repository artifacts and database history before deciding whether drift is accidental, unauthorized, or an incomplete deployment.
- Never repair a mismatch by editing a released migration or by deleting Flyway or Prisma history records.

## Review requirements

- Schema changes require a peer review from a database-aware reviewer.
- Reviews must confirm the migration is additive or explicitly approved, has a rollback or forward-fix plan, and does not modify released SQL.
- Production migrations require DBA/database-owner approval and evidence of a deployable backup or rollback plan.
- Migrations affecting shared or destructive operations require change-window approval.
- Pull requests must preserve migration immutability and include only the files for the newly introduced migration.

## Emergency process

1. Stop affected deployments and migration jobs.
2. Preserve logs, checksum values, migration history queries, and relevant repository revision.
3. Notify the DBA/database owner and application owner.
4. Investigate whether drift came from an unexpected application, manual database change, or checksum mismatch.
5. Use an approved forward migration or documented operational recovery process. Do not alter released SQL or history metadata as an emergency shortcut.
6. Record the incident, decision, approvers, and follow-up migration identifiers.
7. Resume normal release flow only after both the database owner and migration owner sign off.
