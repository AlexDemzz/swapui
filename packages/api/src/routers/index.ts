import { router } from "../index";
import { frontendRouter } from "./frontend";
import { listingRouter } from "./listing";
import { siteRouter } from "./site";
import { submissionRouter } from "./submission";

export const appRouter = router({
  frontend: frontendRouter,
  listing: listingRouter,
  site: siteRouter,
  submission: submissionRouter,
});

export type AppRouter = typeof appRouter;
