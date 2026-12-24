ALTER TYPE "public"."account_type" ADD VALUE IF NOT EXISTS 'consumidor' BEFORE 'outros';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "contact_profiles" (
	"contact_id" uuid PRIMARY KEY NOT NULL REFERENCES "public"."contacts"("id") ON DELETE cascade,
	"org_id" uuid NOT NULL REFERENCES "public"."organizations"("id") ON DELETE cascade,
	"ano_nascimento" integer,
	"classe" text,
	"gosta" text[] DEFAULT '{}' NOT NULL,
	"quer" text,
	"quando" text,
	"engajamento" integer DEFAULT 0 NOT NULL,
	"ultimo_engajamento" timestamp with time zone,
	"email_opt_in" boolean DEFAULT false NOT NULL,
	"consent_at" timestamp with time zone,
	"consent_source" text,
	"saiu_em" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "cp_org" ON "contact_profiles" USING btree ("org_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "audience_segments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL REFERENCES "public"."organizations"("id") ON DELETE cascade,
	"nome" text NOT NULL,
	"filtro" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "as_org_nome" ON "audience_segments" USING btree ("org_id","nome");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "stores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL REFERENCES "public"."organizations"("id") ON DELETE cascade,
	"nome" text NOT NULL,
	"endereco" text NOT NULL,
	"lat" double precision,
	"lon" double precision,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "st_org" ON "stores" USING btree ("org_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "encartes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL REFERENCES "public"."organizations"("id") ON DELETE cascade,
	"slug" text NOT NULL,
	"publicado" boolean DEFAULT false NOT NULL,
	"conteudo" jsonb NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "enc_slug" ON "encartes" USING btree ("slug");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "enc_org" ON "encartes" USING btree ("org_id","created_at");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "encarte_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL REFERENCES "public"."organizations"("id") ON DELETE cascade,
	"encarte_id" uuid NOT NULL REFERENCES "public"."encartes"("id") ON DELETE cascade,
	"visita" text NOT NULL,
	"tipo" text NOT NULL,
	"alvo" text DEFAULT '' NOT NULL,
	"valor" integer DEFAULT 1 NOT NULL,
	"contact_id" uuid REFERENCES "public"."contacts"("id") ON DELETE set null,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ee_unico" ON "encarte_events" USING btree ("encarte_id","visita","tipo","alvo");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ee_quando" ON "encarte_events" USING btree ("encarte_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ee_contato" ON "encarte_events" USING btree ("contact_id") WHERE "contact_id" is not null;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "encarte_coupons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL REFERENCES "public"."organizations"("id") ON DELETE cascade,
	"encarte_id" uuid NOT NULL REFERENCES "public"."encartes"("id") ON DELETE cascade,
	"visita" text NOT NULL,
	"codigo" text NOT NULL,
	"oferta" text NOT NULL,
	"texto" text NOT NULL,
	"valido_ate" timestamp with time zone NOT NULL,
	"contact_id" uuid REFERENCES "public"."contacts"("id") ON DELETE set null,
	"usado_em" timestamp with time zone,
	"loja_id" uuid REFERENCES "public"."stores"("id") ON DELETE set null,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ec_codigo" ON "encarte_coupons" USING btree ("org_id","codigo");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ec_visita" ON "encarte_coupons" USING btree ("encarte_id","visita");
