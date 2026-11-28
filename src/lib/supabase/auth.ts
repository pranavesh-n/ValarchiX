import { createClient } from "./client";
import { FinancialDigitalTwin, FinancialDnaSessionRecord } from "../engine/types";

export async function signInWithGoogle(nextPath = "/profile") {
  if (typeof window === "undefined") return;
  const supabase = createClient();
  const origin = window.location.origin || process.env.NEXT_PUBLIC_SITE_URL || "https://valarchix.vercel.app";
  const redirectTo = `${origin}${nextPath}`;

  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo,
        queryParams: {
          prompt: "select_account",
        },
      },
    });

    if (error) {
      console.error("Google Sign-In Error:", error);
    }
  } catch (err) {
    console.error("Unexpected Sign-In Error:", err);
  }
}

export async function signOutUser() {
  // 1. Purge any legacy auth/vault keys from browser storage
  if (typeof window !== "undefined") {
    Object.keys(localStorage).forEach((key) => {
      if (
        key.startsWith("sb-") ||
        key.includes("supabase") ||
        key.includes("VALARCHIX_") ||
        key.startsWith("valarchix_app_") ||
        key === "vaathi-chat-history"
      ) {
        localStorage.removeItem(key);
      }
    });
    localStorage.removeItem("valarchix_active_user_id");
    localStorage.removeItem("valarchix_cached_first_name");
    sessionStorage.clear();
  }

  // 2. Supabase SDK sign out
  cachedVaultKeyMaterial = null;
  const supabase = createClient();
  try {
    await supabase.auth.signOut({ scope: "local" });
    await supabase.auth.signOut();
  } catch (err) {
    console.warn("Sign out error:", err);
  }
}

export async function getCurrentUserSession() {
  const supabase = createClient();
  try {
    // Always verify JWT authenticity with Supabase Auth server first
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return null;
    }
    const { data: { session } } = await supabase.auth.getSession();
    return session ? { ...session, user } : ({ user } as { user: typeof user; access_token?: string });
  } catch (err) {
    console.warn("Supabase session check:", err);
  }
  return null;
}

/**
 * Client-Side Encrypted Digital Twin Vault using WebCrypto (AES-GCM)
 * v2 uses server-derived per-user key material + per-save random 16-byte salt.
 * All data is persisted exclusively in Supabase (zero localStorage persistence).
 */
let cachedVaultKeyMaterial: { userId: string; keyMaterial: string } | null = null;

