import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, isDatabaseConfigured, monitoringStations } from "@/db";
import {
  DeliveryChannel,
  PrioritySiteType,
  UserRole,
  WaterParameter,
  WaterSourceType,
} from "@/lib/enums";
import {
  assignRole,
  authenticateUser,
  bootstrapSeedUser,
  resetIdentityStore,
} from "@/modules/identity-access";
import {
  configureStationRouting,
  resetNotificationStore,
  resetSandboxDeliveries,
} from "@/modules/notification-escalation";
import {
  ingestTelemetry,
  listStations,
  registerStation,
  resetStationTelemetryStore,
  type ParameterLimitInput,
} from "@/modules/station-telemetry";

export const DEMO_PASSWORD = "aquasense123";

export const DEMO_ACCOUNTS = {
  admin: {
    fullName: "Dr. Ananya Rao",
    email: "admin@aquasense.in",
    phoneNumber: "+91-98450-10001",
    role: UserRole.SYSTEM_ADMIN,
  },
  manager: {
    fullName: "Rajesh Deshmukh",
    email: "manager@aquasense.in",
    phoneNumber: "+91-98450-10002",
    role: UserRole.WATER_MANAGER,
  },
  lab: {
    fullName: "Priya Nair",
    email: "lab@aquasense.in",
    phoneNumber: "+91-98450-10003",
    role: UserRole.LAB_TECHNICIAN,
  },
  operator: {
    fullName: "Vikram Patil",
    email: "operator@aquasense.in",
    phoneNumber: "+91-98450-10004",
    role: UserRole.PLANT_OPERATOR,
  },
} as const;

/**
 * Canonical BIS IS 10500:2012 drinking-water reference limits + physical probe bounds.
 */
export const BIS_IS_10500_PARAMETER_LIMITS: ParameterLimitInput[] = [
  {
    parameterCode: WaterParameter.PH,
    unit: "pH",
    bisAcceptableMin: 6.5,
    bisAcceptableMax: 8.5,
    bisPermissibleMax: 8.5,
    physicalMin: 0.0,
    physicalMax: 14.0,
    flatlineWindowCount: 4,
  },
  {
    parameterCode: WaterParameter.TURBIDITY,
    unit: "NTU",
    bisAcceptableMin: 0.0,
    bisAcceptableMax: 1.0,
    bisPermissibleMax: 5.0,
    physicalMin: 0.0,
    physicalMax: 1000.0,
    flatlineWindowCount: 4,
  },
  {
    parameterCode: WaterParameter.DISSOLVED_OXYGEN,
    unit: "mg/L",
    bisAcceptableMin: 5.0,
    bisAcceptableMax: 12.0,
    bisPermissibleMax: 14.0,
    physicalMin: 0.0,
    physicalMax: 20.0,
    flatlineWindowCount: 4,
  },
  {
    parameterCode: WaterParameter.TEMPERATURE,
    unit: "°C",
    bisAcceptableMin: 10.0,
    bisAcceptableMax: 30.0,
    bisPermissibleMax: 35.0,
    physicalMin: -5.0,
    physicalMax: 60.0,
    flatlineWindowCount: 4,
  },
  {
    parameterCode: WaterParameter.TDS,
    unit: "mg/L",
    bisAcceptableMin: 0.0,
    bisAcceptableMax: 500.0,
    bisPermissibleMax: 2000.0,
    physicalMin: 0.0,
    physicalMax: 10000.0,
    flatlineWindowCount: 4,
  },
  {
    parameterCode: WaterParameter.RESIDUAL_CHLORINE,
    unit: "mg/L",
    bisAcceptableMin: 0.2,
    bisAcceptableMax: 1.0,
    bisPermissibleMax: 1.0,
    physicalMin: 0.0,
    physicalMax: 10.0,
    flatlineWindowCount: 4,
  },
];

interface SeedStationSpec {
  stationCode: string;
  name: string;
  district: string;
  blockOrUlb: string;
  villageOrWard: string;
  latitude: number;
  longitude: number;
  sourceType: WaterSourceType;
  isPrioritySite: boolean;
  prioritySiteType: PrioritySiteType;
  baseline: {
    ph: number;
    turbidity: number;
    do: number;
    temp: number;
    tds: number;
    chlorine: number;
  };
}

