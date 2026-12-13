import os
from datetime import date, datetime
import openpyxl
from sqlalchemy.orm import Session
from app.models import (
    User, Site, Product, Gate, SignOff, PhaseHistory, Commercial,
    Forecast, Spec, FieldDefinition, Lookup, Threshold,
    Role, Permission, GateSignatory, EscalationRule, Proxy,
    HolidayCalendar, Commitment, PermissionTest
)

DATA_FILE_V1 = os.getenv("DATA_FILE_V1", "/app/data/LaunchGate_Sample_Database_v1.xlsx")
DATA_FILE_V2 = os.getenv("DATA_FILE_V2", "/app/data/LaunchGate_Hierarchy_Permissions_v2.xlsx")


def _to_date(val):
    if val is None or val == "":
        return None
    if isinstance(val, datetime):
        return val.date()
    if isinstance(val, date):
        return val
    return datetime.strptime(str(val)[:10], "%Y-%m-%d").date()


def _to_bool(val, default=False):
    if isinstance(val, bool):
        return val
    if val is None or str(val).strip() == "":
        return default
    return str(val).strip().upper() in {"Y", "YES", "TRUE", "1"}


def _clean_str(val):
    if val is None:
        return None
    s = str(val).strip()
    return None if s in ("", "—", "None") else s


def _read_sheet(wb, sheet_name):
    ws = wb[sheet_name]
    headers = [ws.cell(1, c).value for c in range(1, ws.max_column + 1)]
    rows = []
    for r in range(2, ws.max_row + 1):
        vals = [ws.cell(r, c).value for c in range(1, ws.max_column + 1)]
        if any(v is not None for v in vals):
            rows.append(dict(zip(headers, vals)))
    return rows


