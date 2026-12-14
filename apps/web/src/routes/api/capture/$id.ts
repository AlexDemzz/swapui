import {
  failCapture,
  runningCapture,
  startCaptures,
} from "@swapui/api/capture";
import { MAX_COVER_BYTES } from "@swapui/api/capture-limits";
import { capturePlan } from "@swapui/api/install-plan";
import { captureResult, publishListing } from "@swapui/api/publish-listing";
import type { submission } from "@swapui/db/schema/catalog";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { ENV } from "@/env.server";
import { getDb, githubAccess } from "@/services";

// The capture workflow reads its job with GET and reports the cover, or why it failed, with POST.
const headers = { "cache-control": "no-store" };
const MAX_REASON_LENGTH = 500;
const UNKNOWN_OWNER =
  "We couldn't tell who owns this repository on GitHub. Submit the frontend again.";
const UNPINNED =
  "This submission was checked before captures were pinned to a commit. Submit the frontend again.";
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const encoder = new TextEncoder();

// workerd adds a constant-time compare to SubtleCrypto; the DOM typings don't know it.
type WorkerdSubtleCrypto = SubtleCrypto & {
  timingSafeEqual: (a: ArrayBufferView, b: ArrayBufferView) => boolean;
};

const failureReport = z.object({
  error: z
    .string()
    .trim()
    .min(1)
    .transform((reason) => reason.slice(0, MAX_REASON_LENGTH)),
});

type Job = typeof submission.$inferSelect;

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers });

const isAuthorized = (request: Request) => {
  if (!ENV.CAPTURE_TOKEN) {
    return false;
  }
  const given = encoder.encode(request.headers.get("authorization") ?? "");
  const expected = encoder.encode(`Bearer ${ENV.CAPTURE_TOKEN}`);
  return (
    given.byteLength === expected.byteLength &&
    (crypto.subtle as WorkerdSubtleCrypto).timingSafeEqual(given, expected)
  );
};

const isPng = (bytes: ArrayBuffer) => {
  const head = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 8));
  return PNG_SIGNATURE.every((byte, index) => head[index] === byte);
};

const parseJson = (text: string | null): unknown => {
  try {
    return JSON.parse(text ?? "");
  } catch {
    return null;
  }
};

const coverKey = (id: string) => `covers/${id}.png`;

const storeCover = async (request: Request, id: string) => {
  const result = captureResult.safeParse(
    parseJson(request.headers.get("x-capture-result"))
  );
  if (!result.success) {
    return { error: "x-capture-result doesn't hold a valid result.json." };
  }
  if (Number(request.headers.get("content-length")) > MAX_COVER_BYTES) {
    return { error: "The cover is too large." };
  }
  const png = await request.arrayBuffer();
  if (png.byteLength > MAX_COVER_BYTES || !isPng(png)) {
    return { error: "The body isn't a PNG cover." };
  }
  await ENV.COVERS.put(coverKey(id), png, {
    httpMetadata: { contentType: "image/png" },
  });
  return { result: result.data };
};

const handle = async (
  request: Request,
  id: string,
  action: (job: Job) => Promise<Response>
) => {
  if (!isAuthorized(request)) {
    return reply({ error: "Unauthorized." }, 401);
  }
  const db = getDb();
  const job = await runningCapture(db, id);
  if (!job) {
    // Its submission may be gone with a deleted account, which frees a slot for the queue.
    await startCaptures(db, githubAccess());
    return reply({ error: "This capture isn't running." }, 409);
  }
  return action(job);
};

export const Route = createFileRoute("/api/capture/$id")({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        handle(request, params.id, async (job) => {
          const plan = capturePlan(job);
          if (plan) {
            return reply({ plan });
          }
          const db = getDb();
          await failCapture(db, job.id, UNPINNED);
          await startCaptures(db, githubAccess());
          return reply({ error: UNPINNED }, 422);
        }),
      POST: ({ request, params }) =>
        handle(request, params.id, async (job) => {
          const db = getDb();
          const github = githubAccess();
          const isCover = (
            request.headers.get("content-type") ?? ""
          ).startsWith("image/png");
          if (isCover) {
            if (!job.check.ownerId) {
              await failCapture(db, job.id, UNKNOWN_OWNER);
              await startCaptures(db, github);
              return reply({ error: UNKNOWN_OWNER }, 422);
            }
            const stored = await storeCover(request, job.id);
            if (!stored.result) {
              return reply({ error: stored.error }, 400);
            }
            // A cover no listing shows is deleted; a retried report stores it again.
            const published = await publishListing(
              db,
              github.token,
              job,
              stored.result
            ).catch(async (error: unknown) => {
              await ENV.COVERS.delete(coverKey(job.id));
              throw error;
            });
            if ("error" in published && !published.coverInUse) {
              await ENV.COVERS.delete(coverKey(job.id));
            }
            await startCaptures(db, github);
            return "slug" in published
              ? reply(published)
              : reply({ error: published.error }, 409);
          }
          const report = failureReport.safeParse(
            await request.json().catch(() => null)
          );
          if (!report.success) {
            return reply(
              { error: "Send a PNG cover or a JSON { error } body." },
              400
            );
          }
          await failCapture(db, job.id, report.data.error);
          await startCaptures(db, github);
          return reply({ failed: true });
        }),
    },
  },
});
