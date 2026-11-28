import { createHash } from "node:crypto";

/**
 * SHA-256 af hemmeligheder, der har ligget offentligt (SECURITY-REVIEW.md, maj–nov 2026). De må aldrig bruges igen.
 * Kun hashen står her, aldrig selve værdien.
 */
const LEAKED_SHA256 = new Set([
  "4be7acecac6bf9dc",
].map((h) => h.toLowerCase()));

const BETTER_AUTH_DEFAULT = "better-auth-secret-123456789";

/**
 * BETTER_AUTH_SECRET signerer alle login-cookies i hele Simulant. Afvis at starte, hvis den mangler, er for kort,
 * er Better Auths standardværdi eller er en kendt lækket værdi (fail closed i alle miljøer).
 */
export function requireAuthSecret(value: string | undefined = process.env.BETTER_AUTH_SECRET): string {
  const secret = value?.trim();
  // Under `next build` i de apps, der bruger pakken, er hemmeligheden ofte ikke sat; der behandles ingen forespørgsler.
  if (!secret && process.env.NEXT_PHASE === "phase-production-build") return "build-time-placeholder-not-used-for-requests";
  if (!secret || secret.length < 32 || secret === BETTER_AUTH_DEFAULT) {
    throw new Error("[@simulant/auth] BETTER_AUTH_SECRET mangler eller er for kort (mindst 32 tegn).");
  }
  const hash = createHash("sha256").update(secret).digest("hex");
  if ([...LEAKED_SHA256].some((h) => hash.startsWith(h))) {
    throw new Error("[@simulant/auth] BETTER_AUTH_SECRET er en kendt lækket værdi. Lav en ny med `openssl rand -base64 32`.");
  }
  return secret;
}
