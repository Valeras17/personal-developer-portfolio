CREATE TYPE "public"."refresh_session_status" AS ENUM('active', 'rotated', 'revoked');--> statement-breakpoint
CREATE TYPE "public"."role_name" AS ENUM('OWNER', 'ADMIN', 'EDITOR', 'VIEWER');--> statement-breakpoint
CREATE TABLE "refresh_token_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"parent_session_id" uuid,
	"replaced_by_session_id" uuid,
	"status" "refresh_session_status" DEFAULT 'active' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"rotated_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revocation_reason" varchar(120),
	"created_ip" varchar(64),
	"user_agent" varchar(300),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refresh_token_sessions_hash_len_chk" CHECK (length("refresh_token_sessions"."token_hash") = 64),
	CONSTRAINT "refresh_token_sessions_expiry_chk" CHECK ("refresh_token_sessions"."expires_at" > "refresh_token_sessions"."created_at")
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"name" "role_name" PRIMARY KEY NOT NULL,
	"description" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_roles" (
	"user_id" uuid NOT NULL,
	"role_name" "role_name" NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_roles_pkey" PRIMARY KEY("user_id","role_name")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(254) NOT NULL,
	"display_name" varchar(160) NOT NULL,
	"password_hash" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_normalized_chk" CHECK ("users"."email" = lower(btrim("users"."email")) AND length("users"."email") > 0),
	CONSTRAINT "users_password_hash_argon2id_chk" CHECK ("users"."password_hash" LIKE '$argon2id$v=19$%')
);
--> statement-breakpoint
ALTER TABLE "refresh_token_sessions" ADD CONSTRAINT "refresh_token_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refresh_token_sessions" ADD CONSTRAINT "refresh_token_sessions_parent_session_id_refresh_token_sessions_id_fk" FOREIGN KEY ("parent_session_id") REFERENCES "public"."refresh_token_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refresh_token_sessions" ADD CONSTRAINT "refresh_token_sessions_replaced_by_session_id_refresh_token_sessions_id_fk" FOREIGN KEY ("replaced_by_session_id") REFERENCES "public"."refresh_token_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_name_roles_name_fk" FOREIGN KEY ("role_name") REFERENCES "public"."roles"("name") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "refresh_token_sessions_token_hash_uidx" ON "refresh_token_sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "refresh_token_sessions_one_active_per_family_uidx" ON "refresh_token_sessions" USING btree ("family_id") WHERE "refresh_token_sessions"."status" = 'active';--> statement-breakpoint
CREATE INDEX "refresh_token_sessions_user_status_idx" ON "refresh_token_sessions" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "refresh_token_sessions_family_idx" ON "refresh_token_sessions" USING btree ("family_id");--> statement-breakpoint
CREATE INDEX "refresh_token_sessions_expires_idx" ON "refresh_token_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "user_roles_role_idx" ON "user_roles" USING btree ("role_name");--> statement-breakpoint
CREATE UNIQUE INDEX "user_roles_single_owner_uidx" ON "user_roles" USING btree ("role_name") WHERE "user_roles"."role_name" = 'OWNER';--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_uidx" ON "users" USING btree ("email");--> statement-breakpoint
INSERT INTO "roles" ("name", "description") VALUES
	('OWNER', 'Sole portfolio owner with full administrative authority (single-OWNER invariant)'),
	('ADMIN', 'Administrative role (exact v2+ permissions pending owner specification)'),
	('EDITOR', 'Content editor role (exact v2+ permissions pending owner specification)'),
	('VIEWER', 'Read-only authenticated viewer role (exact v2+ permissions pending owner specification)')
ON CONFLICT ("name") DO NOTHING;
