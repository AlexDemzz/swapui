import { router } from "../index";
import { frontendRouter } from "./frontend";
import { listingRouter } from "./listing";
import { submissionRouter } from "./submission";

export const appRouter = router({
  frontend: frontendRouter,
  listing: listingRouter,
  submission: submissionRouter,
});

export type AppRouter = typeof appRouter;
