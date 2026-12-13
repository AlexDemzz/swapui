import { router } from "../index";
import { frontendRouter } from "./frontend";
import { submissionRouter } from "./submission";

export const appRouter = router({
  frontend: frontendRouter,
  submission: submissionRouter,
});

export type AppRouter = typeof appRouter;
