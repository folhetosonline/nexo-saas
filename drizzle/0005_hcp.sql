ALTER TYPE "public"."account_type" ADD VALUE IF NOT EXISTS 'saude' BEFORE 'outros';--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN IF NOT EXISTS "profissao" text;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN IF NOT EXISTS "especialidades" text[];--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN IF NOT EXISTS "conselho" text;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN IF NOT EXISTS "registro" text;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN IF NOT EXISTS "uf" text;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN IF NOT EXISTS "cidade" text;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN IF NOT EXISTS "cnes" text;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN IF NOT EXISTS "tipo_estabelecimento" text;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN IF NOT EXISTS "cidade" text;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ct_org_prof" ON "contacts" USING btree ("org_id","profissao") WHERE "profissao" IS NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ct_esp" ON "contacts" USING gin ("especialidades");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "acc_org_cnes" ON "accounts" USING btree ("org_id","cnes") WHERE "cnes" IS NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "acc_org_estab" ON "accounts" USING btree ("org_id","tipo_estabelecimento") WHERE "tipo_estabelecimento" IS NOT NULL;
