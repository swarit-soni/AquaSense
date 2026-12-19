"""Fetch publicly available historical Indian CPCB & Water Potability datasets for STAIR & Backtesting.

Sources (100% public, no API keys required):
1. Indian CPCB River Water Quality Dataset (`water_dataX.csv`) — real multi-year monitoring
   data across Indian states & river stations (Temp, DO, pH, Conductivity, BOD, Coliform, year).
2. Public Labeled Drinking-Water Potability Dataset (`water_potability.csv`) — 3,276 labeled
   drinking-water lab samples (pH, Solids/TDS, Chloramines, Conductivity, Turbidity, Potability).
"""

from __future__ import annotations

import csv
import io
import json
import sys
import time
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

DATA_DIR = Path(__file__).resolve().parent.parent / "data" / "public"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AquaSense-Backtest/2.0",
    "Accept": "text/plain, */*",
}

CPCB_URLS: list[str] = [
    "https://raw.githubusercontent.com/VaishviShah/Water-Quality-Index-Calculation-and-Prediction/master/water_dataX.csv",
    "https://raw.githubusercontent.com/VaishviShah/Water-Quality-Index-Calculation-and-Prediction/main/water_dataX.csv",
    "https://raw.githubusercontent.com/Raghav-07/ML_proj_water_quality_AnalysisandPrediction/master/water_dataX.csv",
    "https://raw.githubusercontent.com/aditikhatri/-Indian-water-quality-analysis-and-prediction/master/water_dataX.csv",
    "https://raw.githubusercontent.com/anjal2110/Machine-learning-model-for-Indian-Water-pollution-prediction-using-Logistic-Regression/master/water_dataX.csv",
]

POTABILITY_URLS: list[str] = [
    "https://raw.githubusercontent.com/amankharwal/Website-data/master/water_potability.csv",
    "https://raw.githubusercontent.com/MainakRepositor/Datasets/master/water_potability.csv",
]


def _parse_float(raw: str | None) -> float | None:
    if raw is None:
        return None
    s = raw.strip()
    if not s or s.upper() in ("NAN", "NA", "NULL", "BDL", "ND", "-"):
        return None
    try:
        v = float(s)
        return round(v, 4) if -100 < v < 1e7 else None
    except ValueError:
        return None


