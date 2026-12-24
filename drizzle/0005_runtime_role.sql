-- Runtime role for the app and the fetch job (issue 29).
--
-- Role model:
--   * The owner role connects with MIGRATE_DATABASE_URL (falling back to
--     DATABASE_URL) and runs migrations. It owns every table and trigger.
--   * The web app and the fetch job connect with DATABASE_URL as a login role
--     that is a member of efterhand_runtime. That role can read and add rows,
--     and delete drafts. It owns nothing, so it cannot alter, disable or drop
--     the triggers that keep sealed rows unchanged.
--
-- efterhand_runtime is a NOLOGIN group role. The operator attaches a login role
-- to it once, as the owner role:
--
--   GRANT efterhand_runtime TO <login role>;
--
-- The drizzle migrator runs pending migrations in one transaction, so this
-- file has no BEGIN or COMMIT. It is safe to run on a fresh database and on an
-- upgrade where the role already exists. It changes no trigger and leaves
-- revenant_forbid_change() as it is.
DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'efterhand_runtime') THEN
		CREATE ROLE efterhand_runtime NOLOGIN;
	END IF;
END;
$$;--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM efterhand_runtime;--> statement-breakpoint
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM efterhand_runtime;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO efterhand_runtime;--> statement-breakpoint
-- Sealed letters: read and add only.
GRANT SELECT, INSERT ON TABLE "letters" TO efterhand_runtime;--> statement-breakpoint
-- Append-only tables: read and add only.
GRANT SELECT, INSERT ON TABLE "openings" TO efterhand_runtime;--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "figures" TO efterhand_runtime;--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "figure_fetch_runs" TO efterhand_runtime;--> statement-breakpoint
-- Drafts: read, add and delete expired or sealed drafts.
GRANT SELECT, INSERT, DELETE ON TABLE "letter_drafts" TO efterhand_runtime;--> statement-breakpoint
-- The seal and the draft sweep lock draft rows with SELECT ... FOR UPDATE.
-- Postgres requires UPDATE on at least one column of a table locked that way.
-- The grant is on "id" only, so the role can never change a draft's
-- server_secret or created_at.
GRANT UPDATE ("id") ON TABLE "letter_drafts" TO efterhand_runtime;--> statement-breakpoint
-- Identity sequences used by INSERTs into figures and figure_fetch_runs.
-- openings uses gen_random_uuid(); letters and letter_drafts have text IDs.
GRANT USAGE ON SEQUENCE "figures_id_seq" TO efterhand_runtime;--> statement-breakpoint
GRANT USAGE ON SEQUENCE "figure_fetch_runs_id_seq" TO efterhand_runtime;
