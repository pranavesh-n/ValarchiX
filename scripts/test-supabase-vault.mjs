import { createClient } from "@supabase/supabase-js";
import { webcrypto } from "node:crypto";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY");
}

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function testEncryptionAndSupabase() {
  console.log("Testing WebCrypto AES-GCM and Supabase Sync...");
  const userId = "demo_user_valarchix_2026";
  const enc = new TextEncoder();
  const salt = new Uint8Array(enc.encode("ValarchiX_Salt_India_Finance"));
  
  const keyMaterial = await webcrypto.subtle.importKey(
    "raw",
    enc.encode(userId + "_VALARCHIX_VAULT_KEY_2026"),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );

  const key = await webcrypto.subtle.deriveKey(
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

  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const payloadJson = JSON.stringify({ test: "ValarchiX Supabase Vault Live", timestamp: new Date().toISOString() });
  const encoded = enc.encode(payloadJson);
  
  const encrypted = await webcrypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoded
  );

  const combined = new Uint8Array(iv.length + encrypted.byteLength);
  combined.set(iv);
  combined.set(new Uint8Array(encrypted), iv.length);
  const base64Payload = Buffer.from(combined).toString("base64");

  console.log("Encrypted payload generated successfully. Length:", base64Payload.length);

  // Upsert to Supabase
  const { data, error } = await supabase
    .from("digital_twins")
    .upsert({
      user_id: userId,
      encrypted_payload: base64Payload,
      updated_at: new Date().toISOString(),
    })
    .select();

  console.log("Supabase DB upsert result:", { data, error });

  // Read back and decrypt
  const { data: fetched, error: fetchErr } = await supabase
    .from("digital_twins")
    .select("encrypted_payload")
    .eq("user_id", userId)
    .single();

  const fetchedBytes = Buffer.from(fetched.encrypted_payload, "base64");
  const fetchedIv = fetchedBytes.subarray(0, 12);
  const fetchedCipher = fetchedBytes.subarray(12);

  const decrypted = await webcrypto.subtle.decrypt(
    { name: "AES-GCM", iv: fetchedIv },
    key,
    fetchedCipher
  );

  const decryptedText = new TextDecoder().decode(decrypted);
  console.log("Decrypted payload from Supabase:", decryptedText);
}

testEncryptionAndSupabase();
