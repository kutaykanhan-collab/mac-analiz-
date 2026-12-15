"""Celery uygulaması ve zamanlama (Europe/Istanbul).

Çalıştırma:
  celery -A app.workers.tasks worker -l info
  celery -A app.workers.tasks beat -l info
"""
from __future__ import annotations

from celery import Celery
from celery.schedules import crontab

from ..core.config import get_settings
from ..pipeline import jobs

s = get_settings()
app = Celery("spor", broker=s.redis_url, backend=s.redis_url)
app.conf.update(timezone=s.timezone, enable_utc=False, task_acks_late=True, worker_prefetch_multiplier=1,
                task_time_limit=30 * 60, broker_connection_retry_on_startup=True)


@app.task(name="ingest_results", autoretry_for=(Exception,), retry_backoff=300, max_retries=3)
def ingest_results_task() -> dict:
    return jobs.ingest_results()


@app.task(name="analyze", autoretry_for=(Exception,), retry_backoff=300, max_retries=2)
def analyze_task(make_coupons: bool = True) -> dict:
    return jobs.analyze(make_coupons=make_coupons)


@app.task(name="settle")
def settle_task() -> dict:
    return jobs.settle()


@app.task(name="backfill", time_limit=6 * 3600)
def backfill_task(days: int = 365) -> dict:
    return jobs.backfill(days)


app.conf.beat_schedule = {
    # Gece: biten maçları al, kuponları sonuçlandır
    "results-night": {"task": "ingest_results", "schedule": crontab(hour=s.settle_hour, minute=7)},
    "settle-night": {"task": "settle", "schedule": crontab(hour=s.settle_hour, minute=37)},
    # Sabah: bülten + analiz + günün kuponları (bir kez)
    "results-morning": {"task": "ingest_results", "schedule": crontab(hour=s.bulletin_hour, minute=13)},
    "daily-coupons": {"task": "analyze", "schedule": crontab(hour=s.analysis_hour, minute=3),
                      "kwargs": {"make_coupons": True}},
    # Gün içi: oran ve analiz tazeleme (kuponlar sabit kalır)
    "refresh": {"task": "analyze", "schedule": crontab(hour="12-23/2", minute=23), "kwargs": {"make_coupons": False}},
    # Akşam: gün içinde biten maçlar
    "results-evening": {"task": "ingest_results", "schedule": crontab(hour="18,23", minute=51)},
    "settle-evening": {"task": "settle", "schedule": crontab(hour="19,23", minute=55)},
}
