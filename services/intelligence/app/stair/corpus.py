"""Hierarchical Corpus Builder for STAIR (Structure-Aware Information Retriever).

Builds a unified multi-level Table-of-Contents (ToC) tree combining:
1. Authoritative Drinking-Water Standards & Engineering SOP Manuals:
   - BIS IS 10500:2012 (Indian Standard Drinking Water Specification)
   - CPHEEO Manual on Water Supply and Treatment
   - WHO Guidelines for Drinking-Water Quality (4th Ed.)
2. Public Historical Water-Quality Datasets (embedded into structured episode hierarchies):
   - USGS NWIS continuous multi-parameter river telemetry (grouped by Basin > Station > Season > Episode)
   - Public Labeled Water Potability dataset (grouped by Dominant Pattern > Risk Band > Archetype)
"""

from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Any

from app.cri.baselines import classify_season_bucket
from app.cri.safety_floor import BIS_IS_10500_DEFAULTS
from app.cri.schemas import WaterParameter
from app.stair.schemas import StairDocType, StairNode

PUBLIC_DATA_DIR = Path(__file__).resolve().parent.parent.parent / "data" / "public"


def _make_node(
    node_id: str,
    breadcrumb: list[str],
    title: str,
    parent_id: str | None,
    doc_type: StairDocType,
    summary: str,
    content: str,
    metadata: dict[str, Any] | None = None,
) -> StairNode:
    return StairNode(
        nodeId=node_id,
        path=" > ".join(breadcrumb),
        breadcrumb=breadcrumb,
        title=title,
        level=len(breadcrumb) - 1,
        parentId=parent_id,
        childrenIds=[],
        docType=doc_type,
        summary=summary,
        content=content,
        metadata=metadata or {},
    )


def _link_children(nodes: list[StairNode]) -> list[StairNode]:
    by_id = {n.nodeId: n for n in nodes}
    for n in nodes:
        if n.parentId and n.parentId in by_id:
            if n.nodeId not in by_id[n.parentId].childrenIds:
                by_id[n.parentId].childrenIds.append(n.nodeId)
    return nodes


