CREATE TABLE "partner_payout" (
	"payment_id" text PRIMARY KEY NOT NULL,
	"partner_slug" text NOT NULL,
	"amount" integer NOT NULL,
	"currency" text NOT NULL,
	"reference" text NOT NULL,
	"paid_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "partner" (
	"slug" text PRIMARY KEY NOT NULL,
	"key" uuid DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"percent" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "partner_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "partner_payout" ADD CONSTRAINT "partner_payout_partner_slug_partner_slug_fk" FOREIGN KEY ("partner_slug") REFERENCES "public"."partner"("slug") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "partner_payout_partner_idx" ON "partner_payout" USING btree ("partner_slug");