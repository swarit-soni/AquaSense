/**
 * Server-side Supabase Auth JWT verification and Storage helpers.
 *
 * Uses Supabase's `/auth/v1/user` endpoint for cryptographic JWT & session
 * verification (supports both legacy HS256 and asymmetric JWT signing keys
 * without relying on unverified `user_metadata` claims).
 */

const SUPABASE_TIMEOUT_MS = 4_000;

export interface VerifiedSupabaseAuthUser {
  id: string;
  email: string;
  expiresAt: Date;
}

export function getSupabaseUrl(): string | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  return url ? url.replace(/\/+$/, "") : null;
}

export function getSupabasePublicKey(): string | null {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    null
  );
}

export function getSupabaseServiceRoleKey(): string | null {
  return process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null;
}

export function isSupabaseAuthConfigured(): boolean {
  return Boolean(getSupabaseUrl() && (getSupabasePublicKey() || getSupabaseServiceRoleKey()));
}

export function isSupabaseStorageConfigured(): boolean {
  return Boolean(getSupabaseUrl() && getSupabaseServiceRoleKey());
}

/**
 * Quick structural check for a 3-segment JWT before making a network call.
 */
export function looksLikeJwt(token: string): boolean {
  const parts = token.split(".");
  return (
    parts.length === 3 &&
    parts[0].length > 0 &&
    parts[1].length > 0 &&
    parts[2].length > 0
  );
}

function extractJwtExpiry(token: string, fallbackMs = 3_600_000): Date {
  try {
    const payloadB64 = token.split(".")[1];
    const normalized = payloadB64.replace(/-/g, "+").replace(/_/g, "/");
    const json = Buffer.from(normalized, "base64").toString("utf8");
    const parsed = JSON.parse(json) as { exp?: unknown };
    if (typeof parsed.exp === "number" && Number.isFinite(parsed.exp)) {
      return new Date(parsed.exp * 1000);
    }
  } catch {
    // Fall through to default expiry
  }
  return new Date(Date.now() + fallbackMs);
}

/**
 * Verifies a Supabase Auth access token (JWT) against Supabase Auth `/auth/v1/user`.
 * Returns null if Supabase Auth is not configured, token is invalid/expired, or verification fails.
 */
export async function verifySupabaseAccessToken(
  accessToken: string,
): Promise<VerifiedSupabaseAuthUser | null> {
  const supabaseUrl = getSupabaseUrl();
  const apiKey = getSupabasePublicKey() ?? getSupabaseServiceRoleKey();
  if (!supabaseUrl || !apiKey || !looksLikeJwt(accessToken)) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SUPABASE_TIMEOUT_MS);

  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        apikey: apiKey,
        Accept: "application/json",
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      return null;
    }

    const data = (await res.json()) as {
      id?: unknown;
      email?: unknown;
    };

    if (typeof data.id !== "string" || typeof data.email !== "string") {
      return null;
    }

    return {
      id: data.id,
      email: data.email.trim().toLowerCase(),
      expiresAt: extractJwtExpiry(accessToken),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Uploads an export artifact (CSV/PDF/JSON) to the private `aquasense-exports`
 * Supabase Storage bucket when `SUPABASE_SERVICE_ROLE_KEY` is configured.
 * Returns the storage path on success or null if Storage is not configured or upload fails.
 */
export async function uploadExportArtifactToSupabaseStorage(params: {
  objectPath: string;
  content: string | Uint8Array;
  contentType: string;
  bucket?: string;
}): Promise<string | null> {
  const supabaseUrl = getSupabaseUrl();
  const serviceKey = getSupabaseServiceRoleKey();
  if (!supabaseUrl || !serviceKey) {
    return null;
  }

  const bucket = params.bucket ?? "aquasense-exports";
  const encodedPath = params.objectPath
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SUPABASE_TIMEOUT_MS);

  try {
    const body =
      typeof params.content === "string"
        ? params.content
        : Buffer.from(params.content);

    const res = await fetch(
      `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
          "Content-Type": params.contentType,
          "x-upsert": "true",
        },
        body,
        signal: controller.signal,
      },
    );

    if (!res.ok) {
      return null;
    }

    return `supabase://${bucket}/${params.objectPath}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