def build_regulatory_and_sop_tree() -> list[StairNode]:
    """Build the authoritative hierarchical tree for BIS IS 10500:2012, CPHEEO, and WHO manuals."""
    nodes: list[StairNode] = []

    # =========================================================================
    # 1. BIS IS 10500:2012 — Indian Standard Drinking Water Specification
    # =========================================================================
    nodes.append(
        _make_node(
            "BIS_IS_10500",
            ["BIS_IS_10500_2012"],
            "BIS IS 10500:2012 — Drinking Water Specification (Second Revision)",
            None,
            StairDocType.REGULATORY_STANDARD,
            "Statutory Indian drinking-water quality limits, acceptable vs permissible thresholds, sampling, and bacteriological requirements.",
            "Bureau of Indian Standards IS 10500:2012 establishes mandatory acceptable limits and permissible limits in the absence of an alternate source for drinking water across physical, chemical, toxic, and bacteriological parameters.",
            {"parameters": ["PH", "TURBIDITY", "TDS", "RESIDUAL_CHLORINE", "DISSOLVED_OXYGEN", "CONDUCTIVITY"]},
        )
    )

    # Table 1: Organoleptic and Physical Parameters
    nodes.append(
        _make_node(
            "BIS_T1",
            ["BIS_IS_10500_2012", "Table_1_Organoleptic_Physical"],
            "Table 1 — Organoleptic and Physical Parameters",
            "BIS_IS_10500",
            StairDocType.REGULATORY_STANDARD,
            "Statutory physical drinking-water limits including pH, Turbidity, and Total Dissolved Solids (TDS).",
            "Table 1 defines physical and organoleptic limits for potable water: pH (6.5-8.5, no relaxation), Turbidity (1 NTU acceptable, 5 NTU permissible), and TDS (500 mg/L acceptable, 2000 mg/L permissible).",
            {"parameters": ["PH", "TURBIDITY", "TDS"]},
        )
    )
    nodes.append(
        _make_node(
            "BIS_T1_PH",
            ["BIS_IS_10500_2012", "Table_1_Organoleptic_Physical", "Clause_4_1_pH"],
            "Clause 4.1 — pH Value (6.5 to 8.5, No Relaxation)",
            "BIS_T1",
            StairDocType.REGULATORY_STANDARD,
            "pH acceptable limit 6.5–8.5 with strictly NO relaxation; deviations indicate chemical spill, acidification, or alkaline intrusion.",
            "BIS IS 10500:2012 Table 1 Serial No. (iv): Requirement (Acceptable Limit) for pH is 6.5 to 8.5. Permissible Limit in the Absence of Alternate Source: No relaxation. Test method: IS 3025 (Part 11). Acidic pH (<6.5) accelerates heavy-metal leaching and pipe corrosion; alkaline pH (>8.5) impairs chlorine disinfection efficacy. Immediate intake isolation and heavy-metals/COD confirmatory testing required on breach.",
            {
                "parameters": ["PH"],
                "patternTypes": ["ACIDIFICATION_SHIFT", "ALKALINE_SPIKE", "INDUSTRIAL_CHEMICAL_DISCHARGE"],
                "clause": "BIS IS 10500:2012 Table 1 (iv)",
                "labTests": ["BIS_HEAVY_METALS", "BIS_CHEMICAL_OXYGEN_DEMAND"],
            },
        )
    )
    nodes.append(
        _make_node(
            "BIS_T1_TURBIDITY",
            ["BIS_IS_10500_2012", "Table_1_Organoleptic_Physical", "Clause_4_2_Turbidity"],
            "Clause 4.2 — Turbidity (1 NTU Acceptable / 5 NTU Permissible)",
            "BIS_T1",
            StairDocType.REGULATORY_STANDARD,
            "Turbidity acceptable limit 1 NTU, permissible max 5 NTU; suspended particulates shield microbial pathogens from disinfection.",
            "BIS IS 10500:2012 Table 1 Serial No. (v): Acceptable Limit is 1 NTU; Permissible Limit in the absence of alternate source is 5 NTU. Test method: IS 3025 (Part 10). Elevated turbidity during monsoon runoff or filtration breakthrough shields bacteria and protozoa from free residual chlorine. Mandatory confirmatory membrane filtration for Total Coliform and E. coli (IS 15185) whenever turbidity breaches 5 NTU.",
            {
                "parameters": ["TURBIDITY"],
                "patternTypes": ["MICROBIAL_RUNOFF", "MULTI_PARAMETER_ANOMALY"],
                "clause": "BIS IS 10500:2012 Table 1 (v)",
                "labTests": ["BIS_COLIFORM_E_COLI", "BIS_FREE_RESIDUAL_CHLORINE"],
            },
        )
    )
    nodes.append(
        _make_node(
            "BIS_T1_TDS",
            ["BIS_IS_10500_2012", "Table_1_Organoleptic_Physical", "Clause_4_3_TDS"],
            "Clause 4.3 — Total Dissolved Solids (500 mg/L Acceptable / 2000 mg/L Permissible)",
            "BIS_T1",
            StairDocType.REGULATORY_STANDARD,
            "TDS acceptable limit 500 mg/L, permissible max 2000 mg/L; sudden spikes with conductivity indicate industrial effluent or saline intrusion.",
            "BIS IS 10500:2012 Table 1 Serial No. (vi): Acceptable Limit for Total Dissolved Solids is 500 mg/L; Permissible Limit is 2000 mg/L. Test method: IS 3025 (Part 16). Rapid TDS and specific conductivity surges (>1000 uS/cm acceptable, >2500 uS/cm critical) paired with pH shifts indicate industrial effluent slugs or agricultural leachate. Trigger COD, heavy-metals, and conductivity confirmatory assays.",
            {
                "parameters": ["TDS", "CONDUCTIVITY"],
                "patternTypes": ["INDUSTRIAL_CHEMICAL_DISCHARGE", "MULTI_PARAMETER_ANOMALY"],
                "clause": "BIS IS 10500:2012 Table 1 (vi)",
                "labTests": ["BIS_HEAVY_METALS", "BIS_CHEMICAL_OXYGEN_DEMAND"],
            },
        )
    )

    # Table 2: General Chemical & Disinfection Parameters
    nodes.append(
        _make_node(
            "BIS_T2",
            ["BIS_IS_10500_2012", "Table_2_General_Chemical"],
            "Table 2 — General Parameters & Disinfection Residual",
            "BIS_IS_10500",
            StairDocType.REGULATORY_STANDARD,
            "Free residual chlorine minimum floor (0.2 mg/L), dissolved oxygen ecological/organic indicators, and toxic substance screening.",
            "Table 2 covers chemical parameters concerning substances undesirable in excessive amounts, including Free Residual Chlorine (0.2 mg/L minimum at consumer end; 1.0 mg/L max) and oxygen-demanding organic loading indicators.",
            {"parameters": ["RESIDUAL_CHLORINE", "DISSOLVED_OXYGEN"]},
        )
    )
    nodes.append(
        _make_node(
            "BIS_T2_CHLORINE",
            ["BIS_IS_10500_2012", "Table_2_General_Chemical", "Clause_4_4_Free_Residual_Chlorine"],
            "Clause 4.4 — Free Residual Chlorine (0.2 mg/L Min / 1.0 mg/L Max)",
            "BIS_T2",
            StairDocType.REGULATORY_STANDARD,
            "Minimum 0.2 mg/L free residual chlorine required to maintain distribution barrier; drops below 0.2 mg/L require immediate disinfection verification.",
            "BIS IS 10500:2012 Table 2 Serial No. (xii): Free Residual Chlorine acceptable limit is 0.2 mg/L minimum (applicable only when water is chlorinated) and 1.0 mg/L maximum when protection against viral contamination is required. Test method: IS 3025 (Part 26). A drop below 0.2 mg/L indicates chlorinator failure, depleted reagent, or sudden microbial/organic chlorine demand in distribution mains. Operators must verify chlorinator feed pumps per SOP without ad-hoc unapproved chemical dosing and collect DPD + E. coli confirmatory samples.",
            {
                "parameters": ["RESIDUAL_CHLORINE"],
                "patternTypes": ["DISINFECTION_LOSS", "MICROBIAL_RUNOFF"],
                "clause": "BIS IS 10500:2012 Table 2 (xii)",
                "labTests": ["BIS_FREE_RESIDUAL_CHLORINE", "BIS_COLIFORM_E_COLI"],
            },
        )
    )
    nodes.append(
        _make_node(
            "BIS_T2_DO",
            ["BIS_IS_10500_2012", "Table_2_General_Chemical", "Clause_4_5_Dissolved_Oxygen_Organic"],
            "Clause 4.5 — Dissolved Oxygen & Organic Pollution Indicators (CPCB/BIS Raw Source)",
            "BIS_T2",
            StairDocType.REGULATORY_STANDARD,
            "Dissolved oxygen below 5.0 mg/L (acceptable) or 4.0 mg/L (critical) signals sewage ingress, algal decay, or high BOD organic load.",
            "Under CPCB Class A/C drinking-water source criteria aligned with BIS IS 10500 raw-water intake monitoring, Dissolved Oxygen should remain >= 5.0 mg/L (acceptable) and never drop below 4.0 mg/L (critical hypoxia). Rapid DO depletion accompanied by elevated water temperature or turbidity signals untreated sewage ingress, anaerobic decay, or high-BOD agricultural runoff. Trigger BOD, COD, and Free Ammonia confirmatory testing and increase pre-aeration.",
            {
                "parameters": ["DISSOLVED_OXYGEN", "TEMPERATURE"],
                "patternTypes": ["ORGANIC_OXYGEN_DEPLETION", "MICROBIAL_RUNOFF"],
                "clause": "BIS IS 10500 / CPCB Class A Source Criteria",
                "labTests": ["BIS_BOD_COD_AMMONIA"],
            },
        )
    )

    # Table 6: Bacteriological Quality & Priority Sites
    nodes.append(
        _make_node(
            "BIS_T6_MICROBIAL",
            ["BIS_IS_10500_2012", "Table_6_Bacteriological", "Clause_4_6_Coliform_Resampling"],
            "Table 6 — Bacteriological Quality (E. coli / Thermotolerant Coliforms Zero Tolerance)",
            "BIS_IS_10500",
            StairDocType.REGULATORY_STANDARD,
            "Zero E. coli or thermotolerant coliforms per 100 mL; mandatory immediate resampling and boil-water advisory at schools and anganwadis.",
            "BIS IS 10500:2012 Table 6: E. coli or thermotolerant coliform bacteria shall not be detectable in any 100 mL sample. Immediate investigative action must be taken if E. coli or total coliforms are detected: (1) Immediate repeat sampling from the same point and upstream/downstream nodes, (2) Sanitary survey of intake and distribution joints, (3) Priority-site boil-water or alternate-supply advisory for schools, anganwadis, and primary health centres pending lab clearance.",
            {
                "parameters": ["TURBIDITY", "RESIDUAL_CHLORINE"],
                "patternTypes": ["MICROBIAL_RUNOFF", "DISINFECTION_LOSS"],
                "clause": "BIS IS 10500:2012 Table 6",
                "labTests": ["BIS_COLIFORM_E_COLI"],
            },
        )
    )

    # =========================================================================
    # 2. CPHEEO Manual on Water Supply and Treatment — Operational SOPs
    # =========================================================================
    nodes.append(
        _make_node(
            "CPHEEO_MANUAL",
            ["CPHEEO_Water_Treatment_Manual"],
            "CPHEEO Manual on Water Supply and Treatment — Plant Operational SOPs",
            None,
            StairDocType.SOP_MANUAL,
            "Standard Operating Procedures for Indian water treatment plants: coagulation-flocculation, rapid sand filtration, disinfection barrier checks, and emergency containment.",
            "Central Public Health and Environmental Engineering Organisation (CPHEEO) operational manual governing intake screening, jar-test coagulation control, rapid sand filter backwash, chlorination contact time, and emergency source isolation.",
            {"parameters": ["TURBIDITY", "PH", "RESIDUAL_CHLORINE", "DISSOLVED_OXYGEN", "TDS"]},
        )
    )
    nodes.append(
        _make_node(
            "CPHEEO_CH7_FILTRATION",
            ["CPHEEO_Water_Treatment_Manual", "Chapter_7_Clarification_Filtration", "Section_7_4_Turbidity_Runoff_SOP"],
            "Section 7.4 — Monsoon Runoff & Rapid Sand Filter Breakthrough SOP",
            "CPHEEO_MANUAL",
            StairDocType.SOP_MANUAL,
            "SOP for high-turbidity surface runoff and filter breakthrough: jar-test verification, backwash inspection, and intake screen clearing.",
            "CPHEEO Manual Chapter 7.4 SOP: When raw-water turbidity surges during storm/monsoon runoff or filtered effluent exceeds 1 NTU, operators must: (1) Perform standard laboratory jar test per plant SOP to validate floc formation rather than guessing chemical doses, (2) Inspect rapid sand filter head-loss and initiate scheduled backwash if breakthrough is occurring, (3) Inspect upstream river intake screens for silt plumes and debris, and (4) Verify post-filtration disinfection contact time.",
            {
                "parameters": ["TURBIDITY", "RESIDUAL_CHLORINE"],
                "patternTypes": ["MICROBIAL_RUNOFF"],
                "clause": "CPHEEO Manual Ch. 7.4",
            },
        )
    )
    nodes.append(
        _make_node(
            "CPHEEO_CH8_DISINFECTION",
            ["CPHEEO_Water_Treatment_Manual", "Chapter_8_Disinfection", "Section_8_2_Chlorine_Barrier_SOP"],
            "Section 8.2 — Disinfection Loss & Distribution Intrusion SOP",
            "CPHEEO_MANUAL",
            StairDocType.SOP_MANUAL,
            "SOP for residual chlorine drops (<0.2 mg/L): inspect chlorinator feed system, check pipeline pressure for back-siphonage, and flush dead ends.",
            "CPHEEO Manual Chapter 8.2 SOP: Upon detecting free residual chlorine below 0.2 mg/L at plant outlet or distribution monitoring points: (1) Inspect chlorinator feed pump, injector vacuum, and reagent tank level per OEM/plant SOP, (2) Check distribution pressure logs for negative-pressure transients or main breaks indicating back-siphonage intrusion, (3) Flush affected distribution dead-ends and verify residual recovery via DPD testing before clearing alert.",
            {
                "parameters": ["RESIDUAL_CHLORINE", "TURBIDITY"],
                "patternTypes": ["DISINFECTION_LOSS"],
                "clause": "CPHEEO Manual Ch. 8.2",
            },
        )
    )
    nodes.append(
        _make_node(
            "CPHEEO_CH11_SPILL",
            ["CPHEEO_Water_Treatment_Manual", "Chapter_11_Emergency_Response", "Section_11_3_Chemical_Spill_Isolation"],
            "Section 11.3 — Industrial Effluent Slug & Chemical Spill Containment SOP",
            "CPHEEO_MANUAL",
            StairDocType.SOP_MANUAL,
            "Emergency SOP for acute pH/TDS/conductivity spikes: isolate raw-water intake, switch to clear-water storage, and coordinate upstream catchment inspection.",
            "CPHEEO Manual Chapter 11.3 Emergency SOP: When concurrent pH excursion (<6.5 or >8.5) and TDS/conductivity surge indicate an industrial effluent slug or chemical spill: (1) Immediately isolate the affected raw-water intake valve and divert supply to covered backup clear-water storage, (2) Notify District Water & Sanitation Mission (DWSM) and State Pollution Control Board for upstream catchment tracing, (3) Collect chain-of-custody grab samples for heavy metals (Pb, As, Cr, Cd) and COD before resuming intake.",
            {
                "parameters": ["PH", "TDS", "CONDUCTIVITY"],
                "patternTypes": ["INDUSTRIAL_CHEMICAL_DISCHARGE", "ACIDIFICATION_SHIFT", "ALKALINE_SPIKE"],
                "clause": "CPHEEO Manual Ch. 11.3",
            },
        )
    )
    nodes.append(
        _make_node(
            "CPHEEO_CH6_AERATION",
            ["CPHEEO_Water_Treatment_Manual", "Chapter_6_PreTreatment", "Section_6_2_Aeration_Organic_Load"],
            "Section 6.2 — Pre-Aeration & Organic Oxygen Depletion SOP",
            "CPHEEO_MANUAL",
            StairDocType.SOP_MANUAL,
            "SOP for dissolved oxygen depletion and sewage/organic ingress: activate cascade pre-aeration, inspect upstream drains, and run BOD/ammonia assays.",
            "CPHEEO Manual Chapter 6.2 SOP: When dissolved oxygen falls below 5.0 mg/L at river or reservoir intakes: (1) Engage cascade/diffused pre-aeration units to strip volatile organics and restore oxygen saturation, (2) Inspect upstream storm and municipal drains for untreated sewage overflow, (3) Monitor rapid sand filter head-loss for algal/organic blinding and dispatch BOD/COD/Free Ammonia confirmatory lab samples.",
            {
                "parameters": ["DISSOLVED_OXYGEN", "TEMPERATURE"],
                "patternTypes": ["ORGANIC_OXYGEN_DEPLETION"],
                "clause": "CPHEEO Manual Ch. 6.2",
            },
        )
    )

    # =========================================================================
    # 3. WHO Guidelines for Drinking-Water Quality (4th Ed.) — Water Safety Plans
    # =========================================================================
    nodes.append(
        _make_node(
            "WHO_GDWQ",
            ["WHO_GDWQ_4th_Ed"],
            "WHO Guidelines for Drinking-Water Quality (4th Ed.) — Water Safety Plans",
            None,
            StairDocType.REGULATORY_STANDARD,
            "WHO risk-based Water Safety Plan (WSP) framework for catchment-to-consumer surveillance, multi-barrier protection, and public health advisories.",
            "World Health Organization Guidelines for Drinking-Water Quality emphasize preventive Water Safety Plans, early-warning operational monitoring before statutory limits fail, and transparent public health communication for vulnerable populations.",
            {"parameters": ["PH", "TURBIDITY", "RESIDUAL_CHLORINE", "DISSOLVED_OXYGEN", "TDS"]},
        )
    )
    nodes.append(
        _make_node(
            "WHO_WSP_PRIORITY",
            ["WHO_GDWQ_4th_Ed", "Chapter_4_Water_Safety_Plans", "Section_4_4_Incident_Public_Advisory"],
            "Section 4.4 — Incident Response & Vulnerable-Site Precaution Protocol",
            "WHO_GDWQ",
            StairDocType.REGULATORY_STANDARD,
            "WHO incident escalation protocol for multi-station catchment events and vulnerable populations (schools, hospitals, childcare centres).",
            "WHO GDWQ Chapter 4.4: When multi-station upstream-to-downstream correlation indicates a shared catchment contamination plume or critical limit breach, utilities must issue clear, localized precautionary advisories (boil-water or alternate safe supply) prioritized for schools, anganwadis, and hospitals, maintaining explicit distinction between early AI-predicted advisories and laboratory-confirmed contamination.",
            {
                "parameters": ["TURBIDITY", "PH", "RESIDUAL_CHLORINE"],
                "patternTypes": ["MULTI_PARAMETER_ANOMALY", "MICROBIAL_RUNOFF", "INDUSTRIAL_CHEMICAL_DISCHARGE"],
                "clause": "WHO GDWQ 4th Ed. Ch. 4.4",
            },
        )
    )

    return _link_children(nodes)


