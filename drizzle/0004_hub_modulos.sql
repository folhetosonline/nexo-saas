ALTER TYPE "public"."account_type" ADD VALUE IF NOT EXISTS 'agroempresa';--> statement-breakpoint
ALTER TYPE "public"."account_type" ADD VALUE IF NOT EXISTS 'varejo';--> statement-breakpoint
ALTER TYPE "public"."account_type" ADD VALUE IF NOT EXISTS 'industria';--> statement-breakpoint
ALTER TYPE "public"."account_type" ADD VALUE IF NOT EXISTS 'outros';--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN IF NOT EXISTS "setor" text;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN IF NOT EXISTS "uf" text;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN IF NOT EXISTS "linkedin" text;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN IF NOT EXISTS "external_id" text;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN IF NOT EXISTS "modulo" text DEFAULT 'agro' NOT NULL;--> statement-breakpoint
ALTER TABLE "signals" ADD COLUMN IF NOT EXISTS "modulo" text DEFAULT 'agro' NOT NULL;--> statement-breakpoint
UPDATE "accounts" SET "setor" = CASE "type"::text WHEN 'produtor' THEN 'Produção rural' ELSE 'Finanças e seguros' END WHERE "setor" IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "acc_org_type" ON "accounts" USING btree ("org_id","type");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "acc_org_nome" ON "accounts" USING btree ("org_id",lower("name"));--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ct_org" ON "contacts" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ct_acc" ON "contacts" USING btree ("account_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ct_org_ext" ON "contacts" USING btree ("org_id","external_id");
