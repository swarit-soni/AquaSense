# Component Diagram — AquaSense

**Requirements Reference:** [PRD.md](PRD.md)  
**High-Level Design Reference:** [HLD.md](HLD.md)  
**Architecture Diagram Reference:** [ARCHITECTURE_DIAGRAM.md](ARCHITECTURE_DIAGRAM.md)  
**Static Image:** [component-diagram.png](component-diagram.png)

---

## Backend Component Diagram

This diagram zooms into the **Backend Server** tier from [ARCHITECTURE_DIAGRAM.md](ARCHITECTURE_DIAGRAM.md), opening it up to show the eight responsibility-based components from [HLD.md](HLD.md) and how they depend on each other through named interfaces.

In the Mermaid view below, dashed arrows follow the valid UML dependency convention (**Requirer `-.->` Provider**): read every arrow as *"the source component uses the interface that the target component provides."* The static image [component-diagram.png](component-diagram.png) shows the same structure using standard UML **provided (lollipop)** and **required (socket)** interface notation.

```mermaid
%%{init: {'flowchart': {'wrappingWidth': 320, 'nodeSpacing': 40, 'rankSpacing': 65}}}%%
flowchart TB
    subgraph Backend["Component Diagram, AquaSense — Backend Server"]
        direction TB

        subgraph Row1["Core Data, Routing & Access"]
            direction LR
            STR["«component»<br/><b>Station & Telemetry Registry</b><br/><i>Registers WQMS stations, validates sensor readings, and isolates hardware faults.</i>"]
            NES["«component»<br/><b>Notification & Escalation Service</b><br/><i>Stores station routing rules and delivers alerts, escalations, and maintenance notices.</i>"]
            IAC["«component»<br/><b>Identity & Access Control</b><br/><i>Authenticates internal users and enforces role-based access permissions.</i>"]
        end

        subgraph Row2["Risk Analysis, Incident Lifecycle & Verification"]
            direction LR
            CRI["«component»<br/><b>Contamination Risk Intelligence</b><br/><i>Analyzes validated readings against baselines to forecast risk and suggest actions.</i>"]
            IAM["«component»<br/><b>Incident & Alert Management</b><br/><i>Tracks contamination warnings through acknowledgement, escalation, and closure.</i>"]
            LV["«component»<br/><b>Lab Verification</b><br/><i>Manages the prioritized testing queue and records formal BIS IS 10500 lab outcomes.</i>"]
        end

        subgraph Row3["Oversight & Public Transparency"]
            direction LR
            PWSP["«component»<br/><b>Public Water Safety Portal</b><br/><i>Serves login-free station search, validated readings, status, and public downloads.</i>"]
            AR["«component»<br/><b>Analytics & Reporting</b><br/><i>Aggregates regional risk overviews, historical trends, and regulatory exports.</i>"]
        end

        %% Hardware fault delivery & auth
        STR -.->|"Hardware Notice"| NES
        STR -.->|"Auth & Roles"| IAC
        NES -.->|"Auth & Roles"| IAC

        %% Intelligence & incident dependencies
        CRI -.->|"Validated Telemetry"| STR
        CRI -.->|"Lab Outcomes"| LV
        IAM -.->|"Risk Predictions"| CRI
        IAM -.->|"Station Metadata"| STR
        IAM -.->|"Alert & Escalation"| NES
        IAM -.->|"Confirmatory Testing"| LV
        IAM -.->|"Auth & Roles"| IAC
        LV -.->|"Auth & Roles"| IAC

        %% Consumer portal dependencies
        AR -.->|"Validated Telemetry"| STR
        AR -.->|"Risk Predictions"| CRI
        AR -.->|"Incident Records"| IAM
        AR -.->|"Auth & Roles"| IAC

        %% Public portal (explicitly no Auth & Roles dependency)
        PWSP -.->|"Validated Telemetry"| STR
        PWSP -.->|"Risk Predictions"| CRI
        PWSP -.->|"Public Status"| IAM
    end

    style Backend fill:#fafafa,stroke:#444444,stroke-width:1.5px,stroke-dasharray:6 4,color:#222222
    style Row1 fill:transparent,stroke:transparent
    style Row2 fill:transparent,stroke:transparent
    style Row3 fill:transparent,stroke:transparent

    classDef comp fill:#ffffff,stroke:#2c2c2c,stroke-width:1.5px,color:#1a1a1a
    classDef publicComp fill:#f4fbf7,stroke:#2e7d5b,stroke-width:1.5px,color:#1a1a1a
    class STR,NES,IAC,CRI,IAM,LV,AR comp
    class PWSP publicComp
```

