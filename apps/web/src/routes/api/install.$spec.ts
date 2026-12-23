import {
  MissingListingsError,
  countInstall,
} from "@swapui/api/routers/frontend";
import { appRouter } from "@swapui/api/routers/index";
import { createFileRoute } from "@tanstack/react-router";
import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";

import { getDb, githubAccess, linkCheckLimiter } from "@/services";

// The swapui CLI reads the install plan with GET and reports a finished install with POST.
const SPEC = /^[a-z0-9][a-z0-9-]*(?:\+[a-z0-9][a-z0-9-]*){0,7}$/u;
// Only keeps casual scripts and browsers out of the counts: any client can send this header.
const CLI_USER_AGENT = /^swapui-cli\//u;
// It applies a plan's patches and leaves out the folders it copies: half a frontend.
const PATCHES_ONLY_CLI = /^swapui-cli\/1$/u;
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
      const missing =
        error.cause instanceof MissingListingsError
          ? error.cause.slugs
          : undefined;
      return Response.json(
        { error: error.message, missing },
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
    github: githubAccess(),
    linkCheckLimiter: linkCheckLimiter(),
  });

export const Route = createFileRoute("/api/install/$spec")({
  server: {
    handlers: {
      GET: ({ params, request }) =>
        respond(params.spec, async (slugs) => {
          const plan = await caller().frontend.installPlan({ slugs });
          const copying = plan.find((item) => item.copies.length > 0);
          const agent = request.headers.get("user-agent") ?? "";
          if (copying && PATCHES_ONLY_CLI.test(agent)) {
            throw new TRPCError({
              code: "PRECONDITION_FAILED",
              message: `${copying.title} needs a newer swapui. Run npx swapui@latest add ${copying.slug}.`,
            });
          }
          return { plan };
        }),
      POST: ({ params, request }) => {
        if (!CLI_USER_AGENT.test(request.headers.get("user-agent") ?? "")) {
          return Response.json(
            { error: "Installs are counted by the swapui CLI." },
            { status: 403, headers }
          );
        }
        return respond(params.spec, async (slugs) => {
          await countInstall(getDb(), slugs);
        });
      },
    },
  },
});
