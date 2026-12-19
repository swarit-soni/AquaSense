import { DownloadArtifactStatus, type PublicLanguageCode } from "@/lib/enums";
import type {
  CachedStationSnapshot,
  PublicDownloadRecord,
  PublicStationOverview,
} from "./types";

export const DEFAULT_CACHE_TTL_MS = 60_000; // 60 seconds
export const DEFAULT_STALE_FALLBACK_WINDOW_MS = 15 * 60_000; // 15 minutes
export const DEFAULT_DOWNLOAD_TTL_MS = 30 * 60_000; // 30 minutes

export interface PublicPortalStoreState {
  /** Keyed by composite `${stationId}::${summaryLanguage}` */
  stationSnapshots: Map<string, CachedStationSnapshot>;
  /** Keyed by downloadId */
  downloadsById: Map<string, PublicDownloadRecord>;
  /** Keyed by queryFingerprint -> downloadId */
  downloadIdByFingerprint: Map<string, string>;
}

const globalForPublicPortal = globalThis as typeof globalThis & {
  __aquasensePublicPortalStore?: PublicPortalStoreState;
};

export function createEmptyPublicPortalStore(): PublicPortalStoreState {
  return {
    stationSnapshots: new Map(),
    downloadsById: new Map(),
    downloadIdByFingerprint: new Map(),
  };
}

export function getGlobalPublicPortalStore(): PublicPortalStoreState {
  if (!globalForPublicPortal.__aquasensePublicPortalStore) {
    globalForPublicPortal.__aquasensePublicPortalStore =
      createEmptyPublicPortalStore();
  }
  return globalForPublicPortal.__aquasensePublicPortalStore;
}

export function resetPublicPortalStore(): void {
  const store = getGlobalPublicPortalStore();
  store.stationSnapshots.clear();
  store.downloadsById.clear();
  store.downloadIdByFingerprint.clear();
}

export function makeSnapshotCacheKey(
  stationId: string,
  summaryLanguage: PublicLanguageCode,
): string {
  return `${stationId}::${summaryLanguage}`;
}

export interface IPublicReadCacheRepository {
  getSnapshot(
    stationId: string,
    summaryLanguage: PublicLanguageCode,
    now?: Date,
  ): CachedStationSnapshot | null;
  getStaleSnapshot(
    stationId: string,
    summaryLanguage: PublicLanguageCode,
    now?: Date,
    staleWindowMs?: number,
  ): CachedStationSnapshot | null;
  putSnapshot(
    stationId: string,
    summaryLanguage: PublicLanguageCode,
    overviewPayload: PublicStationOverview,
    now?: Date,
    ttlMs?: number,
  ): CachedStationSnapshot;
  invalidateStationSnapshots(stationId: string): void;
}

/**
 * Filing clerk for short-lived `CachedStationSnapshot` records keyed by
 * composite `(stationId, summaryLanguage)`.
 */
export class PublicReadCacheRepository implements IPublicReadCacheRepository {
  private readonly store: PublicPortalStoreState;
  private readonly defaultTtlMs: number;
  private readonly defaultStaleWindowMs: number;

  constructor(
    store: PublicPortalStoreState = getGlobalPublicPortalStore(),
    options: {
      defaultTtlMs?: number;
      defaultStaleWindowMs?: number;
    } = {},
  ) {
    this.store = store;
    this.defaultTtlMs = options.defaultTtlMs ?? DEFAULT_CACHE_TTL_MS;
    this.defaultStaleWindowMs =
      options.defaultStaleWindowMs ?? DEFAULT_STALE_FALLBACK_WINDOW_MS;
  }

  /**
   * Returns a fresh `CachedStationSnapshot` if `now < expiresAt`, else `null`.
   */
  getSnapshot(
    stationId: string,
    summaryLanguage: PublicLanguageCode,
    now: Date = new Date(),
  ): CachedStationSnapshot | null {
    const key = makeSnapshotCacheKey(stationId, summaryLanguage);
    const snapshot = this.store.stationSnapshots.get(key);
    if (!snapshot) {
      return null;
    }
    if (now.getTime() < snapshot.expiresAt.getTime()) {
      return snapshot;
    }
    return null;
  }

