# LaunchGate Backend (SQLite + Hierarchy Permissions v2 + Audit Logs)

FastAPI + SQLite backend that seeds all **21 tables** from both Excel datasets (`LaunchGate_Sample_Database_v1.xlsx` and `LaunchGate_Hierarchy_Permissions_v2.xlsx`) into `data/launchgate.db` and records an immutable audit trail in `audit_logs`.

## Safe Seeding Behavior
- **Reference & Hierarchy Tables** (`users`, `sites`, `roles`, `permissions`, `gate_signatories`, `escalation_rules`, `proxies`, `holiday_calendars`, `commitments`, `thresholds`, `permission_tests`) **upsert** on startup while preserving any saved `password_hash` values.
- **Operational Tables** (`products`, `gates`, `sign_offs`, `phase_history`, `commercial`, `forecasts`, `specs`) **insert only if missing**, so live team edits are never overwritten when restarting the container.

## Run Locally
```bash
docker compose up --build
```
