from datetime import date
from typing import Optional
from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import Base, engine, SessionLocal, get_db
from app.models import (
    User, Site, Product, Gate, SignOff, PhaseHistory, Commercial,
    Forecast, Spec, FieldDefinition, Lookup, Threshold,
    Role, Permission, GateSignatory, EscalationRule, Proxy,
    HolidayCalendar, Commitment, PermissionTest, AuditLog
)
from app.seed import seed_database

app = FastAPI(title="LaunchGate Backend API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()


class ProductCreate(BaseModel):
    name: str
    part_number: Optional[str] = None
    description: Optional[str] = None
    product_line: str = "Amplifiers"
    sub_type: Optional[str] = None
    source: str = "Internal idea"
    originator_id: str = "U01"
    owner_id: str = "U01"
    market_segment: str = "Telecom & Wireless Comms"
    target_customer: Optional[str] = None
    lead_site: str = "UK"
    manufacturing_site: Optional[str] = None
    status: str = "Proposed"
    current_phase: str = "Concept"
    currency: str = "GBP"


class ProductUpdate(BaseModel):
    name: Optional[str] = None
    part_number: Optional[str] = None
    description: Optional[str] = None
    product_line: Optional[str] = None
    sub_type: Optional[str] = None
    lead_site: Optional[str] = None
    manufacturing_site: Optional[str] = None
    status: Optional[str] = None
    current_phase: Optional[str] = None


@app.get("/")
def root():
    return {"service": "LaunchGate Backend API", "status": "ok", "docs": "/docs"}


@app.get("/health")
def health():
    return {"status": "ok"}


# --- Basic Products CRUD ---

@app.get("/products")
def list_products(db: Session = Depends(get_db)):
    return db.query(Product).order_by(Product.product_id).all()

@app.get("/products/dashboard") #returns product data need for display on dashboard page
def get_products_dashboard(db: Session = Depends(get_db)):
    products = db.query(Product).order_by(Product.product_id).all()
    gate_rows = db.query(Gate).order_by(Gate.gate.asc()).all()

    # Group gates by product_id
    gates_by_product = {}
    for g in gate_rows:
        gates_by_product.setdefault(g.product_id, []).append(g) #creates lookup dictionary of products with the gates they've been in

    dashboard_rows = []
    for p in products:
        p_gates = gates_by_product.get(p.product_id, []) #grabs gates belonging to the product

        # Find the next unapproved/pending gate (adjust status strings if needed)
        pending_gates = [
            g for g in p_gates
            if (g.gate_status or "").lower() not in {"approved", "passed", "complete", "completed"} # if a product is in a gate that hasnt been approved yet
        ]
        next_gate_obj = pending_gates[0] if pending_gates else None #

        dashboard_rows.append({
            "id": p.product_id,
            "product": p.name,
            "phase": p.current_phase,
            "next_gate": f"Gate {next_gate_obj.gate}" if next_gate_obj else "Complete", #Show next gate unless the product has finished all gates
            "release": str(p.planned_release_date) if p.planned_release_date else None,
            "status": p.status,
        })

    return dashboard_rows    


@app.get("/products/{product_id}")
def get_product(product_id: str, db: Session = Depends(get_db)):
    prod = db.query(Product).filter(Product.product_id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")
    return prod


@app.post("/products", status_code=201)
def create_product(payload: ProductCreate, db: Session = Depends(get_db)):
    existing = [r[0] for r in db.query(Product.product_id).all()]
    nums = [int(x.split("-")[1]) for x in existing if x.startswith("LG-") and x.split("-")[1].isdigit()]
    next_id = f"LG-{(max(nums) + 1) if nums else 1:04d}"

    prod = Product(
        product_id=next_id,
        date_initiated=date.today(),
        **payload.model_dump(),
    )
    db.add(prod)
    db.commit()
    db.refresh(prod)
    return prod


@app.patch("/products/{product_id}")
def update_product(product_id: str, payload: ProductUpdate, db: Session = Depends(get_db)):
    prod = db.query(Product).filter(Product.product_id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(prod, field, val)
    db.commit()
    db.refresh(prod)
    return prod


@app.delete("/products/{product_id}")
def delete_product(product_id: str, db: Session = Depends(get_db)):
    prod = db.query(Product).filter(Product.product_id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")
    db.delete(prod)
    db.commit()
    return {"deleted": product_id}


# --- Simple Read Endpoints for All Tables ---

@app.get("/users")
def list_users(db: Session = Depends(get_db)):
    return [
        {k: v for k, v in u.__dict__.items() if k not in ("_sa_instance_state", "password_hash")}
        for u in db.query(User).order_by(User.user_id).all()
    ]


@app.get("/sites")
def list_sites(db: Session = Depends(get_db)):
    return db.query(Site).order_by(Site.site_code).all()


@app.get("/roles")
def list_roles(db: Session = Depends(get_db)):
    return db.query(Role).all()


@app.get("/permissions")
def list_permissions(db: Session = Depends(get_db)):
    return db.query(Permission).order_by(Permission.id).all()


@app.get("/gate-signatories")
def list_gate_signatories(db: Session = Depends(get_db)):
    return db.query(GateSignatory).order_by(GateSignatory.gate, GateSignatory.id).all()


@app.get("/escalation-rules")
def list_escalation_rules(db: Session = Depends(get_db)):
    return db.query(EscalationRule).order_by(EscalationRule.id).all()


@app.get("/proxies")
def list_proxies(db: Session = Depends(get_db)):
    return db.query(Proxy).order_by(Proxy.proxy_id).all()


@app.get("/holiday-calendars")
def list_holiday_calendars(db: Session = Depends(get_db)):
    return db.query(HolidayCalendar).order_by(HolidayCalendar.site_code, HolidayCalendar.date).all()


@app.get("/commitments")
def list_commitments(db: Session = Depends(get_db)):
    return db.query(Commitment).order_by(Commitment.year, Commitment.product_line).all()


@app.get("/audit-logs")
def list_audit_logs(db: Session = Depends(get_db)):
    return db.query(AuditLog).order_by(AuditLog.id.desc()).all()


@app.get("/gates")
def list_gates(db: Session = Depends(get_db)):
    return db.query(Gate).order_by(Gate.id).all()


@app.get("/sign-offs")
def list_sign_offs(db: Session = Depends(get_db)):
    return db.query(SignOff).order_by(SignOff.id).all()


@app.get("/phase-history")
def list_phase_history(db: Session = Depends(get_db)):
    return db.query(PhaseHistory).order_by(PhaseHistory.id).all()


@app.get("/commercial")
def list_commercial(db: Session = Depends(get_db)):
    return db.query(Commercial).order_by(Commercial.id).all()


@app.get("/forecasts")
def list_forecasts(db: Session = Depends(get_db)):
    return db.query(Forecast).order_by(Forecast.id).all()


@app.get("/specs")
def list_specs(db: Session = Depends(get_db)):
    return db.query(Spec).order_by(Spec.id).all()


@app.get("/field-definitions")
def list_field_definitions(db: Session = Depends(get_db)):
    return db.query(FieldDefinition).order_by(FieldDefinition.id).all()


@app.get("/lookups")
def list_lookups(db: Session = Depends(get_db)):
    return db.query(Lookup).order_by(Lookup.id).all()


@app.get("/thresholds")
def list_thresholds(db: Session = Depends(get_db)):
    return db.query(Threshold).all()
