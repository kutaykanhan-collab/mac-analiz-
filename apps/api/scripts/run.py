"""Komut satırı.

  python -m scripts.run init-db                 # tabloları oluştur (alembic upgrade head ile aynı)
  python -m scripts.run backfill --days 365     # geçmiş sonuçları doldur (ilk kurulum)
  python -m scripts.run ingest                  # son günlerin sonuçları
  python -m scripts.run analyze [--date 2026-12-15] [--no-coupons]
  python -m scripts.run settle
  python -m scripts.run static --data ../../data --site ../web/public
      Sunucusuz mod (GitHub Actions + Pages): veri çek, analiz et, kupon üret, sonuçlandır, JSON yaz.
  python -m scripts.run offline --archive DIR --date 2026-12-15 --out out.json
      Veritabanı ve internet olmadan, Maçkolik arşiv dosyalarından (mackolik_YYYY-MM-DD.json)
      ve football-data CSV'lerinden analiz + kupon üretir. Model denemesi için.
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

TZ = ZoneInfo("Europe/Istanbul")


def offline(archive: Path, day: date, out: Path | None, csv_dir: Path | None) -> None:
    from app.analysis.params import ModelParams
    from app.pipeline.daily import DayInput, run_day
    from app.providers.football_data import parse_csv
    from app.providers.mackolik import load_archive

    results, days = load_archive(archive)
    if day.isoformat() not in days:
        raise SystemExit(f"{archive} içinde {day} bülteni yok")
    detailed = []
    for p in (csv_dir or archive).glob("*_[0-9][0-9][0-9][0-9].csv"):
        detailed += parse_csv(p.read_bytes(), p.stem.split("_")[0])
    inp = DayInput(day=day, fixtures=days[day.isoformat()].fixtures,
                   results=[r for r in results if r.date < day], detailed_results=detailed)
    res = run_day(inp, ModelParams(), now=datetime.combine(day, datetime.min.time(), TZ))
    print(json.dumps(res.stats, ensure_ascii=False, indent=1))
    for c in res.coupons:
        print(f"\n[{c.name}] oran {c.total_odds} | tutma %{c.p_hit * 100:.1f} | EV {c.expected_value:+.1%} | "
              f"stake %{c.stake_pct * 100:.2f}{' | TAHMİNİ ORAN' if c.odds_estimated else ''}")
        for l in c.legs:
            print(f"   {l.kickoff:%H:%M} {l.home} - {l.away} | {l.label} @ {l.odds} (p={l.p:.2f})")
    if out:
        out.write_text(json.dumps({"stats": res.stats,
                                   "analyses": [a.model_dump(mode="json") for a in res.analyses],
                                   "coupons": [c.model_dump(mode="json") for c in res.coupons]},
                                  ensure_ascii=False), encoding="utf-8")
        print(f"\nYazıldı: {out}")


def main() -> None:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("init-db")
    b = sub.add_parser("backfill")
    b.add_argument("--days", type=int, default=365)
    sub.add_parser("ingest")
    a = sub.add_parser("analyze")
    a.add_argument("--date", type=date.fromisoformat)
    a.add_argument("--no-coupons", action="store_true")
    sub.add_parser("settle")
    o = sub.add_parser("offline")
    o.add_argument("--archive", type=Path, required=True)
    o.add_argument("--csv-dir", type=Path)
    o.add_argument("--date", type=date.fromisoformat, required=True)
    o.add_argument("--out", type=Path)
    st = sub.add_parser("static", help="Sunucusuz mod: veriyi çek, analiz et, site JSON'larını yaz (GitHub Actions)")
    st.add_argument("--data", type=Path, required=True, help="Kalıcı durum klasörü (repoda data/)")
    st.add_argument("--site", type=Path, required=True, help="Site çıktısı (apps/web/public)")
    st.add_argument("--date", type=date.fromisoformat)
    st.add_argument("--offline-archive", type=Path, help="Test: Maçkolik arşiv klasörü")
    st.add_argument("--backfill-days", type=int, default=240)
    st.add_argument("--max-backfill", type=int, default=90)
    args = ap.parse_args()

    if args.cmd == "static":
        import logging
        logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
        from app.pipeline.static_site import build
        meta = build(args.data, args.site, args.date, args.offline_archive, args.backfill_days, args.max_backfill)
        print(json.dumps(meta, ensure_ascii=False, indent=1))
        return

    if args.cmd == "offline":
        return offline(args.archive, args.date, args.out, args.csv_dir)

    from app.pipeline import jobs
    if args.cmd == "init-db":
        from app.core.db import Base, engine
        from app.models import tables  # noqa: F401  (tabloları kaydeder)
        Base.metadata.create_all(engine())
        print("Tablolar hazır")
    elif args.cmd == "backfill":
        print(jobs.backfill(args.days))
    elif args.cmd == "ingest":
        print(jobs.ingest_results())
    elif args.cmd == "analyze":
        print(jobs.analyze(args.date, not args.no_coupons))
    elif args.cmd == "settle":
        print(jobs.settle())


if __name__ == "__main__":
    main()
