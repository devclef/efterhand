-- Drop the hackathon demo tables and openings.demo_letter_id (issue 41).
--
-- The drizzle migrator runs every pending migration inside one transaction, so
-- this whole file commits or rolls back as a unit. It must not contain BEGIN or
-- COMMIT of its own.
--
-- Safety: the guard below refuses to run while any opening references a demo
-- letter. The migration then fails and changes nothing. It never deletes or
-- rewrites an openings row. Every trigger on letters and openings stays in
-- place, and revenant_forbid_change() is kept because they use it.
LOCK TABLE "openings" IN ACCESS EXCLUSIVE MODE;--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM "openings" WHERE "demo_letter_id" IS NOT NULL) THEN
		RAISE EXCEPTION 'efterhand: openings rows reference demo letters; refusing to drop demo_letter_id';
	END IF;
END;
$$;--> statement-breakpoint
ALTER TABLE "openings" DROP CONSTRAINT "openings_exactly_one_letter";--> statement-breakpoint
ALTER TABLE "openings" DROP CONSTRAINT "openings_demo_letter_id_demo_letters_id_fk";--> statement-breakpoint
DROP INDEX "openings_demo_letter_id_idx";--> statement-breakpoint
ALTER TABLE "openings" DROP COLUMN "demo_letter_id";--> statement-breakpoint
ALTER TABLE "openings" ALTER COLUMN "letter_id" SET NOT NULL;--> statement-breakpoint
DROP TABLE "demo_letter_drafts";--> statement-breakpoint
DROP TRIGGER "demo_letters_forbid_change" ON "demo_letters";--> statement-breakpoint
DROP TRIGGER "demo_letters_forbid_truncate" ON "demo_letters";--> statement-breakpoint
DROP TABLE "demo_letters";
