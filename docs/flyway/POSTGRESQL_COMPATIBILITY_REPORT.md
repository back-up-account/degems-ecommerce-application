# PostgreSQL 16 compatibility report

## Compatibility basis

The baseline is PostgreSQL DDL generated from the repository Prisma schema and
reconciled against the 23 tracked migrations at commit
`751a6bf0d6a7e353588fd22e1615943d18a939e5`. It uses PostgreSQL-native
`UUID`, `JSONB`, enums, partial indexes, `TIMESTAMP(3)`,
`TIMESTAMPTZ(3)`, and `DOUBLE PRECISION`. No Prisma shadow database, remote
database, or non-PostgreSQL conversion is part of the baseline process.

## Compatibility details

### Enum ordering

PostgreSQL enums have comparison order based on label insertion order. The
baseline therefore preserves the historical append order, including
`UserRole` labels added by migrations 12, 16, and 20, and
`DISPATCH_ACCEPTED`, appended to `FulfillmentEventStatus` in migration 21.
The order in `schema.prisma` differs for these labels and must not be used to
reconstruct the database order.

### Partial-index predicates

PostgreSQL 16 supports all five unique partial indexes without translation.
The predicates in the baseline are exact copies from migrations 17, 18, and
21:

- Payment attempts: `status IN ('initializing', 'pending', 'verified', 'reconciliation_required')`.
- Active dispatch assignment: `status IN ('ASSIGNED', 'ACCEPTED', 'COLLECTED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY')`.
- Promotion campaign/category: `categoryId IS NOT NULL`.
- Promotion campaign/product: `productId IS NOT NULL AND variantId IS NULL`.
- Promotion campaign/variant: `variantId IS NOT NULL`.

Quoted camel-case identifiers are retained. The final unique indexes preserve
PostgreSQL's normal nullable-unique behavior, including multiple null values
where the migration predicate does not exclude them.

### Nullability

Column nullability comes from the final migration state, not just the current
Prisma declarations. In particular, `OrderPackaging.assignedAt` is nullable
because migration 22 drops its original `NOT NULL` constraint. Nullable
foreign-key columns remain nullable and preserve their migration-defined
`SET NULL` or cascade actions. The baseline does not tighten nullability or
add inferred application constraints.

### Defaults

Database defaults remain as written in migrations: `CURRENT_TIMESTAMP`,
booleans, integer defaults, enum defaults, and text defaults are retained.
Prisma's client-side UUID generation is not converted into a database UUID
default. `@updatedAt` fields without a migration-time database default remain
without one. `ShippingSettings.updatedAt` is the documented exception: its
table-creation migration sets `DEFAULT CURRENT_TIMESTAMP`, which the baseline
keeps even though the current Prisma model does not describe that default.
The migration-created default `ShippingSettings` row is retained.

### CHECK constraints

All 17 migration-authored checks are represented, including the estimate
constraints that were initially added `NOT VALID` and later validated by the
chain. Their baseline declarations are validated immediately when created;
the completed migration state does not contain unvalidated checks.

## PostgreSQL 16 validation method

`.github/workflows/flyway-validation.yml` provisions a PostgreSQL 16 service
with ephemeral CI credentials. `scripts/test-flyway.sh` refuses databases
outside the `degems_flyway_test_<suffix>` naming convention, requires an empty
test database, applies Flyway V1, runs Flyway `validate`, and compares the
installed catalog inventory with the baseline's tables, columns, enum labels
and order, indexes, constraints, partial indexes, and sequences.

The workflow also runs `npx prisma generate` and unit tests. Integration tests
are intentionally not launched in this Flyway job: the existing integration
runner invokes `prisma migrate deploy`, which remains part of the current
pre-cutover Prisma workflow and must not be run against a database already
initialized by Flyway. No PostgreSQL server was contacted and no migration was
executed during this repository change; runtime PG16 validation is pending
the workflow run.

