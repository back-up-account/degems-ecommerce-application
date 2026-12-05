# Prisma Guardrail Report

## Search scope

Repository-wide search for the exact command forms:

- `prisma db push`
- `prisma migrate dev`

## Locations found

| Command form | Location | Usage |
|---|---|---|
| `prisma db push` | `package.json:37` | `db:push` npm script currently maps to `prisma db push` |

No location for `prisma migrate dev` was found.

## Guardrails

- Do not run `prisma db push` or `prisma migrate dev` against shared, staging, or production databases.
- Do not add these commands to deployment or CI automation.
- Do not remove or alter existing commands as part of Flyway preparation.
- New changes require a new migration and review under `docs/database-governance.md`.
- The `db:push` script remains unchanged pending separately authorized Prisma retirement.

## Verification command

```sh
rg -n --hidden -g '!node_modules' -g '!*.tsbuildinfo' 'prisma[[:space:]]+(db[[:space:]]+push|migrate[[:space:]]+dev)' .
```
