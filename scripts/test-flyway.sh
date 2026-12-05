#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

for command in psql python3 flyway; do
  if ! command -v "$command" >/dev/null 2>&1; then
    printf 'Required command not found: %s\n' "$command" >&2
    exit 1
  fi
done

: "${DATABASE_URL:?Set DATABASE_URL to a dedicated empty PostgreSQL test database.}"
: "${FLYWAY_URL:?Set FLYWAY_URL to the same dedicated PostgreSQL test database.}"
: "${FLYWAY_USER:?Set FLYWAY_USER for the ephemeral test database.}"
: "${FLYWAY_PASSWORD:?Set FLYWAY_PASSWORD for the ephemeral test database.}"

python3 - "$DATABASE_URL" "$FLYWAY_URL" <<'PY'
import re
import sys
from urllib.parse import unquote, urlparse

database_url, flyway_url = sys.argv[1:]
parsed = urlparse(database_url)
database_name = unquote(parsed.path.lstrip("/"))
flyway_match = re.match(r"^jdbc:postgresql://[^/]+/([^?]+)", flyway_url)
if parsed.scheme not in {"postgres", "postgresql"}:
    raise SystemExit("DATABASE_URL must use the PostgreSQL URL scheme.")
if not re.fullmatch(r"degems_flyway_test_[a-z0-9_]+", database_name):
    raise SystemExit("Refusing to run outside a dedicated degems_flyway_test_<suffix> database.")
if not flyway_match or unquote(flyway_match.group(1)) != database_name:
    raise SystemExit("DATABASE_URL and FLYWAY_URL must target the same test database.")
PY

