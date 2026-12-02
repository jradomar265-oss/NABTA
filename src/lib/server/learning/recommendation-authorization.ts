import { createHmac, randomUUID } from "node:crypto";

/**
 * Server-only authorization for recommendation generation.
 *
 * The HMAC secret is read from trusted server runtime only. The database verifies
 * the same secret from Supabase Vault. A student/teacher browser session cannot
 * mint a valid token.
 */
export const RECOMMENDATION_AUTHORIZATION_TTL_SECONDS = 120;

export type RecommendationAuthorization = {
  token: string;
  expiresAt: string;
};

export function createRecommendationAuthorization(
  studentId: string,
  operation: "refresh" = "refresh",
): RecommendationAuthorization {
  if (typeof window !== "undefined") {
    throw new Error("Recommendation authorization is server-only.");
  }
  const secret = process.env.LEARNING_RECOMMENDATION_SIGNING_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("Recommendation signing secret is not configured.");
  }

  const expiresAt = new Date(Date.now() + RECOMMENDATION_AUTHORIZATION_TTL_SECONDS * 1000);
  const payload = JSON.stringify({
    studentId,
    operation,
    exp: Math.floor(expiresAt.getTime() / 1000),
    jti: randomUUID(),
  });
  const signature = createHmac("sha256", secret).update(payload).digest("hex");
  return { token: `${payload}|${signature}`, expiresAt: expiresAt.toISOString() };
}