def _classify_snapshot_breach(readings: dict[str, float]) -> tuple[bool, list[str], str]:
    """Check if a public snapshot breaches BIS IS 10500 limits and classify dominant pattern."""
    breached: list[str] = []
    if "PH" in readings and (readings["PH"] < 6.5 or readings["PH"] > 8.5):
        breached.append("PH")
    if "TURBIDITY" in readings and readings["TURBIDITY"] > 5.0:
        breached.append("TURBIDITY")
    if "TDS" in readings and readings["TDS"] > 500.0:
        breached.append("TDS")
    if "RESIDUAL_CHLORINE" in readings and (
        readings["RESIDUAL_CHLORINE"] < 0.2 or readings["RESIDUAL_CHLORINE"] > 1.0
    ):
        breached.append("RESIDUAL_CHLORINE")
    if "DISSOLVED_OXYGEN" in readings and readings["DISSOLVED_OXYGEN"] < 5.0:
        breached.append("DISSOLVED_OXYGEN")
    if "CONDUCTIVITY" in readings and readings["CONDUCTIVITY"] > 1000.0:
        breached.append("CONDUCTIVITY")

    if not breached:
        return False, [], "NONE"
    bset = set(breached)
    if "TURBIDITY" in bset and ("RESIDUAL_CHLORINE" in bset or "DISSOLVED_OXYGEN" in bset):
        pattern = "MICROBIAL_RUNOFF"
    elif "PH" in bset and ("TDS" in bset or "CONDUCTIVITY" in bset):
        pattern = "INDUSTRIAL_CHEMICAL_DISCHARGE"
    elif "PH" in bset:
        pattern = "ACIDIFICATION_SHIFT" if readings["PH"] < 6.5 else "ALKALINE_SPIKE"
    elif "TURBIDITY" in bset:
        pattern = "MICROBIAL_RUNOFF"
    elif "DISSOLVED_OXYGEN" in bset:
        pattern = "ORGANIC_OXYGEN_DEPLETION"
    elif "RESIDUAL_CHLORINE" in bset:
        pattern = "DISINFECTION_LOSS"
    elif len(bset) >= 2:
        pattern = "MULTI_PARAMETER_ANOMALY"
    else:
        pattern = "INDUSTRIAL_CHEMICAL_DISCHARGE"
    return True, breached, pattern


