import { and, desc, eq } from "drizzle-orm";
import { getDb, publicDownloadRecords } from "@/db";
import {
  DownloadArtifactStatus,
  PublicDatasetType,
  PublicExportFormat,
  WaterParameter,
} from "@/lib/enums";
import type { IPublicDownloadRepository } from "./cache";
import type { PublicDownloadRecord } from "./types";

function mapDownloadRow(
  row: typeof publicDownloadRecords.$inferSelect,
): PublicDownloadRecord {
  return {
    id: row.id,
    queryFingerprint: row.queryFingerprint,
    datasetType: row.datasetType as PublicDatasetType,
    format: row.format as PublicExportFormat,
    stationId: row.stationId,
    stationCode: row.stationCode,
    fromTimestamp: row.fromTimestamp,
    toTimestamp: row.toTimestamp,
    parameterCodes: (row.parameterCodes as WaterParameter[] | null) ?? null,
    recordCount: row.recordCount,
    fileName: row.fileName,
    contentPayload: row.contentPayload,
    provenanceSummary: row.provenanceSummary,
    status: row.status as DownloadArtifactStatus,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
  };
}

export class DrizzlePublicDownloadRepository
  implements IPublicDownloadRepository
{
  async saveDownloadRecord(
    record: PublicDownloadRecord,
  ): Promise<PublicDownloadRecord> {
    const db = getDb();
    const [saved] = await db
      .insert(publicDownloadRecords)
      .values({
        id: record.id,
        queryFingerprint: record.queryFingerprint,
        datasetType: record.datasetType,
        format: record.format,
        stationId: record.stationId,
        stationCode: record.stationCode,
        fromTimestamp: record.fromTimestamp,
        toTimestamp: record.toTimestamp,
        parameterCodes: record.parameterCodes,
        recordCount: record.recordCount,
        fileName: record.fileName,
        contentPayload: record.contentPayload,
        provenanceSummary: record.provenanceSummary,
        status: record.status,
        createdAt: record.createdAt,
        expiresAt: record.expiresAt,
      })
      .onConflictDoUpdate({
        target: publicDownloadRecords.id,
        set: {
          status: record.status,
          expiresAt: record.expiresAt,
        },
      })
      .returning();

    return mapDownloadRow(saved);
  }

  async findById(downloadId: string): Promise<PublicDownloadRecord | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(publicDownloadRecords)
      .where(eq(publicDownloadRecords.id, downloadId))
      .limit(1);
    return row ? mapDownloadRow(row) : null;
  }

  async findActiveByFingerprint(
    queryFingerprint: string,
    now: Date = new Date(),
  ): Promise<PublicDownloadRecord | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(publicDownloadRecords)
      .where(
        and(
          eq(publicDownloadRecords.queryFingerprint, queryFingerprint),
          eq(publicDownloadRecords.status, DownloadArtifactStatus.READY),
        ),
      )
      .orderBy(desc(publicDownloadRecords.createdAt))
      .limit(1);

    if (!row) return null;
    if (now.getTime() >= row.expiresAt.getTime()) {
      await this.markExpired(row.id);
      return null;
    }
    return mapDownloadRow(row);
  }

  async markExpired(downloadId: string): Promise<PublicDownloadRecord | null> {
    const db = getDb();
    const [updated] = await db
      .update(publicDownloadRecords)
      .set({ status: DownloadArtifactStatus.EXPIRED })
      .where(eq(publicDownloadRecords.id, downloadId))
      .returning();
    return updated ? mapDownloadRow(updated) : null;
  }
}