def seed_database(db: Session):
    if not os.path.exists(DATA_FILE_V1) or not os.path.exists(DATA_FILE_V2):
        print("Excel seed files not found — starting with existing/empty tables.")
        return

    wb1 = openpyxl.load_workbook(DATA_FILE_V1, data_only=True)
    wb2 = openpyxl.load_workbook(DATA_FILE_V2, data_only=True)

    # ==========================================================================
    # PART A: REFERENCE & HIERARCHY TABLES -> ALWAYS UPSERT (Safe to re-run)
    # ==========================================================================

    # 1. Upsert Users from Dataset 2 'People' sheet (supersedes Dataset 1 'Users')
    #    Pass 1: insert/update user rows without reports_to_id (self-referential FK)
    pending_managers = {}
    for row in _read_sheet(wb2, "People"):
        uid = str(row["user_id"]).strip()
        pline = _clean_str(row.get("product_line"))
        if pline == "All":
            pline = None
        mgr = _clean_str(row.get("reports_to_id"))
        if mgr:
            pending_managers[uid] = mgr

        existing = db.get(User, uid)
        if existing:
            existing.name = str(row["name"]).strip()
            existing.job_title = _clean_str(row.get("job_title"))
            existing.role = str(row["role"]).strip()
            existing.product_line = pline
            existing.site = str(row["site"]).strip()
            existing.active = _to_bool(row.get("active"), default=True)
            existing.email = _clean_str(row.get("email"))
            existing.mfa_enrolled = _to_bool(row.get("mfa_enrolled"), default=False)
            existing.notes = _clean_str(row.get("notes"))
            # Note: existing.password_hash is intentionally preserved!
        else:
            db.add(User(
                user_id=uid,
                name=str(row["name"]).strip(),
                job_title=_clean_str(row.get("job_title")),
                role=str(row["role"]).strip(),
                product_line=pline,
                site=str(row["site"]).strip(),
                active=_to_bool(row.get("active"), default=True),
                email=_clean_str(row.get("email")),
                mfa_enrolled=_to_bool(row.get("mfa_enrolled"), default=False),
                notes=_clean_str(row.get("notes")),
            ))
    db.flush()

    #    Pass 2: wire up reports_to_id now that all U01..U19 records exist
    for uid, mgr_id in pending_managers.items():
        u = db.get(User, uid)
        if u:
            u.reports_to_id = mgr_id
    db.flush()

    # 2. Upsert Sites
    for row in _read_sheet(wb2, "Sites"):
        code = str(row["site_code"]).strip()
        existing = db.get(Site, code)
        if existing:
            existing.site_name = str(row["site_name"]).strip()
            existing.site_type = str(row["site_type"]).strip()
            existing.exec_user_id = str(row["exec_user_id"]).strip()
            existing.time_zone = str(row["time_zone"]).strip()
            existing.notes = _clean_str(row.get("notes"))
        else:
            db.add(Site(
                site_code=code,
                site_name=str(row["site_name"]).strip(),
                site_type=str(row["site_type"]).strip(),
                exec_user_id=str(row["exec_user_id"]).strip(),
                time_zone=str(row["time_zone"]).strip(),
                notes=_clean_str(row.get("notes")),
            ))
    db.flush()

    # 3. Upsert Roles
    for row in _read_sheet(wb2, "Roles"):
        rname = str(row["role"]).strip()
        existing = db.get(Role, rname)
        if existing:
            existing.what_they_do = str(row["what_they_do"]).strip()
            existing.data_scope = str(row["data_scope"]).strip()
        else:
            db.add(Role(
                role=rname,
                what_they_do=str(row["what_they_do"]).strip(),
                data_scope=str(row["data_scope"]).strip(),
            ))

    # 4. Upsert Permissions (packs all 9 role columns into role_matrix_json)
    role_cols = [
        "Employee", "Engineer", "Project manager", "Product line leader",
        "Director of Engineering", "Director of Quality", "Exec",
        "Senior management", "Admin"
    ]
    for row in _read_sheet(wb2, "Permissions"):
        act = str(row["action"]).strip()
        matrix = {rc: str(row[rc]).strip() for rc in role_cols if rc in row and row[rc] is not None}
        existing = db.query(Permission).filter(Permission.action == act).first()
        if existing:
            existing.role_matrix_json = matrix
            existing.notes = _clean_str(row.get("notes"))
        else:
            db.add(Permission(
                action=act,
                role_matrix_json=matrix,
                notes=_clean_str(row.get("notes")),
            ))

    # 5. Upsert GateSignatories
    for row in _read_sheet(wb2, "GateSignatories"):
        g_num = int(row["gate"])
        s_role = str(row["signatory_role"]).strip()
        deemed = float(row["deemed_approved_after_working_days"]) if row.get("deemed_approved_after_working_days") is not None else None
        existing = db.query(GateSignatory).filter(
            GateSignatory.gate == g_num,
            GateSignatory.signatory_role == s_role
        ).first()
        if existing:
            existing.transition = str(row["transition"]).strip()
            existing.resolves_to = str(row["resolves_to"]).strip()
            existing.must_sign = _to_bool(row.get("must_sign"), default=True)
            existing.signing_order = _clean_str(row.get("order"))
            existing.deemed_approved_after_working_days = deemed
            existing.notes = _clean_str(row.get("notes"))
        else:
            db.add(GateSignatory(
                gate=g_num,
                transition=str(row["transition"]).strip(),
                signatory_role=s_role,
                resolves_to=str(row["resolves_to"]).strip(),
                must_sign=_to_bool(row.get("must_sign"), default=True),
                signing_order=_clean_str(row.get("order")),
                deemed_approved_after_working_days=deemed,
                notes=_clean_str(row.get("notes")),
            ))

    # 6. Upsert EscalationRules
    for row in _read_sheet(wb2, "EscalationRules"):
        ev = str(row["event"]).strip()
        existing = db.query(EscalationRule).filter(EscalationRule.event == ev).first()
        if existing:
            existing.who_is_told = str(row["who_is_told"]).strip()
            existing.when = str(row["when"]).strip()
            existing.notes = _clean_str(row.get("notes"))
        else:
            db.add(EscalationRule(
                event=ev,
                who_is_told=str(row["who_is_told"]).strip(),
                when=str(row["when"]).strip(),
                notes=_clean_str(row.get("notes")),
            ))

    # 7. Upsert Proxies
    for row in _read_sheet(wb2, "Proxies"):
        px_id = str(row["proxy_id"]).strip()
        existing = db.get(Proxy, px_id)
        if existing:
            existing.principal_id = str(row["principal_id"]).strip()
            existing.proxy_user_id = str(row["proxy_id_user"]).strip()
            existing.valid_from = _to_date(row["valid_from"])
            existing.valid_to = _to_date(row["valid_to"])
            existing.gates_covered = str(row["gates_covered"]).strip()
            existing.reason = _clean_str(row.get("reason"))
        else:
            db.add(Proxy(
                proxy_id=px_id,
                principal_id=str(row["principal_id"]).strip(),
                proxy_user_id=str(row["proxy_id_user"]).strip(),
                valid_from=_to_date(row["valid_from"]),
                valid_to=_to_date(row["valid_to"]),
                gates_covered=str(row["gates_covered"]).strip(),
                reason=_clean_str(row.get("reason")),
            ))

    # 8. Upsert HolidayCalendars
    for row in _read_sheet(wb2, "HolidayCalendars"):
        s_code = str(row["site_code"]).strip()
        h_date = _to_date(row["date"])
        existing = db.query(HolidayCalendar).filter(
            HolidayCalendar.site_code == s_code,
            HolidayCalendar.date == h_date
        ).first()
        if existing:
            existing.name = str(row["name"]).strip()
            existing.type = str(row["type"]).strip()
        else:
            db.add(HolidayCalendar(
                site_code=s_code,
                date=h_date,
                name=str(row["name"]).strip(),
                type=str(row["type"]).strip(),
            ))

    # 9. Upsert Commitments
    for row in _read_sheet(wb2, "Commitments"):
        pline = str(row["product_line"]).strip()
        yr = int(row["year"])
        existing = db.query(Commitment).filter(
            Commitment.product_line == pline,
            Commitment.year == yr
        ).first()
        if existing:
            existing.products_into_volume_production = int(row["products_into_volume_production"])
            existing.set_by_id = str(row["set_by_id"]).strip()
            existing.set_date = _to_date(row["set_date"])
            existing.status = str(row["status"]).strip()
        else:
            db.add(Commitment(
                product_line=pline,
                year=yr,
                products_into_volume_production=int(row["products_into_volume_production"]),
                set_by_id=str(row["set_by_id"]).strip(),
                set_date=_to_date(row["set_date"]),
                status=str(row["status"]).strip(),
            ))

    # 10. Upsert PermissionTests (reference test matrix)
    for row in _read_sheet(wb2, "PermissionTests"):
        tid = str(row["test_id"]).strip()
        existing = db.get(PermissionTest, tid)
        if existing:
            existing.user = str(row["user"]).strip()
            existing.action = str(row["action"]).strip()
            existing.expected_result = str(row["expected_result"]).strip()
            existing.why = _clean_str(row.get("why"))
        else:
            db.add(PermissionTest(
                test_id=tid,
                user=str(row["user"]).strip(),
                action=str(row["action"]).strip(),
                expected_result=str(row["expected_result"]).strip(),
                why=_clean_str(row.get("why")),
            ))

    # 11. Upsert Thresholds (from Dataset 1)
    for row in _read_sheet(wb1, "Thresholds"):
        key = str(row["setting"]).strip()
        val = row["value"]
        if isinstance(val, (datetime, date)):
            val = val.strftime("%Y-%m-%d")
        existing = db.get(Threshold, key)
        if existing:
            existing.value_json = val
            existing.note = _clean_str(row.get("note"))
        else:
            db.add(Threshold(setting=key, value_json=val, note=_clean_str(row.get("note"))))

    # 12. Seed FieldDefinitions & Lookups if empty
    if db.query(FieldDefinition).count() == 0:
        for row in _read_sheet(wb1, "FieldDefinitions"):
            db.add(FieldDefinition(
                product_line=str(row["product_line"]).strip(),
                sub_type=None if row.get("sub_type") in (None, "") else str(row.get("sub_type")),
                parameter=str(row["parameter"]).strip(),
                unit=None if row.get("unit") in (None, "") else str(row.get("unit")),
                data_type=str(row["data_type"]).strip(),
                allowed_values=None if row.get("allowed_values") in (None, "") else str(row.get("allowed_values")),
                required_at_gate1=_to_bool(row.get("required_at_gate1")),
            ))

    if db.query(Lookup).count() == 0:
        for row in _read_sheet(wb1, "Lookups"):
            db.add(Lookup(
                list=str(row["list"]).strip(),
                value=str(row["value"]).strip(),
                note=_clean_str(row.get("note")),
            ))

    # ==========================================================================
    # PART B: OPERATIONAL PRODUCT DATA -> INSERT IF MISSING (Never overwrite edits)
    # ==========================================================================

    replacements = {}
    for row in _read_sheet(wb1, "Products"):
        pid = str(row["product_id"]).strip()
        if db.get(Product, pid):
            continue  # Preserve live team edits!
        if row.get("replacement_product_id"):
            replacements[pid] = str(row["replacement_product_id"]).strip()
        db.add(Product(
            product_id=pid,
            part_number=row.get("part_number"),
            name=str(row["name"]).strip(),
            description=row.get("description"),
            product_line=str(row["product_line"]).strip(),
            sub_type=row.get("sub_type"),
            source=str(row["source"]).strip(),
            originator_id=str(row["originator_id"]).strip(),
            owner_id=str(row["owner_id"]).strip(),
            market_segment=str(row["market_segment"]).strip(),
            target_customer=row.get("target_customer"),
            lead_site=str(row["lead_site"]).strip(),
            manufacturing_site=row.get("manufacturing_site"),
            status=str(row["status"]).strip(),
            current_phase=str(row["current_phase"]).strip(),
            funnel_priority=int(row["funnel_priority"]) if row.get("funnel_priority") is not None else None,
            date_initiated=_to_date(row["date_initiated"]),
            planned_release_date=_to_date(row.get("planned_release_date")),
            risk_new_process=_to_bool(row.get("risk_new_process")),
            risk_new_supplier=_to_bool(row.get("risk_new_supplier")),
            risk_new_technology=_to_bool(row.get("risk_new_technology")),
            risk_new_market=_to_bool(row.get("risk_new_market")),
            currency=str(row.get("currency", "GBP")).strip(),
            eol_notice_date=_to_date(row.get("eol_notice_date")),
            last_time_buy_date=_to_date(row.get("last_time_buy_date")),
            last_shipment_date=_to_date(row.get("last_shipment_date")),
        ))
    db.flush()

    for pid, rep_id in replacements.items():
        prod = db.get(Product, pid)
        if prod:
            prod.replacement_product_id = rep_id

    for row in _read_sheet(wb1, "Gates"):
        pid = str(row["product_id"]).strip()
        g_num = int(row["gate"])
        if not db.query(Gate).filter(Gate.product_id == pid, Gate.gate == g_num).first():
            db.add(Gate(
                product_id=pid,
                gate=g_num,
                transition=str(row["transition"]).strip(),
                original_baseline_date=_to_date(row.get("original_baseline_date")),
                baseline_date=_to_date(row.get("baseline_date")),
                forecast_date=_to_date(row.get("forecast_date")),
                actual_date=_to_date(row.get("actual_date")),
                gate_status=str(row["gate_status"]).strip(),
            ))

    if db.query(SignOff).count() == 0:
        for row in _read_sheet(wb1, "SignOffs"):
            db.add(SignOff(
                product_id=str(row["product_id"]).strip(),
                gate=int(row["gate"]),
                attempt=int(row.get("attempt", 1)),
                signatory_id=str(row["signatory_id"]).strip(),
                decision=str(row["decision"]).strip(),
                date=_to_date(row["date"]),
                proxy_for_id=str(row["proxy_for_id"]).strip() if row.get("proxy_for_id") else None,
                comment=row.get("comment"),
            ))

    if db.query(PhaseHistory).count() == 0:
        for row in _read_sheet(wb1, "PhaseHistory"):
            db.add(PhaseHistory(
                product_id=str(row["product_id"]).strip(),
                date=_to_date(row["date"]),
                event=str(row["event"]).strip(),
                from_phase=row.get("from_phase"),
                to_phase=row.get("to_phase"),
                by_user_id=str(row["by_user_id"]).strip(),
                reason=row.get("reason"),
            ))

    for row in _read_sheet(wb1, "Commercial"):
        pid = str(row["product_id"]).strip()
        if not db.query(Commercial).filter(Commercial.product_id == pid).first():
            drivers = []
            for idx in range(1, 6):
                d_name = row.get(f"driver{idx}_name")
                d_cost = row.get(f"driver{idx}_cost")
                if d_name is not None and d_cost is not None:
                    drivers.append({"name": str(d_name), "cost": float(d_cost)})
            db.add(Commercial(
                product_id=pid,
                currency=str(row.get("currency", "GBP")).strip(),
                bom_cost_baseline=row.get("bom_cost_baseline"),
                bom_cost_current=row.get("bom_cost_current") or 0,
                selling_price_baseline=row.get("selling_price_baseline"),
                selling_price_current=row.get("selling_price_current") or 0,
                nre=row.get("nre") or 0,
                cost_drivers_json=drivers,
            ))

    for row in _read_sheet(wb1, "Forecast"):
        pid = str(row["product_id"]).strip()
        yr = int(row["year"])
        if not db.query(Forecast).filter(Forecast.product_id == pid, Forecast.year == yr).first():
            db.add(Forecast(
                product_id=pid,
                year=yr,
                forecast_volume=int(row.get("forecast_volume") or 0),
                forecast_price=row.get("forecast_price") or 0,
                currency=str(row.get("currency", "GBP")).strip(),
            ))

    if db.query(Spec).count() == 0:
        for row in _read_sheet(wb1, "Specs"):
            db.add(Spec(
                product_id=str(row["product_id"]).strip(),
                parameter=str(row["parameter"]).strip(),
                unit=None if row.get("unit") in (None, "") else str(row.get("unit")),
                target=str(row["target"]),
                measured=str(row["measured"]) if row.get("measured") is not None else None,
                measured_at_gate=int(row["measured_at_gate"]) if row.get("measured_at_gate") is not None else None,
            ))

    db.commit()
