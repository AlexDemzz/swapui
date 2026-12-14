import { createMiddleware, createStart } from "@tanstack/react-start";

// No script-src or default-src: TanStack Start and next-themes hydrate through inline scripts.
const CONTENT_SECURITY_POLICY = [
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
  "img-src 'self' data: blob: https://github.com https://avatars.githubusercontent.com https://pbs.twimg.com",
  "connect-src 'self'",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
].join("; ");

export const SECURITY_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

const withSecurityHeaders = <T extends { response: Response }>(result: T) => {
  const { headers } = result.response;
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(name, value);
  }
  if (headers.get("content-type")?.startsWith("text/html")) {
    headers.set("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  }
  return result;
};

const securityHeaders = createMiddleware().server(async ({ next }) =>
  withSecurityHeaders(await next())
);

export const startInstance = createStart(() => ({
  requestMiddleware: [securityHeaders],
}));
