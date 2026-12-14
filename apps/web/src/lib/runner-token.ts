import { ENV } from "@/env.server";

const encoder = new TextEncoder();

// workerd adds a constant-time compare to SubtleCrypto; the DOM typings don't know it.
type WorkerdSubtleCrypto = SubtleCrypto & {
  timingSafeEqual: (a: ArrayBufferView, b: ArrayBufferView) => boolean;
};

// The capture and refresh workflows authenticate with CAPTURE_TOKEN.
export const isRunnerRequest = (request: Request) => {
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
