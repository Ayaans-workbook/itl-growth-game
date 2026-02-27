/**
 * lib/crypto.ts
 * AES-256-GCM encryption for local data exports
 * Uses Web Crypto API — runs entirely in the browser, no server needed.
 */

const SALT = "THE_GAME_SOVEREIGN_v1_SALT";
const ITERATIONS = 310000; // NIST recommended 2023

export class LocalCrypto {
  /**
   * Derive a CryptoKey from a user passphrase using PBKDF2
   */
  private static async deriveKey(passphrase: string, saltString: string = SALT): Promise<CryptoKey> {
    const enc = new TextEncoder();
    const keyMaterial = await window.crypto.subtle.importKey(
      "raw",
      enc.encode(passphrase),
      { name: "PBKDF2" },
      false,
      ["deriveKey"]
    );
    return window.crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: enc.encode(saltString),
        iterations: ITERATIONS,
        hash: "SHA-256",
      },
      keyMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  /**
   * Encrypt arbitrary data with AES-256-GCM
   * Returns base64-encoded string: [12-byte IV][ciphertext]
   */
  static async encrypt(data: unknown, passphrase: string): Promise<string> {
    const key = await this.deriveKey(passphrase);
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const enc = new TextEncoder();
    const encrypted = await window.crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      enc.encode(JSON.stringify(data))
    );
    // Prepend IV to ciphertext
    const combined = new Uint8Array(iv.length + encrypted.byteLength);
    combined.set(iv);
    combined.set(new Uint8Array(encrypted), iv.length);
    // Base64 encode
    return btoa(String.fromCharCode(...combined));
  }

  /**
   * Decrypt AES-256-GCM encrypted data
   */
  static async decrypt<T = unknown>(b64: string, passphrase: string): Promise<T> {
    const key = await this.deriveKey(passphrase);
    const combined = new Uint8Array(
      atob(b64).split("").map(c => c.charCodeAt(0))
    );
    const iv = combined.slice(0, 12);
    const ciphertext = combined.slice(12);
    const dec = new TextDecoder();
    const decrypted = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      ciphertext
    );
    return JSON.parse(dec.decode(decrypted)) as T;
  }

  /**
   * Generate a secure random passphrase for auto-encryption
   */
  static generatePassphrase(length = 32): string {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%^&*";
    const arr = window.crypto.getRandomValues(new Uint8Array(length));
    return Array.from(arr).map(b => chars[b % chars.length]).join("");
  }

  /**
   * Hash a passphrase for local passcode verification (SHA-256)
   */
  static async hashPasscode(passcode: string): Promise<string> {
    const enc = new TextEncoder();
    const hash = await window.crypto.subtle.digest("SHA-256", enc.encode(passcode + SALT));
    return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, "0")).join("");
  }

  /**
   * Verify a passcode against a stored hash
   */
  static async verifyPasscode(passcode: string, hash: string): Promise<boolean> {
    const computed = await this.hashPasscode(passcode);
    return computed === hash;
  }
}

// ─── EXPORT HELPERS ───────────────────────────────────────────────────────────

export interface ExportPayload {
  encrypted: boolean;
  version: string;
  exportedAt: string;
  checksum?: string;
  data: unknown;
}

export async function createExport(data: unknown, passphrase?: string): Promise<ExportPayload> {
  if (passphrase) {
    const encrypted = await LocalCrypto.encrypt(data, passphrase);
    return {
      encrypted: true,
      version: "1.0.0",
      exportedAt: new Date().toISOString(),
      data: encrypted,
    };
  }
  return {
    encrypted: false,
    version: "1.0.0",
    exportedAt: new Date().toISOString(),
    data,
  };
}

export async function decodeExport<T>(payload: ExportPayload, passphrase?: string): Promise<T> {
  if (payload.encrypted) {
    if (!passphrase) throw new Error("Passphrase required for encrypted export");
    return LocalCrypto.decrypt<T>(payload.data as string, passphrase);
  }
  return payload.data as T;
}

export function downloadFile(content: string, filename: string, type = "application/json") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
