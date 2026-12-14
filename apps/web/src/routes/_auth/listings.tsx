import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";

export const Route = createFileRoute("/_auth/listings")({
  validateSearch: z.object({
    error: z.string().optional().catch(undefined),
  }),
  beforeLoad: ({ search }) => {
    throw redirect({
      to: "/submissions",
      search: { status: "selected", error: search.error },
      replace: true,
    });
  },
});
