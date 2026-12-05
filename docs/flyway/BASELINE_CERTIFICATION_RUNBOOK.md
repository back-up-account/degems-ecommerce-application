# Flyway Baseline Certification Runbook

## Purpose

Certify whether a verified Flyway baseline may be created and registered. This runbook contains no baseline SQL and does not authorize execution.

## Certification gates

All gates are mandatory.

1. **Source control gate:** the expected migration history and required repository files are tracked.
2. **Evidence gate:** DBA-approved, read-only evidence is complete for the target environment.
3. **Schema reconciliation gate:** live schema objects reconcile with repository migration history and any identified exceptions are approved.
4. **History gate:** existing Prisma and Flyway migration metadata is inventoried.
5. **Backup gate:** a restorable database backup and recovery procedure are verified.
6. **Checksum gate:** migration checksums and any mismatch investigations are resolved.
7. **Security gate:** least-privilege migration access and credential handling are approved.
8. **Cutover gate:** a separate approval process authorizes ownership transition; baseline certification does not itself authorize cutover.

## Required evidence

- DBA evidence package delivered from `docs/flyway/DBA_EVIDENCE_REQUEST.md`.
- Database and schema inventory.
- Database version and environment details.
- Prisma migration status and mapping.
- Existing Flyway history inventory, if any.
- Backup and recovery evidence.
- Manual-change and audit evidence.
- Migration checksum inventory.
- Named DBA and application approvals.

## Approval workflow

1. DBA collects and securely delivers evidence.
2. Database owner reviews evidence completeness and reconciles schema state.
3. Application owner validates migration history mapping.
4. Security reviewer validates access and secret handling.
5. Change approver confirms rollback and maintenance procedure.
6. Migration owner records the certification decision.
7. Baseline creation remains blocked until every required approver signs off.

## Evidence review sequence

When DBA evidence arrives, reviews must follow this exact sequence:

1. Migration History Review
2. Checksum Reconciliation
3. Production Schema Certification
4. Drift Analysis
5. PostgreSQL Object Review
6. Environment Parity Review
7. Backup & Recovery Review
8. Baseline Eligibility Review

Do not reorder or skip these reviews. A failed earlier stage blocks later baseline eligibility.

## Sign-off checklist

- [ ] Target environment and database identified.
- [ ] DBA evidence package received and checksummed.
- [ ] Schema inventory reconciled.
- [ ] Prisma migration history reconciled.
- [ ] Existing Flyway history evaluated.
- [ ] Checksum mismatches investigated and resolved.
- [ ] Restorable backup verified.
- [ ] Rollback plan documented and tested where feasible.
- [ ] Database owner approval recorded.
- [ ] Application owner approval recorded.
- [ ] Security approval recorded.
- [ ] Change approval recorded.
- [ ] Certification result is `Proceed` or `Do Not Proceed`.

## Explicit stop conditions

Stop immediately if evidence is incomplete, live and repository state conflict without an approved explanation, a checksum mismatch is unresolved, backup recovery is unverified, or the required approvers have not signed off.