const DEMO_STATION_SPECS: SeedStationSpec[] = [
  {
    stationCode: "WQMS-KA-BLR-001",
    name: "Government Primary School Overhead Tank, Yelahanka",
    district: "Bengaluru Urban",
    blockOrUlb: "Yelahanka Zone",
    villageOrWard: "Ward 4 - Yelahanka Satellite Town",
    latitude: 13.1007,
    longitude: 77.5963,
    sourceType: WaterSourceType.OVERHEAD_TANK,
    isPrioritySite: true,
    prioritySiteType: PrioritySiteType.SCHOOL,
    baseline: {
      ph: 7.2,
      turbidity: 0.65,
      do: 7.1,
      temp: 24.5,
      tds: 310,
      chlorine: 0.45,
    },
  },
  {
    stationCode: "WQMS-KA-BLR-002",
    name: "Anganwadi Kendra #14 Borewell Supply, Whitefield",
    district: "Bengaluru Urban",
    blockOrUlb: "Mahadevapura Zone",
    villageOrWard: "Ward 84 - Hagadur",
    latitude: 12.9698,
    longitude: 77.7499,
    sourceType: WaterSourceType.BOREWELL,
    isPrioritySite: true,
    prioritySiteType: PrioritySiteType.ANGANWADI,
    baseline: {
      ph: 7.4,
      turbidity: 0.8,
      do: 6.4,
      temp: 25.0,
      tds: 420,
      chlorine: 0.35,
    },
  },
  {
    stationCode: "WQMS-MH-PUN-003",
    name: "Parvati Water Treatment Plant Clear Water Outlet",
    district: "Pune",
    blockOrUlb: "Pune Municipal Corporation",
    villageOrWard: "Parvati Darshan",
    latitude: 18.4966,
    longitude: 73.8475,
    sourceType: WaterSourceType.WTP_OUTLET,
    isPrioritySite: false,
    prioritySiteType: PrioritySiteType.NONE,
    baseline: {
      ph: 7.3,
      turbidity: 0.45,
      do: 7.6,
      temp: 23.8,
      tds: 240,
      chlorine: 0.55,
    },
  },
  {
    stationCode: "WQMS-UP-VAR-004",
    name: "Dashashwamedh Ganga River Intake Station",
    district: "Varanasi",
    blockOrUlb: "Varanasi Nagar Nigam",
    villageOrWard: "Dashashwamedh Ghat",
    latitude: 25.3069,
    longitude: 83.0104,
    sourceType: WaterSourceType.RIVER,
    isPrioritySite: false,
    prioritySiteType: PrioritySiteType.NONE,
    baseline: {
      ph: 7.6,
      turbidity: 2.1,
      do: 6.8,
      temp: 26.2,
      tds: 365,
      chlorine: 0.25,
    },
  },
  {
    stationCode: "WQMS-TN-CHE-005",
    name: "Chembarambakkam Reservoir Supply Conduit",
    district: "Kanchipuram",
    blockOrUlb: "Kundrathur Block",
    villageOrWard: "Chembarambakkam",
    latitude: 13.0114,
    longitude: 80.0598,
    sourceType: WaterSourceType.LAKE_RESERVOIR,
    isPrioritySite: false,
    prioritySiteType: PrioritySiteType.NONE,
    baseline: {
      ph: 7.5,
      turbidity: 0.9,
      do: 7.0,
      temp: 27.4,
      tds: 390,
      chlorine: 0.4,
    },
  },
  {
    stationCode: "WQMS-RJ-JAI-006",
    name: "Sanganer Community Hospital Borewell Station",
    district: "Jaipur",
    blockOrUlb: "Jaipur Greater Municipal Corp",
    villageOrWard: "Sanganer Sector 7",
    latitude: 26.8242,
    longitude: 75.7926,
    sourceType: WaterSourceType.BOREWELL,
    isPrioritySite: true,
    prioritySiteType: PrioritySiteType.HOSPITAL,
    baseline: {
      ph: 7.7,
      turbidity: 0.75,
      do: 6.2,
      temp: 26.8,
      tds: 460,
      chlorine: 0.32,
    },
  },
];