def build_historical_episode_tree(
    usgs_data: dict[str, Any] | None,
    potability_data: dict[str, Any] | None,
    cpcb_data: dict[str, Any] | None = None,
) -> tuple[list[StairNode], dict[str, Any]]:
    """Transform public CPCB India, USGS, and Water Potability datasets into STAIR hierarchical trees."""
    nodes: list[StairNode] = []
    summary: dict[str, Any] = {
        "cpcbStations": 0,
        "cpcbRecords": 0,
        "cpcbEpisodeNodes": 0,
        "usgsStations": 0,
        "usgsSnapshots": 0,
        "usgsEpisodeNodes": 0,
        "potabilitySamples": 0,
        "potabilityClusterNodes": 0,
    }

    # -------------------------------------------------------------------------
    # A0. Indian CPCB River Water Quality Historical Archive
    #     Tree: HISTORICAL_CPCB_INDIA_ARCHIVE > State > Station > Year_Episode
    # -------------------------------------------------------------------------
    if cpcb_data and cpcb_data.get("stations"):
        root_id = "HIST_CPCB_INDIA"
        nodes.append(
            _make_node(
                root_id,
                ["HISTORICAL_CPCB_INDIA_ARCHIVE"],
                "Indian CPCB Historical River Water Quality Archive",
                None,
                StairDocType.HISTORICAL_EPISODE,
                f"Official Indian CPCB multi-year river water quality records across {len(cpcb_data['stations'])} stations ({cpcb_data.get('recordCount', 0):,} lab-verified observations).",
                "Historical surface water monitoring records from India's Central Pollution Control Board (CPCB) covering pH, dissolved oxygen, conductivity, temperature, BOD, and fecal/total coliform across Indian states.",
                {"source": cpcb_data.get("source", "CPCB India")},
            )
        )

        states_created: set[str] = set()
        for station in cpcb_data["stations"]:
            snaps = station.get("snapshots", [])
            if not snaps:
                continue
            summary["cpcbStations"] += 1
            summary["cpcbRecords"] += len(snaps)

            state_name = station.get("district", "India") or "India"
            state_slug = state_name.upper().replace(" ", "_").replace(",", "")
            state_id = f"HIST_CPCB_STATE_{state_slug}"
            if state_id not in states_created:
                states_created.add(state_id)
                nodes.append(
                    _make_node(
                        state_id,
                        ["HISTORICAL_CPCB_INDIA_ARCHIVE", state_slug],
                        f"{state_name} — CPCB Historical River Stations",
                        root_id,
                        StairDocType.HISTORICAL_EPISODE,
                        f"CPCB historical river water-quality monitoring stations across {state_name}.",
                        f"Multi-year CPCB river quality observations in {state_name}.",
                        {"district": state_name},
                    )
                )

            st_code = station["station_code"]
            st_id = f"HIST_CPCB_ST_{st_code}"
            breach_years = sum(
                1 for s in snaps if s.get("labGroundTruth", {}).get("contaminated")
            )
            st_breach_rate = round(breach_years / len(snaps), 3)
            nodes.append(
                _make_node(
                    st_id,
                    ["HISTORICAL_CPCB_INDIA_ARCHIVE", state_slug, st_code],
                    f"{st_code} — {station['name']} ({state_name})",
                    state_id,
                    StairDocType.HISTORICAL_EPISODE,
                    f"{station['name']} ({st_code}): {len(snaps)} yearly observations, {breach_years} lab-confirmed contaminated ({st_breach_rate:.0%}).",
                    f"CPCB monitoring station {st_code} at {station['name']}, {state_name}. Historical contamination rate: {st_breach_rate:.1%} across {len(snaps)} monitoring cycles.",
                    {
                        "stationCode": st_code,
                        "district": state_name,
                        "breachRate": st_breach_rate,
                        "sampleCount": len(snaps),
                    },
                )
            )

            for snap in snaps:
                year = snap.get("year", 2014)
                r = snap.get("readings", {})
                lab_gt = snap.get("labGroundTruth", {})
                is_b, b_params, pat = _classify_snapshot_breach(r)
                lab_contaminated = bool(lab_gt.get("contaminated", is_b))
                if lab_contaminated and pat == "NONE":
                    if (lab_gt.get("fecalColiformMpn") or 0) > 50 or (lab_gt.get("totalColiformMpn") or 0) > 500:
                        pat = "MICROBIAL_RUNOFF"
                    elif (lab_gt.get("bodMgL") or 0) > 3.0:
                        pat = "ORGANIC_OXYGEN_DEPLETION"
                    else:
                        pat = "MULTI_PARAMETER_ANOMALY"

                stat_parts = [f"{k}={v}" for k, v in sorted(r.items())]
                lab_parts = []
                if lab_gt.get("bodMgL") is not None:
                    lab_parts.append(f"BOD={lab_gt['bodMgL']} mg/L")
                if lab_gt.get("fecalColiformMpn") is not None:
                    lab_parts.append(f"FecalColiform={lab_gt['fecalColiformMpn']} MPN/100mL")
                if lab_gt.get("totalColiformMpn") is not None:
                    lab_parts.append(f"TotalColiform={lab_gt['totalColiformMpn']} MPN/100mL")

                status_tag = "LAB_CONFIRMED_CONTAMINATED" if lab_contaminated else "NOMINAL_SAFE"
                ep_id = f"{st_id}_{year}"
                nodes.append(
                    _make_node(
                        ep_id,
                        ["HISTORICAL_CPCB_INDIA_ARCHIVE", state_slug, st_code, f"YEAR_{year}_{pat}"],
                        f"{st_code} ({year}) — {pat} [{status_tag}]",
                        st_id,
                        StairDocType.HISTORICAL_EPISODE,
                        f"{st_code} ({station['name']}, {state_name}) in {year}: {status_tag}, pattern={pat}. "
                        + ", ".join(stat_parts)
                        + (f"; Lab: {', '.join(lab_parts)}" if lab_parts else ""),
                        f"CPCB India historical record at {station['name']} ({st_code}, {state_name}) for year {year}. "
                        f"Lab status: {status_tag}. Dominant pattern: {pat}. "
                        f"Physicochemical readings: {', '.join(stat_parts)}. "
                        f"Lab assays: {', '.join(lab_parts) or 'N/A'}.",
                        {
                            "stationCode": st_code,
                            "district": state_name,
                            "date": str(year),
                            "parameters": sorted(r.keys()),
                            "breachedParameters": sorted(b_params),
                            "patternTypes": [pat],
                            "groundTruthBreach": lab_contaminated,
                            "breachRate": 1.0 if lab_contaminated else 0.0,
                            "sampleCount": 1,
                        },
                    )
                )
                summary["cpcbEpisodeNodes"] += 1

    # -------------------------------------------------------------------------
    # A. USGS Continuous Multi-Parameter Historical Archive
    #    Tree: HISTORICAL_USGS_ARCHIVE > Basin > Station > Season > Episode
    # -------------------------------------------------------------------------
    if usgs_data and usgs_data.get("stations"):
        root_id = "HIST_USGS"
        nodes.append(
            _make_node(
                root_id,
                ["HISTORICAL_USGS_ARCHIVE"],
                "USGS NWIS Public Historical Water-Quality Telemetry Archive",
                None,
                StairDocType.HISTORICAL_EPISODE,
                f"Real multi-parameter river telemetry across {len(usgs_data['stations'])} USGS monitoring stations ({usgs_data.get('totalSnapshots', 0)} hourly snapshots).",
                "Historical multi-parameter river water quality episodes aggregated from USGS National Water Information System continuous probes (pH, turbidity, dissolved oxygen, conductivity, temperature, derived TDS).",
                {"source": usgs_data.get("source", "USGS NWIS")},
            )
        )

        basins_created: set[str] = set()
        for station in usgs_data["stations"]:
            summary["usgsStations"] += 1
            snaps = station.get("snapshots", [])
            summary["usgsSnapshots"] += len(snaps)
            if not snaps:
                continue

            basin_name = station.get("district", "Unknown_Basin")
            basin_slug = basin_name.replace(" ", "_")
            basin_id = f"HIST_USGS_BASIN_{basin_slug}"
            if basin_id not in basins_created:
                basins_created.add(basin_id)
                nodes.append(
                    _make_node(
                        basin_id,
                        ["HISTORICAL_USGS_ARCHIVE", basin_slug],
                        f"{basin_name} — Historical Water Quality Episodes",
                        root_id,
                        StairDocType.HISTORICAL_EPISODE,
                        f"Regional river water-quality episodes recorded across {basin_name}.",
                        f"Historical hydrological and water-quality episodes observed in {basin_name} monitoring stations.",
                        {"district": basin_name},
                    )
                )

            st_code = station["station_code"]
            st_id = f"HIST_USGS_ST_{st_code}"
            nodes.append(
                _make_node(
                    st_id,
                    ["HISTORICAL_USGS_ARCHIVE", basin_slug, st_code],
                    f"{st_code} ({station['name']})",
                    basin_id,
                    StairDocType.HISTORICAL_EPISODE,
                    f"Historical episodes for {station['name']} ({len(snaps)} hourly multi-parameter snapshots).",
                    f"Continuous water quality archive for {station['name']} ({st_code}) in {basin_name}.",
                    {"stationCode": st_code, "district": basin_name, "sourceType": station.get("source_type", "RIVER")},
                )
            )

            # Group chronologically into 24-hour episode windows to create rich, dense STAIR leaf nodes
            windows: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
            for snap in snaps:
                dt = datetime.fromisoformat(snap["timestamp"])
                season = classify_season_bucket(dt).value
                day_key = dt.strftime("%Y-%m-%d")
                windows[(season, day_key)].append(snap)

            seasons_created: set[str] = set()
            for (season, day_key), day_snaps in sorted(windows.items()):
                season_id = f"{st_id}_{season}"
                if season_id not in seasons_created:
                    seasons_created.add(season_id)
                    nodes.append(
                        _make_node(
                            season_id,
                            ["HISTORICAL_USGS_ARCHIVE", basin_slug, st_code, season],
                            f"{st_code} — {season} Season Archive",
                            st_id,
                            StairDocType.HISTORICAL_EPISODE,
                            f"{season} water quality baseline and anomaly episodes at {st_code}.",
                            f"Seasonal water quality episodes recorded during {season} at {station['name']}.",
                            {"stationCode": st_code, "season": season},
                        )
                    )

                # Compute parameter stats & breach rate for this daily episode window
                param_vals: dict[str, list[float]] = defaultdict(list)
                breach_hours = 0
                pattern_counts: dict[str, int] = defaultdict(int)
                breached_params_set: set[str] = set()
                for s in day_snaps:
                    r = s["readings"]
                    for k, v in r.items():
                        param_vals[k].append(v)
                    is_b, b_params, pat = _classify_snapshot_breach(r)
                    if is_b:
                        breach_hours += 1
                        breached_params_set.update(b_params)
                        pattern_counts[pat] += 1

                breach_rate = round(breach_hours / len(day_snaps), 3)
                dominant_pattern = (
                    max(pattern_counts.items(), key=lambda kv: kv[1])[0]
                    if pattern_counts
                    else "NONE"
                )
                stat_parts = [
                    f"{p}: min={min(vs):.2f}, mean={sum(vs)/len(vs):.2f}, max={max(vs):.2f}"
                    for p, vs in sorted(param_vals.items())
                ]
                ep_slug = f"EP_{day_key}_{dominant_pattern}"
                ep_id = f"{season_id}_{day_key}"
                status_word = "BREACH_CONFIRMED" if breach_rate > 0 else "NOMINAL_BASELINE"
                summary_txt = (
                    f"{st_code} on {day_key} ({season}): {status_word}, pattern={dominant_pattern}, "
                    f"breachRate={breach_rate:.0%} ({breach_hours}/{len(day_snaps)}h). "
                    + "; ".join(stat_parts[:4])
                )
                content_txt = (
                    f"Historical USGS episode at {station['name']} ({st_code}, {basin_name}) on {day_key} "
                    f"during {season}. Observed {len(day_snaps)} hourly snapshots with {breach_hours} hour(s) "
                    f"breaching BIS IS 10500 reference thresholds (breach rate {breach_rate:.1%}). "
                    f"Dominant pattern: {dominant_pattern}. Breached parameters: "
                    f"{', '.join(sorted(breached_params_set)) or 'none'}. "
                    f"Parameter summary: {'; '.join(stat_parts)}."
                )
                nodes.append(
                    _make_node(
                        ep_id,
                        ["HISTORICAL_USGS_ARCHIVE", basin_slug, st_code, season, ep_slug],
                        f"{st_code} {day_key} — {dominant_pattern} ({status_word})",
                        season_id,
                        StairDocType.HISTORICAL_EPISODE,
                        summary_txt,
                        content_txt,
                        {
                            "stationCode": st_code,
                            "district": basin_name,
                            "season": season,
                            "date": day_key,
                            "parameters": sorted(param_vals.keys()),
                            "breachedParameters": sorted(breached_params_set),
                            "patternTypes": [dominant_pattern],
                            "groundTruthBreach": breach_rate > 0,
                            "breachRate": breach_rate,
                            "sampleCount": len(day_snaps),
                        },
                    )
                )
                summary["usgsEpisodeNodes"] += 1

    # -------------------------------------------------------------------------
    # B. Public Labeled Water Potability Benchmark Archive
    #    Tree: LAB_POTABILITY_ARCHIVE > Dominant_Pattern > Severity_Band > Cluster
    # -------------------------------------------------------------------------
    if potability_data and potability_data.get("samples"):
        samples = potability_data["samples"]
        summary["potabilitySamples"] = len(samples)
        root_id = "LAB_POTABILITY"
        nodes.append(
            _make_node(
                root_id,
                ["LAB_POTABILITY_ARCHIVE"],
                "Public Labeled Drinking-Water Potability Benchmark Archive",
                None,
                StairDocType.LAB_BENCHMARK,
                f"Historical lab-verified potability archive ({len(samples):,} samples; {potability_data.get('nonPotableCount', 0):,} non-potable).",
                "Aggregated laboratory water-quality archetypes derived from public labeled potability samples measuring pH, turbidity, TDS/solids, chloramines/residual chlorine, and conductivity.",
                {"sampleCount": len(samples)},
            )
        )

        # Bucket samples by (dominant_pattern, ph_band, turbidity_band)
        buckets: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
        for sample in samples:
            r = sample["readings"]
            _, _, pat = _classify_snapshot_breach(r)
            ph = r.get("PH", 7.0)
            turb = r.get("TURBIDITY", 3.0)
            ph_band = "LOW_PH" if ph < 6.5 else ("HIGH_PH" if ph > 8.5 else "NEUTRAL_PH")
            turb_band = "HIGH_TURBIDITY" if turb > 4.5 else "NORMAL_TURBIDITY"
            buckets[(pat, f"{ph_band}_{turb_band}")].append(sample)

        patterns_created: set[str] = set()
        for (pat, band), b_samples in sorted(buckets.items()):
            pat_id = f"LAB_POT_PAT_{pat}"
            if pat_id not in patterns_created:
                patterns_created.add(pat_id)
                nodes.append(
                    _make_node(
                        pat_id,
                        ["LAB_POTABILITY_ARCHIVE", pat],
                        f"Lab Benchmark Pattern — {pat}",
                        root_id,
                        StairDocType.LAB_BENCHMARK,
                        f"Labeled water potability samples exhibiting {pat} physicochemical signatures.",
                        f"Laboratory-verified potability outcomes grouped under {pat} contamination signature.",
                        {"patternTypes": [pat]},
                    )
                )

            non_potable = sum(1 for s in b_samples if not s["potable"])
            non_potable_rate = round(non_potable / len(b_samples), 3)
            p_vals: dict[str, list[float]] = defaultdict(list)
            for s in b_samples:
                for k, v in s["readings"].items():
                    p_vals[k].append(v)
            stat_str = "; ".join(
                f"{p} mean={sum(vs)/len(vs):.2f} (range {min(vs):.2f}-{max(vs):.2f})"
                for p, vs in sorted(p_vals.items())
            )
            cluster_id = f"{pat_id}_{band}"
            nodes.append(
                _make_node(
                    cluster_id,
                    ["LAB_POTABILITY_ARCHIVE", pat, band],
                    f"{pat} / {band} ({len(b_samples)} lab samples, {non_potable_rate:.0%} non-potable)",
                    pat_id,
                    StairDocType.LAB_BENCHMARK,
                    f"Lab archetype {pat} ({band}): {non_potable}/{len(b_samples)} samples ({non_potable_rate:.1%}) confirmed non-potable. {stat_str}",
                    f"Public lab-verified water potability cluster for {pat} with regime {band}. Total samples: {len(b_samples)}, confirmed non-potable: {non_potable} ({non_potable_rate:.1%}), potable: {len(b_samples) - non_potable}. Observed parameter distributions: {stat_str}.",
                    {
                        "parameters": sorted(p_vals.keys()),
                        "patternTypes": [pat],
                        "groundTruthBreach": non_potable_rate >= 0.5,
                        "breachRate": non_potable_rate,
                        "sampleCount": len(b_samples),
                    },
                )
            )
            summary["potabilityClusterNodes"] += 1

    return _link_children(nodes), summary


