ALTER TABLE "accounts" ADD COLUMN IF NOT EXISTS "razao_social" text;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN IF NOT EXISTS "telefone" text;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN IF NOT EXISTS "email" text;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN IF NOT EXISTS "endereco" text;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN IF NOT EXISTS "outros_cnes" text[];--> statement-breakpoint
DROP INDEX IF EXISTS "acc_org_cnpj";--> statement-breakpoint
CREATE UNIQUE INDEX "acc_org_cnpj" ON "accounts" USING btree ("org_id","cnpj") WHERE "cnes" IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ct_org_nome" ON "contacts" USING btree ("org_id",lower("name"),"id");--> statement-breakpoint
DROP INDEX IF EXISTS "ct_org";--> statement-breakpoint
DROP INDEX IF EXISTS "acc_org";