async function fetchServerVaultKeyMaterial(userId: string, accessToken?: string): Promise<string> {
  if (cachedVaultKeyMaterial && cachedVaultKeyMaterial.userId === userId) {
    return cachedVaultKeyMaterial.keyMaterial;
  }

  const headers: Record<string, string> = {};
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const res = await fetch("/api/vault/key", { headers, cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Vault key request failed (${res.status})`);
  }

  const json = (await res.json()) as { keyMaterial?: string };
  if (!json.keyMaterial) {
    throw new Error("Missing vault key material from server");
  }

  cachedVaultKeyMaterial = { userId, keyMaterial: json.keyMaterial };
  return json.keyMaterial;
}

async function deriveVaultKeyV2(secretMaterial: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    "raw",
    enc.encode(secretMaterial),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );

  return window.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations: 100000,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

// Legacy v1 key derivation kept read-only to migrate existing encrypted vaults
async function getLegacyEncryptionKey(userId: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const salt = new Uint8Array(enc.encode("ValarchiX_Salt_India_Finance"));
  const keyMaterial = await window.crypto.subtle.importKey(
    "raw",
    enc.encode(userId + "_VALARCHIX_VAULT_KEY_2026"),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );

  return window.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: 100000,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function encryptVaultPayload(
  userId: string,
  accessToken: string | undefined,
  value: unknown
): Promise<string> {
  const keyMaterial = await fetchServerVaultKeyMaterial(userId, accessToken);
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveVaultKeyV2(keyMaterial, salt);
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encodedData = new TextEncoder().encode(JSON.stringify(value));

  const encryptedContent = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encodedData
  );

  return JSON.stringify({
    version: 2,
    iv: Array.from(iv),
    salt: Array.from(salt),
    data: Array.from(new Uint8Array(encryptedContent)),
    updatedAt: new Date().toISOString(),
  });
}

async function decryptVaultPayload<T>(
  userId: string,
  accessToken: string | undefined,
  payloadRaw: string
): Promise<{ value: T; isLegacy: boolean } | null> {
  if (!payloadRaw || !payloadRaw.trim()) return null;

  const parsed = JSON.parse(payloadRaw);
  if (parsed && typeof parsed === "object" && Array.isArray(parsed.iv) && Array.isArray(parsed.data)) {
    const iv = new Uint8Array(parsed.iv);
    const data = new Uint8Array(parsed.data);
    let key: CryptoKey;
    let isLegacy = false;

    if (parsed.version === 2 && Array.isArray(parsed.salt)) {
      const keyMaterial = await fetchServerVaultKeyMaterial(userId, accessToken);
      key = await deriveVaultKeyV2(keyMaterial, new Uint8Array(parsed.salt));
    } else {
      key = await getLegacyEncryptionKey(userId);
      isLegacy = true;
    }

    const decrypted = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      data
    );

    const decoded = new TextDecoder().decode(decrypted);
    return { value: JSON.parse(decoded) as T, isLegacy };
  }

  // Legacy unencrypted JSON row fallback
  return { value: parsed as T, isLegacy: true };
}

export async function saveDigitalTwinToVault(twin: FinancialDigitalTwin): Promise<boolean> {
  const session = await getCurrentUserSession();
  if (!session?.user?.id) return false;

  try {
    const encryptedPayload = await encryptVaultPayload(
      session.user.id,
      session.access_token,
      twin
    );

    const supabase = createClient();
    const { error } = await supabase.from("digital_twins").upsert(
      {
        user_id: session.user.id,
        encrypted_payload: encryptedPayload,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );

    if (error) {
      console.warn("Supabase vault upsert error:", error);
      return false;
    }

    return true;
  } catch (err) {
    console.warn("Vault encryption error:", err);
    return false;
  }
}

export async function loadDigitalTwinFromVault(): Promise<FinancialDigitalTwin | null> {
  const session = await getCurrentUserSession();
  if (!session?.user?.id) return null;

  try {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("digital_twins")
      .select("encrypted_payload")
      .eq("user_id", session.user.id)
      .single();

    if (error || !data?.encrypted_payload) {
      return null;
    }

    const result = await decryptVaultPayload<FinancialDigitalTwin>(
      session.user.id,
      session.access_token,
      data.encrypted_payload
    );

    if (!result) return null;

    if (result.isLegacy) {
      void saveDigitalTwinToVault(result.value);
    }

    return result.value;
  } catch (err) {
    console.warn("Vault decryption error:", err);
    return null;
  }
}

/**
 * Save an individual Financial DNA session directly to Supabase and update user twin
 */
export async function saveFinancialDnaSession(
  sessionRecord: FinancialDnaSessionRecord
): Promise<boolean> {
  const session = await getCurrentUserSession();
  if (!session?.user?.id) return false;

  const recordWithUser: FinancialDnaSessionRecord = {
    ...sessionRecord,
    userId: session.user.id,
  };

  // 1. Update master twin record in Supabase
  const currentTwin: FinancialDigitalTwin = (await loadDigitalTwinFromVault()) || {
    updatedAt: new Date().toISOString(),
    income: {
      monthlySalary: sessionRecord.assessmentData?.income?.primaryMonthlyTakeHome || 0,
      secondaryMonthlyIncome: 0,
      expectedAnnualGrowthPct: 10,
      stabilityRating: "high" as const,
    },
    expenses: { essentialMonthly: 0, discretionaryMonthly: 0, recurringAnnual: 0, irregularAnnual: 0 },
    savings: { liquidBankBalance: 0, cashReserves: 0 },
    investments: [],
    debts: [],
    protection: {
      healthInsuranceCover: 0,
      lifeInsuranceCover: 0,
      dependantsCount: 0,
      annualHealthPremium: 0,
      annualLifePremium: 0,
    },
    goals: [],
    dnaHistory: [],
    dnaSessions: [],
    decisions: [],
    universes: [],
  };

  const existingSessions = currentTwin.dnaSessions || [];
  const updatedSessions = [
    recordWithUser,
    ...existingSessions.filter((s) => s.id !== recordWithUser.id),
  ];

  const updatedTwin: FinancialDigitalTwin = {
    ...currentTwin,
    dnaScore: sessionRecord.dnaScore,
    assessmentData: sessionRecord.assessmentData,
    dnaSessions: updatedSessions,
    updatedAt: new Date().toISOString(),
  };

  await saveDigitalTwinToVault(updatedTwin);

  // 2. Save as encrypted row in Supabase digital_twins table
  try {
    const supabase = createClient();
    const rowKey = `${session.user.id}:dna:${sessionRecord.id}`;
    const encryptedPayload = await encryptVaultPayload(
      session.user.id,
      session.access_token,
      recordWithUser
    );
    const { error } = await supabase.from("digital_twins").upsert(
      {
        user_id: rowKey,
        encrypted_payload: encryptedPayload,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );
    if (error) {
      console.warn("Supabase session row upsert error:", error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("Supabase session row save error:", err);
    return false;
  }
}

/**
 * Load all historical Financial DNA sessions for the current authenticated user from Supabase
 */
export async function loadFinancialDnaSessions(): Promise<FinancialDnaSessionRecord[]> {
  const session = await getCurrentUserSession();
  if (!session?.user?.id) return [];

  const sessionsMap = new Map<string, FinancialDnaSessionRecord>();

  // 1. Check master twin in Supabase
  const twin = await loadDigitalTwinFromVault();
  if (twin?.dnaSessions && Array.isArray(twin.dnaSessions)) {
    twin.dnaSessions.forEach((s) => {
      if (s?.id) sessionsMap.set(s.id, s as FinancialDnaSessionRecord);
    });
  }

  // 2. Query individual session rows from Supabase
  try {
    const supabase = createClient();
    const prefix = `${session.user.id}:dna:`;
    const { data, error } = await supabase
      .from("digital_twins")
      .select("encrypted_payload")
      .like("user_id", `${prefix}%`);

    if (!error && data) {
      for (const row of data) {
        if (!row.encrypted_payload) continue;
        try {
          const decrypted = await decryptVaultPayload<FinancialDnaSessionRecord>(
            session.user.id,
            session.access_token,
            row.encrypted_payload
          );
          if (decrypted?.value?.id) {
            sessionsMap.set(decrypted.value.id, decrypted.value);
          }
        } catch {
          // ignore unreadable row
        }
      }
    }
  } catch (err) {
    console.warn("Error querying Supabase session rows:", err);
  }

  const result = Array.from(sessionsMap.values());
  result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return result;
}

/**
 * Load a specific Financial DNA session by ID from Supabase
 */
export async function loadFinancialDnaSessionById(
  sessionId: string
): Promise<FinancialDnaSessionRecord | null> {
  const allSessions = await loadFinancialDnaSessions();
  const found = allSessions.find((s) => s.id === sessionId);
  if (found) return found;

  const session = await getCurrentUserSession();
  if (!session?.user?.id) return null;

  try {
    const supabase = createClient();
    const rowKey = `${session.user.id}:dna:${sessionId}`;
    const { data } = await supabase
      .from("digital_twins")
      .select("encrypted_payload")
      .eq("user_id", rowKey)
      .single();

    if (data?.encrypted_payload) {
      const decrypted = await decryptVaultPayload<FinancialDnaSessionRecord>(
        session.user.id,
        session.access_token,
        data.encrypted_payload
      );
      return decrypted?.value || null;
    }
  } catch (e) {
    console.warn("Error fetching single session row:", e);
  }

  return null;
}

/**
 * Save user goals exclusively to Supabase encrypted vault
 */
export async function saveUserGoals(goals: unknown[]): Promise<boolean> {
  const session = await getCurrentUserSession();
  if (!session?.user?.id) return false;

  try {
    const supabase = createClient();
    const encryptedPayload = await encryptVaultPayload(
      session.user.id,
      session.access_token,
      goals
    );
    const { error } = await supabase.from("digital_twins").upsert(
      {
        user_id: `${session.user.id}:goals`,
        encrypted_payload: encryptedPayload,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );
    if (error) {
      console.warn("Supabase goals upsert error:", error);
      return false;
    }
  } catch (err) {
    console.warn("Goals database save error:", err);
    return false;
  }

  // Also sync to master digital twin if present
  const twin = await loadDigitalTwinFromVault();
  if (twin) {
    const updated: FinancialDigitalTwin = {
      ...twin,
      goals: goals as FinancialDigitalTwin["goals"],
      updatedAt: new Date().toISOString(),
    };
    await saveDigitalTwinToVault(updated);
  }
  return true;
}

/**
 * Load user goals exclusively from Supabase
 */
export async function loadUserGoals(): Promise<FinancialDigitalTwin["goals"]> {
  const session = await getCurrentUserSession();
  if (!session?.user?.id) return [];

  try {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("digital_twins")
      .select("encrypted_payload")
      .eq("user_id", `${session.user.id}:goals`)
      .single();

    if (!error && data?.encrypted_payload) {
      const decrypted = await decryptVaultPayload<FinancialDigitalTwin["goals"]>(
        session.user.id,
        session.access_token,
        data.encrypted_payload
      );
      if (decrypted && Array.isArray(decrypted.value)) {
        if (decrypted.isLegacy) {
          void saveUserGoals(decrypted.value);
        }
        return decrypted.value;
      }
    }
  } catch (err) {
    console.warn("Error loading user goals from database:", err);
  }

  const twin = await loadDigitalTwinFromVault();
  if (twin?.goals && Array.isArray(twin.goals) && twin.goals.length > 0) {
    return twin.goals;
  }

  return [];
}
