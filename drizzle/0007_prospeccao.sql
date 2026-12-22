CREATE TABLE IF NOT EXISTS "prospect_agents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
	"owner_id" uuid REFERENCES "users"("id") ON DELETE set null,
	"modulo" text NOT NULL,
	"name" text NOT NULL,
	"oferta" text NOT NULL,
	"agenda" text,
	"perfil" jsonb NOT NULL,
	"sinais" jsonb NOT NULL,
	"concorrentes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"passos" jsonb NOT NULL,
	"modo" text DEFAULT 'achar' NOT NULL,
	"aprovacao" text DEFAULT 'todas' NOT NULL,
	"limite_dia" integer DEFAULT 20 NOT NULL,
	"status" text DEFAULT 'pausado' NOT NULL,
	"last_run_at" timestamp with time zone,
	"last_result" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "prospect_leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
	"agent_id" uuid NOT NULL REFERENCES "prospect_agents"("id") ON DELETE cascade,
	"contact_id" uuid NOT NULL REFERENCES "contacts"("id") ON DELETE cascade,
	"account_id" uuid NOT NULL REFERENCES "accounts"("id") ON DELETE cascade,
	"fit" integer NOT NULL,
	"sinal" integer NOT NULL,
	"prioridade" integer NOT NULL,
	"motivos" jsonb NOT NULL,
	"evidencias" jsonb NOT NULL,
	"status" text DEFAULT 'novo' NOT NULL,
	"passo" integer DEFAULT 0 NOT NULL,
	"proximo_em" timestamp with time zone,
	"conectou" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "prospect_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
	"lead_id" uuid NOT NULL REFERENCES "prospect_leads"("id") ON DELETE cascade,
	"user_id" uuid REFERENCES "users"("id") ON DELETE set null,
	"passo" integer,
	"canal" text NOT NULL,
	"assunto" text,
	"texto" text NOT NULL,
	"status" text NOT NULL,
	"intencao" text,
	"sugestao" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pa_org" ON "prospect_agents" USING btree ("org_id","modulo");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "pl_org_contato" ON "prospect_leads" USING btree ("org_id","contact_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pl_agente" ON "prospect_leads" USING btree ("agent_id","status","prioridade");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pl_prox" ON "prospect_leads" USING btree ("status","proximo_em");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "pm_lead_passo" ON "prospect_messages" USING btree ("lead_id","passo");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pm_org_status" ON "prospect_messages" USING btree ("org_id","status");

