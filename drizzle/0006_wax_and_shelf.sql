-- The wax colour and the shelf entry of a sealed letter (spec 22, issue 123).
--
--   * letters.wax holds the writer's wax colour from a format 3 header. Rows
--     sealed before this migration read 'red' from the column default. No
--     sealed row is updated: ADD COLUMN with a constant default fills old rows
--     without firing the row triggers.
--   * letter_shelf holds one row per letter sealed with the Efterhand passkey:
--     SHA-256 of the shelf token, and the nonce and ciphertext of the padded
--     letter name. It is sealed data, so it gets the same immutability
--     triggers as letters, calling revenant_forbid_change().
--   * efterhand_runtime may read and add shelf rows, nothing more.
--
-- The drizzle migrator runs pending migrations in one transaction, so this
-- file has no BEGIN or COMMIT. The CHECK and foreign key names are the ones
-- Postgres gives these inline constraints; src/lib/db/schema/letters.ts uses
-- the same names.
ALTER TABLE "letters" ADD COLUMN "wax" text NOT NULL DEFAULT 'red'
  CHECK ("wax" IN ('red','blue','green','ochre','grey','bone'));--> statement-breakpoint
CREATE TABLE "letter_shelf" (
  "letter_id"       text PRIMARY KEY REFERENCES "letters"("id"),
  "shelf_hash"      bytea NOT NULL CHECK (octet_length("shelf_hash") = 32),
  "name_nonce"      bytea NOT NULL CHECK (octet_length("name_nonce") = 12),
  "name_ciphertext" bytea NOT NULL CHECK (octet_length("name_ciphertext") = 272)
);--> statement-breakpoint
CREATE INDEX "letter_shelf_hash_idx" ON "letter_shelf" ("shelf_hash");--> statement-breakpoint
CREATE TRIGGER "letter_shelf_forbid_change" BEFORE UPDATE OR DELETE ON "letter_shelf" FOR EACH ROW EXECUTE FUNCTION revenant_forbid_change();--> statement-breakpoint
CREATE TRIGGER "letter_shelf_forbid_truncate" BEFORE TRUNCATE ON "letter_shelf" FOR EACH STATEMENT EXECUTE FUNCTION revenant_forbid_change();--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "letter_shelf" TO efterhand_runtime;
