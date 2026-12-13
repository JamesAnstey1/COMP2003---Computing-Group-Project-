from datetime import datetime
from sqlalchemy import (
    Column, Integer, String, Text, Boolean, Date, DateTime, Numeric, Float,
    ForeignKey, UniqueConstraint, JSON
)
from app.database import Base


# ==============================================================================
# Dataset 1 & 2 Core Tables (Users/People, Sites, Products, Gates, Financials)
# ==============================================================================

# Table 1: Users (populated from 'People' sheet in Hierarchy Permissions v2, superseding v1 'Users')
class User(Base):
    __tablename__ = "users"

    user_id = Column(String(20), primary_key=True)          # e.g. 'U01'..'U19'
    name = Column(String(100), nullable=False)             # Full name
    job_title = Column(String(120), nullable=True)         # e.g. 'VP Engineering, UK'
    role = Column(String(80), nullable=False)              # e.g. 'Admin', 'Exec', 'Engineer'
    product_line = Column(String(50), nullable=True)       # NULL = All / unrestricted
    site = Column(String(10), nullable=False)              # Site code ('UK', 'US', 'MY', 'TW')
    reports_to_id = Column(String(20), ForeignKey("users.user_id"), nullable=True)
    active = Column(Boolean, nullable=False, default=True) # False for leavers (e.g. U19)
    email = Column(String(150), nullable=True)
    mfa_enrolled = Column(Boolean, nullable=False, default=False)
    notes = Column(Text, nullable=True)
    password_hash = Column(String(255), nullable=True)     # Hashed password (never exposed in API)


# Table 2: Sites (matches 'Sites' sheet in Hierarchy Permissions v2)
class Site(Base):
    __tablename__ = "sites"

    site_code = Column(String(10), primary_key=True)       # 'UK', 'US', 'MY', 'TW'
    site_name = Column(String(120), nullable=False)
    site_type = Column(String(50), nullable=False)         # 'Design' or 'Design and manufacturing'
    exec_user_id = Column(String(20), ForeignKey("users.user_id"), nullable=False)
    time_zone = Column(String(60), nullable=False)
    notes = Column(Text, nullable=True)


# Table 3: Products (matches 'Products' sheet in Sample Database v1)
class Product(Base):
    __tablename__ = "products"

    product_id = Column(String(20), primary_key=True)      # e.g. 'LG-0001'
    part_number = Column(String(30), nullable=True)
    name = Column(String(150), nullable=False)
    description = Column(Text, nullable=True)
    product_line = Column(String(50), nullable=False)
    sub_type = Column(String(50), nullable=True)
    source = Column(String(50), nullable=False)
    originator_id = Column(String(20), ForeignKey("users.user_id"), nullable=False)
    owner_id = Column(String(20), ForeignKey("users.user_id"), nullable=False)
    market_segment = Column(String(80), nullable=False)
    target_customer = Column(String(120), nullable=True)
    lead_site = Column(String(10), nullable=False)
    manufacturing_site = Column(String(10), nullable=True)
    status = Column(String(30), nullable=False, default="Proposed")
    current_phase = Column(String(40), nullable=False, default="Concept")
    funnel_priority = Column(Integer, nullable=True)
    date_initiated = Column(Date, nullable=False)
    planned_release_date = Column(Date, nullable=True)
    risk_new_process = Column(Boolean, nullable=False, default=False)
    risk_new_supplier = Column(Boolean, nullable=False, default=False)
    risk_new_technology = Column(Boolean, nullable=False, default=False)
    risk_new_market = Column(Boolean, nullable=False, default=False)
    currency = Column(String(3), nullable=False, default="GBP")
    eol_notice_date = Column(Date, nullable=True)
    last_time_buy_date = Column(Date, nullable=True)
    last_shipment_date = Column(Date, nullable=True)
    replacement_product_id = Column(String(20), ForeignKey("products.product_id"), nullable=True)