def load_public_datasets(
    data_dir: Path | None = None,
) -> tuple[dict[str, Any] | None, dict[str, Any] | None, dict[str, Any] | None]:
    """Load downloaded public JSON datasets if present (USGS, Potability, CPCB India)."""
    base = data_dir or PUBLIC_DATA_DIR
    usgs_path = base / "usgs_water_quality.json"
    pot_path = base / "water_potability.json"
    cpcb_path = base / "cpcb_india_water_quality.json"
    usgs = json.loads(usgs_path.read_text(encoding="utf-8")) if usgs_path.is_file() else None
    pot = json.loads(pot_path.read_text(encoding="utf-8")) if pot_path.is_file() else None
    cpcb = json.loads(cpcb_path.read_text(encoding="utf-8")) if cpcb_path.is_file() else None
    return usgs, pot, cpcb


def build_full_stair_corpus(
    data_dir: Path | None = None,
) -> tuple[list[StairNode], dict[str, Any]]:
    """Build the complete STAIR hierarchical tree (Standards + SOPs + Public Historical Data)."""
    reg_nodes = build_regulatory_and_sop_tree()
    usgs, pot, cpcb = load_public_datasets(data_dir)
    hist_nodes, pub_summary = build_historical_episode_tree(usgs, pot, cpcb)
    return reg_nodes + hist_nodes, pub_summary