*Figure: AquaSense backend component diagram. Dashed arrows point from the requiring component to the providing component and are labelled with the service interface used. Notice that Public Water Safety Portal has no dependency on Identity & Access Control.*

---

## Component & Interface Catalogue

| Component | Single Responsibility | Provided Interfaces (Lollipops) | Required Interfaces (Sockets) |
| :--- | :--- | :--- | :--- |
| **Station & Telemetry Registry** | Registers WQMS stations, validates incoming sensor readings, and isolates hardware faults. | `Validated Telemetry`, `Station Metadata` | `Hardware Notice` (*Notification & Escalation*), `Auth & Roles` (*Identity & Access*) |
| **Contamination Risk Intelligence** | Analyzes validated readings against seasonal/diurnal baselines via a System-1 fast ML + BIS safety-floor path and System-2 async deep analysis, calibrated by lab outcomes. | `Risk Predictions` | `Validated Telemetry` (*Station & Telemetry*), `Lab Outcomes` (*Lab Verification*) |
| **Incident & Alert Management** | Tracks contamination warnings through operator acknowledgement, action logging, escalation, and closure. | `Incident Records`, `Public Status` | `Risk Predictions` (*Risk Intelligence*), `Station Metadata` (*Station & Telemetry*), `Confirmatory Testing` (*Lab Verification*), `Alert & Escalation` (*Notification & Escalation*), `Auth & Roles` (*Identity & Access*) |
| **Lab Verification** | Manages the prioritized confirmatory testing queue and records formal BIS IS 10500 lab outcomes. | `Confirmatory Testing` | `Auth & Roles` (*Identity & Access*) |
| **Notification & Escalation Service** | Stores station alert routing rules and delivers contamination alerts, escalations, and hardware notices. | `Send Notice` (`Alert & Escalation`, `Hardware Notice`) | `Auth & Roles` (*Identity & Access*) |
| **Identity & Access Control** | Authenticates internal users and enforces role-based access permissions. | `Auth & Roles` | *(None — foundational auth provider)* |
| **Analytics & Reporting** | Aggregates multi-station risk overviews, historical trends, regulatory exports, and grounded LLM narrative briefs/Q&A for water managers. | *(None — leaf consumer)* | `Validated Telemetry` (*Station & Telemetry*), `Risk Predictions` (*Risk Intelligence*), `Incident Records` (*Incident & Alert*), `Auth & Roles` (*Identity & Access*) |
| **Public Water Safety Portal** | Serves login-free station search, validated readings, verification status, and public downloads. | *(None — leaf consumer)* | `Validated Telemetry` (*Station & Telemetry*), `Risk Predictions` (*Risk Intelligence*), `Public Status` (*Incident & Alert*) |

---

## Reading the Shape of Dependencies

- **Core Foundations:** **Station & Telemetry Registry** (trusted sensor data and station profiles) and **Identity & Access Control** (internal user identity and roles) sit at the base of the dependency graph—changes to their provided interfaces have the widest impact.
- **Fault Isolation:** **Station & Telemetry Registry** routes hardware faults directly to **Notification & Escalation Service** (`Hardware Notice`) so invalid or flatlined sensor data never enters **Contamination Risk Intelligence** or **Incident & Alert Management**.
- **Public Trust Boundary:** **Public Water Safety Portal** depends only on `Validated Telemetry`, `Risk Predictions`, and sanitized `Public Status` (*AI-Predicted* vs. *Lab-Confirmed* and resolved advisories). It intentionally has **no dependency** on **Identity & Access Control**, guaranteeing login-free public access while keeping internal logs isolated in **Analytics & Reporting**.
- **End of the Chain:** **Analytics & Reporting** and **Public Water Safety Portal** have no downstream dependents, making their views and export formats safe to evolve without affecting core monitoring or alerting.