database_object_count="$(
  psql -X -qAt "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "
    SELECT
      (SELECT count(*)
       FROM pg_catalog.pg_class AS c
       JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public'
         AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f'))
      + (SELECT count(*)
         FROM pg_catalog.pg_type AS t
         JOIN pg_catalog.pg_namespace AS n ON n.oid = t.typnamespace
         WHERE n.nspname = 'public' AND t.typtype IN ('b', 'c', 'd', 'e', 'r', 'm'))
      + (SELECT count(*)
         FROM pg_catalog.pg_proc AS p
         JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public')
      + (SELECT count(*)
         FROM pg_catalog.pg_namespace
         WHERE nspname NOT IN ('pg_catalog', 'information_schema', 'public')
           AND nspname !~ '^pg_')
  "
)"
if [[ "$database_object_count" != "0" ]]; then
  printf 'Refusing to migrate a non-empty test database (%s user objects found).\n' "$database_object_count" >&2
  exit 1
fi

flyway -configFiles="$ROOT/flyway.conf" \
  -url="$FLYWAY_URL" -user="$FLYWAY_USER" -password="$FLYWAY_PASSWORD" migrate
flyway -configFiles="$ROOT/flyway.conf" \
  -url="$FLYWAY_URL" -user="$FLYWAY_USER" -password="$FLYWAY_PASSWORD" validate

python3 - "$ROOT/database/flyway/baseline/V1__initial_baseline.sql" "$DATABASE_URL" <<'PY'
import re
import subprocess
import sys
from pathlib import Path

baseline_path, database_url = sys.argv[1:]
sql = Path(baseline_path).read_text()

expected_tables = {
    "Account", "AdminAuthThrottle", "AdminRecoveryCode", "AuditLog", "Cart",
    "CartItem", "Category", "DeliveryAttempt", "DeliveryHandover", "DeliveryZone",
    "DispatchAssignment", "DispatchRider", "FulfillmentEvent", "InventoryReservation",
    "InvoiceAccess", "Notification", "Order", "OrderItem", "OrderPackaging",
    "Payment", "PaymentAttempt", "PaymentProviderEvent", "PaymentReconciliationLog",
    "PaymentRefund", "PendingAccount", "PickupLocation", "Product", "ProductVariant",
    "PromotionCampaign", "PromotionTarget", "Session", "ShippingSettings",
    "StorefrontBanner", "User", "VerificationToken",
}
expected_enum_labels = {
    "UserRole": ["CUSTOMER", "ADMIN", "CATALOG_STAFF", "INVENTORY_STAFF",
                 "FULFILLMENT_STAFF", "FINANCE_STAFF", "DEMO_ADMIN",
                 "PACKAGING_STAFF", "DISPATCH_MANAGER", "RIDER"],
    "FulfillmentEventStatus": ["PAYMENT_CONFIRMED", "AWAITING_PROCESSING",
                               "FORWARD_TO_PACKAGING", "PACKAGING_IN_PROGRESS",
                               "READY_FOR_DISPATCH", "DISPATCH_ASSIGNED", "DISPATCHED",
                               "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED",
                               "DELIVERY_FAILED", "RESCHEDULED", "DISPATCH_ACCEPTED"],
    "PackagingStatus": ["ASSIGNED", "IN_PROGRESS", "ISSUE_REPORTED", "COMPLETED",
                        "READY_FOR_DISPATCH"],
    "DispatchAssignmentStatus": ["ASSIGNED", "ACCEPTED", "COLLECTED", "IN_TRANSIT",
                                 "OUT_FOR_DELIVERY", "DELIVERED", "FAILED",
                                 "RESCHEDULED", "REASSIGNED"],
    "DeliveryAttemptStatus": ["SUCCESSFUL", "CUSTOMER_UNAVAILABLE", "INCORRECT_ADDRESS",
                              "FAILED", "RESCHEDULED"],
    "PromotionDiscountType": ["PERCENTAGE", "AMOUNT_OFF"],
    "PromotionCampaignStatus": ["DRAFT", "PUBLISHED", "PAUSED", "WITHDRAWN"],
    "StorefrontBannerType": ["GREETING", "FESTIVE", "PROMOTION", "NEW_PRODUCT",
                             "ANNOUNCEMENT"],
    "StorefrontBannerPlacement": ["HOME_HERO", "HOME_ANNOUNCEMENT", "CATALOG_TOP"],
    "StorefrontBannerStatus": ["DRAFT", "PUBLISHED", "PAUSED", "WITHDRAWN"],
}
expected_checks = {
    "ShippingSettings_freeShippingThreshold_check",
    "ShippingSettings_valid_delivery_deadline",
    "PickupLocation_latitude_check",
    "PickupLocation_longitude_check",
    "DeliveryZone_estimatedDelivery_days_check",
    "Order_estimatedDelivery_days_check",
    "PaymentAttempt_amount_check",
    "PaymentAttempt_receivedAmount_check",
    "PaymentRefund_amount_check",
    "PromotionCampaign_valid_discount",
    "PromotionCampaign_valid_schedule",
    "PromotionTarget_one_scope",
    "OrderItem_nonnegative_promotion_discount",
    "OrderItem_promotion_price_snapshot",
    "StorefrontBanner_valid_schedule",
    "StorefrontBanner_nonnegative_order",
    "StorefrontBanner_valid_cta",
}
expected_partial_indexes = {
    "PaymentAttempt_one_active_per_order_key",
    "DispatchAssignment_one_active_per_order_idx",
    "PromotionTarget_campaign_category_key",
    "PromotionTarget_campaign_product_key",
    "PromotionTarget_campaign_variant_key",
}
expected_unique_constraints = {
    "OrderPackaging_orderId_key",
    "DeliveryHandover_orderId_key",
}

table_blocks = re.findall(r'CREATE TABLE "([^"]+)" \((.*?)\n\);', sql, re.S)
tables_from_sql = {name for name, _ in table_blocks}
columns_from_sql = {
    f"{table}.{column}"
    for table, body in table_blocks
    for column in re.findall(r'^\s{4}"([^"]+)"\s+', body, re.M)
}
indexes_from_sql = set(re.findall(r'CREATE (?:UNIQUE )?INDEX "([^"]+)"', sql))
primary_key_indexes_from_sql = set(re.findall(r'CONSTRAINT "([^"]+)" PRIMARY KEY', sql))
unique_constraint_indexes_from_sql = set(re.findall(r'CONSTRAINT "([^"]+)" UNIQUE', sql))
all_indexes_from_sql = indexes_from_sql | primary_key_indexes_from_sql | unique_constraint_indexes_from_sql
constraints_from_sql = set(re.findall(r'CONSTRAINT "([^"]+)"', sql))
unique_constraints_from_sql = set(re.findall(r'CONSTRAINT "([^"]+)" UNIQUE', sql))
enum_blocks = re.findall(r'CREATE TYPE "([^"]+)" AS ENUM \((.*?)\);', sql, re.S)
enum_labels_from_sql = {
    name: re.findall(r"'((?:[^']|'')*)'", labels)
    for name, labels in enum_blocks
}
check_names_from_sql = set(re.findall(r'ADD CONSTRAINT "([^"]+)"\s+CHECK', sql))
index_definitions = dict(re.findall(r'CREATE (?:UNIQUE )?INDEX "([^"]+)"(.*?);', sql, re.S))
partial_index_names_from_sql = {
    name for name, definition in index_definitions.items()
    if re.search(r'\bWHERE\b', definition)
}

def require(condition, message):
    if not condition:
        raise SystemExit(message)

require(tables_from_sql == expected_tables, "Baseline table inventory does not match the reviewed Migration 23 contract.")
require(len(columns_from_sql) == 350, f"Expected 350 baseline columns, found {len(columns_from_sql)}.")
require(enum_labels_from_sql == expected_enum_labels, "Baseline enum names or label order differ from the Migration 23 contract.")
require(len(indexes_from_sql) == 79, f"Expected 79 baseline index statements, found {len(indexes_from_sql)}.")
require(len(all_indexes_from_sql) == 115, f"Expected 115 total baseline indexes including primary keys, found {len(all_indexes_from_sql)}.")
require(unique_constraints_from_sql == expected_unique_constraints, "Baseline unique constraints differ from the migration chain.")
require(partial_index_names_from_sql == expected_partial_indexes, "Baseline partial-index inventory differs from the migration chain.")
require(check_names_from_sql == expected_checks, "Baseline CHECK-constraint inventory differs from the migration chain.")
require(len(constraints_from_sql) == 109, f"Expected 109 named constraints, found {len(constraints_from_sql)}.")

migration_files = sorted(Path("prisma/migrations").glob("*/migration.sql"))
require(len(migration_files) == 23, f"Expected 23 tracked Prisma migration SQL files, found {len(migration_files)}.")
migration_sql = "\n".join(path.read_text() for path in migration_files)

def postgres_identifier(name):
    return name.encode("utf-8")[:63].decode("utf-8")

chain_index_statements = {
    postgres_identifier(name)
    for name in re.findall(r'CREATE (?:UNIQUE )?INDEX "([^"]+)"', migration_sql)
}
chain_index_statements -= {
    postgres_identifier(name)
    for name in re.findall(r'DROP INDEX "([^"]+)"', migration_sql)
}
chain_unique_constraints = set(re.findall(r'CONSTRAINT "([^"]+)" UNIQUE', migration_sql))
chain_foreign_keys = set(re.findall(r'CONSTRAINT "([^"]+)"\s+FOREIGN KEY', migration_sql))
chain_checks = set(re.findall(r'CONSTRAINT "([^"]+)"\s+CHECK', migration_sql))
baseline_foreign_keys = set(re.findall(r'CONSTRAINT "([^"]+)"\s+FOREIGN KEY', sql))
baseline_checks = set(re.findall(r'CONSTRAINT "([^"]+)"\s+CHECK', sql))

def partial_predicates(text):
    definitions = re.findall(r'CREATE (?:UNIQUE )?INDEX "([^"]+)"(.*?);', text, re.S)
    return {
        postgres_identifier(name): re.sub(r'\s+', ' ', definition.split("WHERE", 1)[1]).strip()
        for name, definition in definitions
        if re.search(r'\bWHERE\b', definition)
    }

require(chain_index_statements == indexes_from_sql, "Baseline index statements differ from the final Prisma migration chain.")
require(chain_unique_constraints == unique_constraints_from_sql, "Baseline unique constraints differ from the final Prisma migration chain.")
require(chain_foreign_keys == baseline_foreign_keys, "Baseline foreign keys differ from the final Prisma migration chain.")
require(chain_checks == baseline_checks, "Baseline CHECK constraints differ from the final Prisma migration chain.")
require(partial_predicates(migration_sql) == partial_predicates(sql), "Baseline partial-index predicates differ from the final Prisma migration chain.")

def query(sql_text):
    result = subprocess.run(
        ["psql", "-X", "-A", "-t", "-F", "|", database_url,
         "-v", "ON_ERROR_STOP=1", "-c", sql_text],
        check=True, text=True, capture_output=True,
    )
    return [line for line in result.stdout.splitlines() if line]

actual_tables = set(query("""
    SELECT tablename
    FROM pg_catalog.pg_tables
    WHERE schemaname = 'public' AND tablename <> 'flyway_schema_history'
"""))
actual_columns = set(query("""
    SELECT table_name || '.' || column_name
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name <> 'flyway_schema_history'
"""))
actual_indexes = set(query("""
    SELECT indexname
    FROM pg_catalog.pg_indexes
    WHERE schemaname = 'public' AND tablename <> 'flyway_schema_history'
"""))
actual_constraints = set(query("""
    SELECT c.conname
    FROM pg_catalog.pg_constraint AS c
    JOIN pg_catalog.pg_class AS t ON t.oid = c.conrelid
    JOIN pg_catalog.pg_namespace AS n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public' AND t.relname <> 'flyway_schema_history'
"""))
actual_enum_rows = query("""
    SELECT t.typname || '|' || e.enumlabel
    FROM pg_catalog.pg_type AS t
    JOIN pg_catalog.pg_namespace AS n ON n.oid = t.typnamespace
    JOIN pg_catalog.pg_enum AS e ON e.enumtypid = t.oid
    WHERE n.nspname = 'public'
    ORDER BY t.typname, e.enumsortorder
""")
actual_enum_labels = {}
for row in actual_enum_rows:
    name, label = row.split("|", 1)
    actual_enum_labels.setdefault(name, []).append(label)
actual_partial_indexes = set(query("""
    SELECT i.relname
    FROM pg_catalog.pg_index AS x
    JOIN pg_catalog.pg_class AS i ON i.oid = x.indexrelid
    JOIN pg_catalog.pg_class AS t ON t.oid = x.indrelid
    JOIN pg_catalog.pg_namespace AS n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public' AND t.relname <> 'flyway_schema_history'
      AND x.indpred IS NOT NULL
"""))
actual_sequences = query("""
    SELECT c.relname
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'S'
""")

for label, expected, actual in (
    ("tables", tables_from_sql, actual_tables),
    ("columns", columns_from_sql, actual_columns),
    ("indexes", all_indexes_from_sql, actual_indexes),
    ("constraints", constraints_from_sql, actual_constraints),
):
    require(expected == actual,
            f"{label} differ from baseline SQL; missing={sorted(expected - actual)}, extra={sorted(actual - expected)}")
require(actual_enum_labels == enum_labels_from_sql, "Installed PostgreSQL enum labels/order differ from baseline SQL.")
require(actual_partial_indexes == expected_partial_indexes, "Installed PostgreSQL partial indexes differ from the migration chain.")
require(not actual_sequences, f"Unexpected public sequences: {actual_sequences}")

print("Flyway baseline validated: Migration 23 tables, columns, enums, indexes, constraints and sequences match.")
PY
