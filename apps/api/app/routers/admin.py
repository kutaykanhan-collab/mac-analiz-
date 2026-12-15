"""Admin uçları (Authorization: Bearer ADMIN_TOKEN)."""
from __future__ import annotations

import math

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from ..analysis.params import ModelParams
from ..analysis.value import kelly
from ..core.db import get_db
from ..core.security import decrypt, encrypt, mask, require_admin
from ..models import tables as t
from ..schemas.api import ApiKeyIn, ApiKeyOut, JobRunOut, ManualCouponIn, ParamsVersionOut

router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_admin)])

JOBS = {"ingest_results", "analyze", "settle", "backfill"}


@router.get("/params", response_model=list[ParamsVersionOut])
def list_params(db: Session = Depends(get_db)) -> list[ParamsVersionOut]:
    rows = db.scalars(select(t.ModelParamsVersion).order_by(t.ModelParamsVersion.created_at.desc())).all()
    if not rows:
        d = ModelParams()
        return [ParamsVersionOut(version=d.version, active=True, note="Varsayılan", params=d.model_dump(), created_at=None)]
    return [ParamsVersionOut(version=r.version, active=r.active, note=r.note, params=r.params, created_at=r.created_at)
            for r in rows]


@router.post("/params", response_model=ParamsVersionOut)
def create_params(params: ModelParams, note: str | None = None, activate: bool = True,
                  db: Session = Depends(get_db)) -> ParamsVersionOut:
    """Yeni parametre versiyonu. Doğrulama ModelParams şemasıyla yapılır."""
    if db.scalar(select(t.ModelParamsVersion).where(t.ModelParamsVersion.version == params.version)):
        raise HTTPException(409, "Bu versiyon adı zaten var")
    if activate:
        db.execute(update(t.ModelParamsVersion).values(active=False))
    row = t.ModelParamsVersion(version=params.version, params=params.model_dump(), active=activate, note=note)
    db.add(row)
    db.commit()
    return ParamsVersionOut(version=row.version, active=row.active, note=row.note, params=row.params,
                            created_at=row.created_at)


@router.post("/params/{version}/activate")
def activate_params(version: str, db: Session = Depends(get_db)) -> dict:
    row = db.scalar(select(t.ModelParamsVersion).where(t.ModelParamsVersion.version == version))
    if row is None:
        raise HTTPException(404, "Versiyon yok")
    db.execute(update(t.ModelParamsVersion).values(active=False))
    row.active = True
    db.commit()
    return {"active": version}


@router.get("/keys", response_model=list[ApiKeyOut])
def list_keys(db: Session = Depends(get_db)) -> list[ApiKeyOut]:
    out = []
    for r in db.scalars(select(t.ApiKey)).all():
        try:
            m = mask(decrypt(r.encrypted_key))
        except Exception:
            m = "(çözülemedi)"
        out.append(ApiKeyOut(provider=r.provider, masked=m, enabled=r.enabled, updated_at=r.updated_at))
    return out


@router.put("/keys", response_model=ApiKeyOut)
def put_key(body: ApiKeyIn, db: Session = Depends(get_db)) -> ApiKeyOut:
    row = db.scalar(select(t.ApiKey).where(t.ApiKey.provider == body.provider))
    if row is None:
        row = t.ApiKey(provider=body.provider, encrypted_key="")
        db.add(row)
    row.encrypted_key, row.enabled = encrypt(body.key), body.enabled
    db.commit()
    return ApiKeyOut(provider=row.provider, masked=mask(body.key), enabled=row.enabled, updated_at=row.updated_at)


@router.delete("/keys/{provider}")
def delete_key(provider: str, db: Session = Depends(get_db)) -> dict:
    row = db.scalar(select(t.ApiKey).where(t.ApiKey.provider == provider))
    if row:
        db.delete(row)
        db.commit()
    return {"deleted": provider}


@router.post("/coupons")
def manual_coupon(body: ManualCouponIn, db: Session = Depends(get_db)) -> dict:
    tot = math.prod(l.odds for l in body.legs)
    p = math.prod(l.p for l in body.legs)
    c = t.Coupon(day=body.day, strategy="manuel", name=body.name, risk=body.risk, total_odds=round(tot, 2),
                 p_hit=round(p, 4), expected_value=round(p * tot - 1, 4), stake_pct=kelly(p, tot, 0.25, 0.015),
                 odds_estimated=False, rationale=[body.note] if body.note else [], model_version="manuel",
                 source="manual")
    for l in body.legs:
        if db.get(t.Match, l.match_id) is None:
            raise HTTPException(404, f"Maç yok: {l.match_id}")
        c.legs.append(t.CouponLeg(match_id=l.match_id, market=l.market, selection=l.selection, line=l.line,
                                  label=l.label, odds=l.odds, p=l.p))
    db.add(c)
    db.commit()
    return {"id": c.id, "total_odds": c.total_odds, "p_hit": c.p_hit}


@router.delete("/coupons/{coupon_id}")
def delete_coupon(coupon_id: int, db: Session = Depends(get_db)) -> dict:
    c = db.get(t.Coupon, coupon_id)
    if c is None:
        raise HTTPException(404, "Kupon yok")
    db.delete(c)
    db.commit()
    return {"deleted": coupon_id}


@router.get("/jobs", response_model=list[JobRunOut])
def job_runs(limit: int = 50, db: Session = Depends(get_db)) -> list[JobRunOut]:
    rows = db.scalars(select(t.JobRun).order_by(t.JobRun.started_at.desc()).limit(limit)).all()
    return [JobRunOut(id=r.id, job=r.job, started_at=r.started_at, finished_at=r.finished_at, ok=r.ok,
                      stats=r.stats or {}, error=r.error) for r in rows]


@router.post("/jobs/{name}")
def trigger_job(name: str, days: int | None = None) -> dict:
    if name not in JOBS:
        raise HTTPException(404, "Bilinmeyen iş")
    from ..workers.tasks import app as celery_app
    kwargs = {"days": days} if name == "backfill" and days else {}
    r = celery_app.send_task(name, kwargs=kwargs)
    return {"task_id": r.id, "job": name}
