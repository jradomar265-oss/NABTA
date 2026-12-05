import { NextResponse } from "next/server";

import { readPaddleConfig } from "@/lib/billing/config";
import { verifyPaddleSignature } from "@/lib/billing/signature";
import { handlePaddleEvent, parseEvent } from "@/lib/billing/webhook";
import { createSchoolProvisioningClient } from "@/lib/server/schools/provision";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 256 * 1024;

/**
 * Paddle notification destination. Order: size, signature over the raw body, shape,
 * then the database applies the event once (event ID) and never lets an older event
 * overwrite a newer one. A 5xx makes Paddle retry; a 4xx means "do not retry".
 */
export async function POST(request: Request) {
  const loaded = readPaddleConfig();
  if (!loaded.ok) return NextResponse.json({ error: "billing not configured" }, { status: 503 });

  const raw = await request.text();
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return NextResponse.json({ error: "too large" }, { status: 413 });

  const signature = verifyPaddleSignature(raw, request.headers.get("paddle-signature"), loaded.config.webhookSecret);
  if (!signature.ok) return NextResponse.json({ error: "invalid signature" }, { status: 401 });

  const event = parseEvent(raw);
  if (!event) return NextResponse.json({ error: "malformed event" }, { status: 400 });

  const result = await handlePaddleEvent(event, loaded.config, createSchoolProvisioningClient());
  if (result.status !== 200) console.warn(`paddle webhook ${event.event_type} ${event.event_id}: ${result.outcome}, ${result.detail}`);
  return NextResponse.json({ outcome: result.outcome }, { status: result.status });
}
