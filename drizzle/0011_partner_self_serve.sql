ALTER TABLE "partner_payout" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "partner" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "partner" ALTER COLUMN "pay_to" SET DATA TYPE jsonb USING NULL;--> statement-breakpoint
ALTER TABLE "partner" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "partner" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "partner" ADD CONSTRAINT "partner_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner" ADD CONSTRAINT "partner_user_id_unique" UNIQUE("user_id");