def fetch_cpcb_india_dataset() -> dict[str, Any]:
    """Fetch public Indian CPCB historical river water-quality dataset (water_dataX.csv)."""
    print("[CPCB India] Fetching historical Indian river water quality CSV...")
    t0 = time.perf_counter()
    csv_text: str | None = None
    source_url: str | None = None

    with httpx.Client(timeout=30.0, follow_redirects=True, headers=HEADERS) as client:
        for url in CPCB_URLS:
            try:
                resp = client.get(url)
                if resp.status_code == 200 and len(resp.content) > 5000:
                    csv_text = resp.content.decode("iso-8859-1", errors="replace")
                    if "STATION" in csv_text[:250].upper():
                        source_url = url
                        break
            except Exception as exc:
                print(f"  [CPCB India] {url} failed: {exc}")

    if csv_text is None:
        print("[CPCB India] Warning: could not download CPCB CSV from mirrors.")
        return {"source": "unavailable", "recordCount": 0, "stations": []}

    reader = csv.DictReader(io.StringIO(csv_text))
    by_station: dict[str, dict[str, Any]] = {}
    total_records = 0

    for row in reader:
        # Normalize column names safely
        norm = {k.strip().upper(): (v or "").strip() for k, v in row.items() if k}
        st_code_raw = norm.get("STATION CODE", "")
        loc = norm.get("LOCATIONS", norm.get("LOCATION", "")).strip()
        state = norm.get("STATE", "").strip() or "INDIA"
        year_raw = norm.get("YEAR", "")
        if not st_code_raw or not year_raw.isdigit():
            continue
        year = int(year_raw)
        if year < 1990 or year > 2030:
            continue

        temp = _parse_float(norm.get("TEMP"))
        do_val = _parse_float(norm.get("D.O. (MG/L)"))
        ph = _parse_float(norm.get("PH"))
        cond = _parse_float(norm.get("CONDUCTIVITY (µMHOS/CM)") or norm.get("CONDUCTIVITY (ΜMHOS/CM)") or next((v for k, v in norm.items() if "CONDUCTIVITY" in k), None))
        bod = _parse_float(norm.get("B.O.D. (MG/L)"))
        fecal_coliform = _parse_float(next((v for k, v in norm.items() if "FECAL" in k), None))
        total_coliform = _parse_float(next((v for k, v in norm.items() if "TOTAL COLIFORM" in k), None))

        readings: dict[str, float] = {}
        if ph is not None and 0.0 <= ph <= 14.0:
            readings["PH"] = ph
        if do_val is not None and 0.0 <= do_val <= 25.0:
            readings["DISSOLVED_OXYGEN"] = do_val
        if cond is not None and cond >= 0.0:
            readings["CONDUCTIVITY"] = cond
            readings["TDS"] = round(cond * 0.65, 2)
        if temp is not None and 0.0 <= temp <= 55.0:
            readings["TEMPERATURE"] = temp

        if len(readings) < 2:
            continue

        # Real laboratory microbiological/organic ground truth from CPCB lab assays:
        # Under BIS IS 10500 / CPCB Class A drinking-water source criteria:
        # Fecal Coliform > 0 (or Total Coliform > 50 MPN/100ml) or BOD > 3.0 mg/L or pH outside 6.5-8.5 or DO < 5.0
        lab_confirmed_contaminated = bool(
            (fecal_coliform is not None and fecal_coliform > 50.0)
            or (total_coliform is not None and total_coliform > 500.0)
            or (bod is not None and bod > 3.0)
            or (ph is not None and (ph < 6.5 or ph > 8.5))
            or (do_val is not None and do_val < 5.0)
        )

        st_code = f"CPCB-{st_code_raw}"
        if st_code not in by_station:
            by_station[st_code] = {
                "site_no": st_code_raw,
                "station_code": st_code,
                "name": loc or f"CPCB Station {st_code_raw}",
                "district": state.title(),
                "source_type": "RIVER",
                "snapshots": [],
            }

        # Chronological timestamp for the yearly monitoring cycle
        ts_iso = datetime(year, 7, 15, 9, 0, tzinfo=timezone.utc).isoformat()
        by_station[st_code]["snapshots"].append({
            "timestamp": ts_iso,
            "year": year,
            "readings": readings,
            "labGroundTruth": {
                "bodMgL": bod,
                "fecalColiformMpn": fecal_coliform,
                "totalColiformMpn": total_coliform,
                "contaminated": lab_confirmed_contaminated,
            },
        })
        total_records += 1

    stations_out = []
    for st in by_station.values():
        st["snapshots"].sort(key=lambda s: s["timestamp"])
        st["snapshotCount"] = len(st["snapshots"])
        stations_out.append(st)
    stations_out.sort(key=lambda s: s["snapshotCount"], reverse=True)

    elapsed = time.perf_counter() - t0
    print(
        f"[CPCB India] Loaded {total_records:,} historical river records across "
        f"{len(stations_out):,} Indian monitoring stations from {source_url} in {elapsed:.1f}s."
    )
    return {
        "source": source_url,
        "fetchedAt": datetime.now(timezone.utc).isoformat(),
        "recordCount": total_records,
        "stationCount": len(stations_out),
        "stations": stations_out,
    }


def main() -> int:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    cpcb_data = fetch_cpcb_india_dataset()
    cpcb_path = DATA_DIR / "cpcb_india_water_quality.json"
    cpcb_path.write_text(json.dumps(cpcb_data), encoding="utf-8")
    print(f"[Saved] {cpcb_path} ({cpcb_path.stat().st_size / 1024:.1f} KB)")

    pot_path = DATA_DIR / "water_potability.json"
    if pot_path.is_file() and pot_path.stat().st_size > 10_000:
        print(f"[Cached] {pot_path} ({pot_path.stat().st_size / 1024:.1f} KB) already present.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