  /**
   * Returns a snapshot (fresh or expired) as long as it is within the
   * stale-fallback window past `expiresAt`.
   */
  getStaleSnapshot(
    stationId: string,
    summaryLanguage: PublicLanguageCode,
    now: Date = new Date(),
    staleWindowMs: number = this.defaultStaleWindowMs,
  ): CachedStationSnapshot | null {
    const key = makeSnapshotCacheKey(stationId, summaryLanguage);
    const snapshot = this.store.stationSnapshots.get(key);
    if (!snapshot) {
      return null;
    }
    const staleDeadline = snapshot.expiresAt.getTime() + staleWindowMs;
    if (now.getTime() <= staleDeadline) {
      return snapshot;
    }
    return null;
  }

  putSnapshot(
    stationId: string,
    summaryLanguage: PublicLanguageCode,
    overviewPayload: PublicStationOverview,
    now: Date = new Date(),
    ttlMs: number = this.defaultTtlMs,
  ): CachedStationSnapshot {
    const key = makeSnapshotCacheKey(stationId, summaryLanguage);
    const snapshot: CachedStationSnapshot = {
      stationId,
      summaryLanguage,
      overviewPayload,
      cachedAt: new Date(now.getTime()),
      expiresAt: new Date(now.getTime() + ttlMs),
    };
    this.store.stationSnapshots.set(key, snapshot);
    return snapshot;
  }

  invalidateStationSnapshots(stationId: string): void {
    const prefix = `${stationId}::`;
    for (const key of this.store.stationSnapshots.keys()) {
      if (key.startsWith(prefix)) {
        this.store.stationSnapshots.delete(key);
      }
    }
  }
}

export interface IPublicDownloadRepository {
  saveDownloadRecord(
    record: PublicDownloadRecord,
  ): Promise<PublicDownloadRecord> | PublicDownloadRecord;
  findById(
    downloadId: string,
  ): Promise<PublicDownloadRecord | null> | PublicDownloadRecord | null;
  findActiveByFingerprint(
    queryFingerprint: string,
    now?: Date,
  ): Promise<PublicDownloadRecord | null> | PublicDownloadRecord | null;
  markExpired(
    downloadId: string,
  ): Promise<PublicDownloadRecord | null> | PublicDownloadRecord | null;
}

/**
 * Filing clerk for `PublicDownloadRecord` open-data artifacts with
 * deterministic `queryFingerprint` deduplication.
 */
export class PublicDownloadRepository implements IPublicDownloadRepository {
  private readonly store: PublicPortalStoreState;

  constructor(store: PublicPortalStoreState = getGlobalPublicPortalStore()) {
    this.store = store;
  }

  saveDownloadRecord(record: PublicDownloadRecord): PublicDownloadRecord {
    this.store.downloadsById.set(record.id, record);
    if (record.status === DownloadArtifactStatus.READY) {
      this.store.downloadIdByFingerprint.set(record.queryFingerprint, record.id);
    }
    return record;
  }

  findById(downloadId: string): PublicDownloadRecord | null {
    return this.store.downloadsById.get(downloadId) ?? null;
  }

  findActiveByFingerprint(
    queryFingerprint: string,
    now: Date = new Date(),
  ): PublicDownloadRecord | null {
    const existingId = this.store.downloadIdByFingerprint.get(queryFingerprint);
    if (!existingId) {
      return null;
    }
    const record = this.store.downloadsById.get(existingId);
    if (!record) {
      this.store.downloadIdByFingerprint.delete(queryFingerprint);
      return null;
    }
    if (
      record.status !== DownloadArtifactStatus.READY ||
      now.getTime() >= record.expiresAt.getTime()
    ) {
      this.markExpired(record.id);
      return null;
    }
    return record;
  }

  markExpired(downloadId: string): PublicDownloadRecord | null {
    const record = this.store.downloadsById.get(downloadId);
    if (!record) {
      return null;
    }
    const updated: PublicDownloadRecord = {
      ...record,
      status: DownloadArtifactStatus.EXPIRED,
    };
    this.store.downloadsById.set(downloadId, updated);
    if (
      this.store.downloadIdByFingerprint.get(record.queryFingerprint) ===
      downloadId
    ) {
      this.store.downloadIdByFingerprint.delete(record.queryFingerprint);
    }
    return updated;
  }
}