export interface SeededStationInfo {
  stationId: string;
  stationCode: string;
  name: string;
  deviceKey: string;
  isPrioritySite: boolean;
  prioritySiteType: PrioritySiteType;
}

export interface SeedSummary {
  users: {
    adminId: string;
    managerId: string;
    labId: string;
    operatorId: string;
  };
  stations: SeededStationInfo[];
  seededAt: Date;
}

declare global {
  // eslint-disable-next-line no-var
  var __aquasenseSeedPromise: Promise<SeedSummary> | undefined;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

async function runSeed(): Promise<SeedSummary> {
  const now = new Date();

  // 1. Seed 4 demo accounts
  const admin = await bootstrapSeedUser({
    ...DEMO_ACCOUNTS.admin,
    password: DEMO_PASSWORD,
  });
  const manager = await bootstrapSeedUser({
    ...DEMO_ACCOUNTS.manager,
    password: DEMO_PASSWORD,
  });
  const lab = await bootstrapSeedUser({
    ...DEMO_ACCOUNTS.lab,
    password: DEMO_PASSWORD,
  });
  const operator = await bootstrapSeedUser({
    ...DEMO_ACCOUNTS.operator,
    password: DEMO_PASSWORD,
  });

  // Obtain an admin session for registering stations & routing rules
  const adminSession = await authenticateUser({
    email: DEMO_ACCOUNTS.admin.email,
    password: DEMO_PASSWORD,
  });

  // 2. Seed 6 Indian WQMS stations with BIS IS 10500 limits (idempotent across DB cold starts)
  const existingStations = await listStations({});
  const existingByCode = new Map(
    existingStations.map((s) => [s.stationCode.toUpperCase(), s]),
  );
  const seededStations: SeededStationInfo[] = [];

  for (let sIdx = 0; sIdx < DEMO_STATION_SPECS.length; sIdx += 1) {
    const spec = DEMO_STATION_SPECS[sIdx];
    const demoDeviceKey = `aq_dev_demo_${spec.stationCode.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
    const existing = existingByCode.get(spec.stationCode.toUpperCase());

    if (existing) {
      seededStations.push({
        stationId: existing.stationId,
        stationCode: existing.stationCode,
        name: existing.name,
        deviceKey: demoDeviceKey,
        isPrioritySite: existing.isPrioritySite,
        prioritySiteType: existing.prioritySiteType,
      });
      continue;
    }

    const reg = await registerStation({
      actorSessionToken: adminSession.sessionToken,
      stationCode: spec.stationCode,
      name: spec.name,
      district: spec.district,
      blockOrUlb: spec.blockOrUlb,
      villageOrWard: spec.villageOrWard,
      latitude: spec.latitude,
      longitude: spec.longitude,
      sourceType: spec.sourceType,
      isPrioritySite: spec.isPrioritySite,
      prioritySiteType: spec.prioritySiteType,
      expectedReportingIntervalMinutes: 15,
      parameterLimits: BIS_IS_10500_PARAMETER_LIMITS,
    });

    let activeDeviceKey = reg.initialDeviceKey;
    if (isDatabaseConfigured()) {
      // Align demo station device key hash so demo triggers work across serverless cold starts
      const demoHash = crypto
        .createHash("sha256")
        .update(demoDeviceKey)
        .digest("hex");
      await getDb()
        .update(monitoringStations)
        .set({ deviceKeyHash: demoHash })
        .where(eq(monitoringStations.id, reg.station.stationId));
      activeDeviceKey = demoDeviceKey;
    }

    seededStations.push({
      stationId: reg.station.stationId,
      stationCode: reg.station.stationCode,
      name: reg.station.name,
      deviceKey: activeDeviceKey,
      isPrioritySite: reg.station.isPrioritySite,
      prioritySiteType: reg.station.prioritySiteType,
    });

    // 3. Configure per-station routing rules
    await configureStationRouting({
      actorSessionToken: adminSession.sessionToken,
      stationId: reg.station.stationId,
      operatorContactUserIds: [operator.userId],
      escalationContactUserIds: [manager.userId],
      hardwareAdminUserIds: [admin.userId],
      enabledChannels: [
        DeliveryChannel.IN_APP,
        DeliveryChannel.EMAIL,
        DeliveryChannel.SMS,
      ],
    });

    // 4. Seed 24 hours of realistic validated hourly telemetry readings
    // End 5 minutes prior to `now` so newly ingested live telemetry is strictly newer
    const seedEndMs = now.getTime() - 5 * 60 * 1000;
    for (let hourOffset = 23; hourOffset >= 0; hourOffset -= 1) {
      const recordedAt = new Date(seedEndMs - hourOffset * 60 * 60 * 1000);
      const phase = ((24 - hourOffset + sIdx * 2) / 24) * Math.PI * 2;
      const diurnal = Math.sin(phase);
      const micro = Math.cos(phase * 2.5);

      await ingestTelemetry({
        stationCode: reg.station.stationCode,
        deviceKey: activeDeviceKey,
        packetId: `seed-${reg.station.stationCode}-h${24 - hourOffset}`,
        recordedAt,
        readings: [
          {
            parameterCode: WaterParameter.PH,
            value: round2(spec.baseline.ph + diurnal * 0.14 + micro * 0.03),
            unit: "pH",
          },
          {
            parameterCode: WaterParameter.TURBIDITY,
            value: round2(
              Math.max(0.1, spec.baseline.turbidity + diurnal * 0.12 + micro * 0.04),
            ),
            unit: "NTU",
          },
          {
            parameterCode: WaterParameter.DISSOLVED_OXYGEN,
            value: round2(spec.baseline.do - diurnal * 0.25 + micro * 0.08),
            unit: "mg/L",
          },
          {
            parameterCode: WaterParameter.TEMPERATURE,
            value: round2(spec.baseline.temp + diurnal * 1.4 + micro * 0.2),
            unit: "°C",
          },
          {
            parameterCode: WaterParameter.TDS,
            value: round2(spec.baseline.tds + diurnal * 12 + micro * 4),
            unit: "mg/L",
          },
          {
            parameterCode: WaterParameter.RESIDUAL_CHLORINE,
            value: round2(
              Math.max(0.15, spec.baseline.chlorine - diurnal * 0.05 + micro * 0.02),
            ),
            unit: "mg/L",
          },
        ],
      });
    }
  }

  // Assign all 6 demo stations to the demo Plant Operator
  await assignRole({
    actorSessionToken: adminSession.sessionToken,
    targetUserId: operator.userId,
    newRole: UserRole.PLANT_OPERATOR,
    assignedStationIds: seededStations.map((s) => s.stationId),
  });

  return {
    users: {
      adminId: admin.userId,
      managerId: manager.userId,
      labId: lab.userId,
      operatorId: operator.userId,
    },
    stations: seededStations,
    seededAt: now,
  };
}

/**
 * Idempotently seeds demo accounts, 6 Indian WQMS stations (including School
 * and Anganwadi priority sites), BIS IS 10500 limits, alert routing rules,
 * and 24 hours of validated telemetry readings.
 */
export function ensureSeeded(): Promise<SeedSummary> {
  if (!globalThis.__aquasenseSeedPromise) {
    globalThis.__aquasenseSeedPromise = runSeed().catch((err) => {
      globalThis.__aquasenseSeedPromise = undefined;
      throw err;
    });
  }
  return globalThis.__aquasenseSeedPromise;
}

/**
 * Resets all Epic 1 in-memory stores and clears the seed memoization.
 * Intended for test isolation.
 */
export function resetAllEpic1Stores(): void {
  globalThis.__aquasenseSeedPromise = undefined;
  resetIdentityStore();
  resetNotificationStore();
  resetSandboxDeliveries();
  resetStationTelemetryStore();
}
