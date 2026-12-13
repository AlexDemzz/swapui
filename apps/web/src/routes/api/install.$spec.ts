import { appRouter } from "@swapui/api/routers/index";
import { createFileRoute } from "@tanstack/react-router";
import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";

import { captureDispatch, getDb } from "@/services";

// The swapui CLI reads the install plan with GET and reports a finished install with POST.
const SPEC = /^[a-z0-9][a-z0-9-]*(?:\+[a-z0-9][a-z0-9-]*){0,7}$/u;
const headers = { "cache-control": "no-store" };

const respond = async (
  spec: string,
  action: (slugs: string[]) => Promise<unknown>
) => {
  if (!SPEC.test(spec)) {
    return Response.json(
      { error: "Use /api/install/<slug>+<slug>, with up to 8 slugs." },
      { status: 400, headers }
    );
  }
  try {
    return Response.json((await action(spec.split("+"))) ?? {}, { headers });
  } catch (error) {
    if (error instanceof TRPCError) {
      return Response.json(
        { error: error.message },
        { status: getHTTPStatusCodeFromError(error), headers }
      );
    }
    throw error;
  }
};

const caller = () =>
  appRouter.createCaller({
    db: getDb(),
    session: null,
    capture: captureDispatch(),
  });

export const Route = createFileRoute("/api/install/$spec")({
  server: {
    handlers: {
      GET: ({ params }) =>
        respond(params.spec, async (slugs) => ({
          plan: await caller().frontend.installPlan({ slugs }),
        })),
      POST: ({ params }) =>
        respond(params.spec, (slugs) =>
          caller().frontend.countInstall({ slugs })
        ),
    },
  },
});
