-- The catalog only lists frontends with public code on GitHub: drop the demos spotted on X, the code requests made for them, and submissions in the old branch-only shape.
DELETE FROM `code_request`;
--> statement-breakpoint
DELETE FROM `frontend` WHERE `availability` = 'spotted';
--> statement-breakpoint
DELETE FROM `submission`;
