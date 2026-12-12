ALTER TABLE "broadcast_messages" ADD COLUMN "campaign_id" uuid;--> statement-breakpoint
ALTER TABLE "broadcast_messages" ADD COLUMN "ref" text;--> statement-breakpoint
CREATE UNIQUE INDEX "bm_ref" ON "broadcast_messages" USING btree ("ref");--> statement-breakpoint
CREATE INDEX "bm_camp" ON "broadcast_messages" USING btree ("campaign_id");--> statement-breakpoint
CREATE TABLE "campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"nome" text NOT NULL,
	"formato" text NOT NULL,
	"titulo" text DEFAULT '' NOT NULL,
	"texto" text NOT NULL,
	"midia_url" text,
	"botoes" text DEFAULT '' NOT NULL,
	"cta" text DEFAULT 'Quero uma simulação' NOT NULL,
	"destino" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campaigns_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "campaign_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"contact_id" uuid,
	"tipo" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_events" ADD CONSTRAINT "campaign_events_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_events" ADD CONSTRAINT "campaign_events_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "camp_org" ON "campaigns" USING btree ("org_id","created_at");--> statement-breakpoint
CREATE INDEX "ce_camp" ON "campaign_events" USING btree ("campaign_id","created_at");
--> statement-breakpoint
ALTER TABLE "broadcast_messages" ADD COLUMN "sender_id" uuid;--> statement-breakpoint
CREATE TABLE "senders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"provider" text DEFAULT 'twilio' NOT NULL,
	"account_sid" text NOT NULL,
	"auth_token" text NOT NULL,
	"messaging_service_sid" text NOT NULL,
	"fallback_from" text,
	"numeros" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"test_numbers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"principal" boolean DEFAULT false NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"templates" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"verificado_em" timestamp with time zone,
	"status" text,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "senders" ADD CONSTRAINT "senders_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "snd_org" ON "senders" USING btree ("org_id");--> statement-breakpoint
INSERT INTO "senders" ("org_id","nome","account_sid","auth_token","messaging_service_sid","fallback_from","principal")
SELECT "org_id", 'Twilio principal', "config"->>'accountSid', "secret", "config"->>'messagingServiceSid', NULLIF("config"->>'fallbackFrom',''), true
FROM "connections" WHERE "connector" = 'twilio-rcs' AND "secret" IS NOT NULL AND coalesce("config"->>'accountSid','') <> '' AND coalesce("config"->>'messagingServiceSid','') <> '';