# Table 4: Gates
class Gate(Base):
    __tablename__ = "gates"
    __table_args__ = (UniqueConstraint("product_id", "gate", name="uq_product_gate"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    product_id = Column(String(20), ForeignKey("products.product_id", ondelete="CASCADE"), nullable=False)
    gate = Column(Integer, nullable=False)
    transition = Column(String(60), nullable=False)
    original_baseline_date = Column(Date, nullable=True)
    baseline_date = Column(Date, nullable=True)
    forecast_date = Column(Date, nullable=True)
    actual_date = Column(Date, nullable=True)
    gate_status = Column(String(80), nullable=False)


# Table 5: SignOffs
class SignOff(Base):
    __tablename__ = "sign_offs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    product_id = Column(String(20), ForeignKey("products.product_id", ondelete="CASCADE"), nullable=False)
    gate = Column(Integer, nullable=False)
    attempt = Column(Integer, nullable=False, default=1)
    signatory_id = Column(String(20), nullable=False)
    decision = Column(String(30), nullable=False)
    date = Column(Date, nullable=False)
    proxy_for_id = Column(String(20), ForeignKey("users.user_id"), nullable=True)
    comment = Column(Text, nullable=True)


# Table 6: PhaseHistory
class PhaseHistory(Base):
    __tablename__ = "phase_history"

    id = Column(Integer, primary_key=True, autoincrement=True)
    product_id = Column(String(20), ForeignKey("products.product_id", ondelete="CASCADE"), nullable=False)
    date = Column(Date, nullable=False)
    event = Column(String(30), nullable=False)
    from_phase = Column(String(40), nullable=True)
    to_phase = Column(String(40), nullable=True)
    by_user_id = Column(String(20), nullable=False)
    reason = Column(Text, nullable=True)


# Table 7: Commercial
class Commercial(Base):
    __tablename__ = "commercial"

    id = Column(Integer, primary_key=True, autoincrement=True)
    product_id = Column(String(20), ForeignKey("products.product_id", ondelete="CASCADE"), unique=True, nullable=False)
    currency = Column(String(3), nullable=False, default="GBP")
    bom_cost_baseline = Column(Numeric(10, 2), nullable=True)
    bom_cost_current = Column(Numeric(10, 2), nullable=False, default=0)
    selling_price_baseline = Column(Numeric(10, 2), nullable=True)
    selling_price_current = Column(Numeric(10, 2), nullable=False, default=0)
    nre = Column(Numeric(12, 2), nullable=False, default=0)
    cost_drivers_json = Column(JSON, nullable=False, default=list)


# Table 8: Forecast
class Forecast(Base):
    __tablename__ = "forecasts"
    __table_args__ = (UniqueConstraint("product_id", "year", name="uq_product_forecast_year"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    product_id = Column(String(20), ForeignKey("products.product_id", ondelete="CASCADE"), nullable=False)
    year = Column(Integer, nullable=False)
    forecast_volume = Column(Integer, nullable=False, default=0)
    forecast_price = Column(Numeric(10, 2), nullable=False, default=0)
    currency = Column(String(3), nullable=False, default="GBP")


# Table 9: Specs
class Spec(Base):
    __tablename__ = "specs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    product_id = Column(String(20), ForeignKey("products.product_id", ondelete="CASCADE"), nullable=False)
    parameter = Column(String(60), nullable=False)
    unit = Column(String(20), nullable=True)
    target = Column(String(100), nullable=False)
    measured = Column(String(100), nullable=True)
    measured_at_gate = Column(Integer, nullable=True)


# Table 10: FieldDefinitions
class FieldDefinition(Base):
    __tablename__ = "field_definitions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    product_line = Column(String(50), nullable=False)
    sub_type = Column(String(50), nullable=True)
    parameter = Column(String(60), nullable=False)
    unit = Column(String(20), nullable=True)
    data_type = Column(String(20), nullable=False)
    allowed_values = Column(Text, nullable=True)
    required_at_gate1 = Column(Boolean, nullable=False, default=False)


# Table 11: Lookups
class Lookup(Base):
    __tablename__ = "lookups"

    id = Column(Integer, primary_key=True, autoincrement=True)
    list = Column(String(50), nullable=False)
    value = Column(String(100), nullable=False)
    note = Column(Text, nullable=True)


# Table 12: Thresholds
class Threshold(Base):
    __tablename__ = "thresholds"

    setting = Column(String(80), primary_key=True)
    value_json = Column(JSON, nullable=False)
    note = Column(Text, nullable=True)


# ==============================================================================
# Dataset 2 Tables (Hierarchy, Permissions, Proxies, Holidays, Commitments)
# ==============================================================================

# Table 13: Roles (matches 'Roles' sheet)
class Role(Base):
    __tablename__ = "roles"

    role = Column(String(80), primary_key=True)
    what_they_do = Column(Text, nullable=False)
    data_scope = Column(Text, nullable=False)


# Table 14: Permissions (matches 'Permissions' action-by-role matrix)
class Permission(Base):
    __tablename__ = "permissions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    action = Column(String(160), unique=True, nullable=False)
    role_matrix_json = Column(JSON, nullable=False, default=dict) # {role_name: access_rule}
    notes = Column(Text, nullable=True)


# Table 15: GateSignatories (matches 'GateSignatories' configuration sheet)
class GateSignatory(Base):
    __tablename__ = "gate_signatories"
    __table_args__ = (UniqueConstraint("gate", "signatory_role", name="uq_gate_signatory_role"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    gate = Column(Integer, nullable=False)
    transition = Column(String(60), nullable=False)
    signatory_role = Column(String(80), nullable=False)
    resolves_to = Column(String(120), nullable=False)
    must_sign = Column(Boolean, nullable=False, default=True)
    signing_order = Column(String(60), nullable=True)
    deemed_approved_after_working_days = Column(Float, nullable=True)
    notes = Column(Text, nullable=True)


# Table 16: EscalationRules (matches 'EscalationRules' sheet)
class EscalationRule(Base):
    __tablename__ = "escalation_rules"

    id = Column(Integer, primary_key=True, autoincrement=True)
    event = Column(String(160), unique=True, nullable=False)
    who_is_told = Column(String(160), nullable=False)
    when = Column(String(100), nullable=False)
    notes = Column(Text, nullable=True)


# Table 17: Proxies (matches 'Proxies' sheet - time-limited signing delegations)
class Proxy(Base):
    __tablename__ = "proxies"

    proxy_id = Column(String(20), primary_key=True)        # e.g. 'PX01'
    principal_id = Column(String(20), ForeignKey("users.user_id"), nullable=False)
    proxy_user_id = Column(String(20), ForeignKey("users.user_id"), nullable=False)
    valid_from = Column(Date, nullable=False)
    valid_to = Column(Date, nullable=False)
    gates_covered = Column(String(40), nullable=False)     # e.g. '3, 4, 5'
    reason = Column(Text, nullable=True)


# Table 18: HolidayCalendars (matches 'HolidayCalendars' sheet)
class HolidayCalendar(Base):
    __tablename__ = "holiday_calendars"
    __table_args__ = (UniqueConstraint("site_code", "date", name="uq_site_holiday_date"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    site_code = Column(String(10), ForeignKey("sites.site_code"), nullable=False)
    date = Column(Date, nullable=False)
    name = Column(String(120), nullable=False)
    type = Column(String(80), nullable=False)


# Table 19: Commitments (matches 'Commitments' sheet)
class Commitment(Base):
    __tablename__ = "commitments"
    __table_args__ = (UniqueConstraint("product_line", "year", name="uq_line_year_commitment"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    product_line = Column(String(50), nullable=False)
    year = Column(Integer, nullable=False)
    products_into_volume_production = Column(Integer, nullable=False)
    set_by_id = Column(String(20), ForeignKey("users.user_id"), nullable=False)
    set_date = Column(Date, nullable=False)
    status = Column(String(80), nullable=False)


# Table 20: PermissionTests (matches 'PermissionTests' verification matrix)
class PermissionTest(Base):
    __tablename__ = "permission_tests"

    test_id = Column(String(20), primary_key=True)         # e.g. 'T01'..'T20'
    user = Column(String(120), nullable=False)
    action = Column(Text, nullable=False)
    expected_result = Column(String(120), nullable=False)
    why = Column(Text, nullable=True)


# ==============================================================================
# Table 21: AuditLogs (Platform-wide immutable audit trail)
# ==============================================================================

class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    timestamp = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
    actor_id = Column(String(20), ForeignKey("users.user_id"), nullable=False, index=True)
    acting_as_proxy_for_id = Column(String(20), ForeignKey("users.user_id"), nullable=True)
    action = Column(String(80), nullable=False, index=True)      # e.g. CREATE_PRODUCT, UPDATE_PRODUCT, SIGN_GATE, WAIVE_GATE, VIEW_PRODUCT, EXPORT_DATA
    entity_type = Column(String(40), nullable=False, index=True) # e.g. 'product', 'gate', 'user', 'proxy', 'setting'
    entity_id = Column(String(40), nullable=True, index=True)    # e.g. 'LG-0001'
    product_line = Column(String(50), nullable=True, index=True) # Enables Product Line Leaders to filter logs for their line
    is_admin_action = Column(Boolean, nullable=False, default=False) # Flags Admin actions on product data/approvals
    reason = Column(Text, nullable=True)                         # Mandatory reason for admin overrides, waivers, rejections, etc.
    details_json = Column(JSON, nullable=True)                   # Before/after field changes or extra context
