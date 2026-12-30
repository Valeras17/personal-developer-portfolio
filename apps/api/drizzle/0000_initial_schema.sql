CREATE TYPE "public"."media_kind" AS ENUM('image', 'video', 'document', 'cv');--> statement-breakpoint
CREATE TYPE "public"."project_status" AS ENUM('draft', 'published');--> statement-breakpoint
CREATE TABLE "contact_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sender_name" varchar(120) NOT NULL,
	"sender_email" varchar(254) NOT NULL,
	"subject" varchar(180) NOT NULL,
	"message" text NOT NULL,
	"is_read" boolean DEFAULT false NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid,
	"kind" "media_kind" NOT NULL,
	"storage_key" varchar(255) NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"mime_type" varchar(120) NOT NULL,
	"size_bytes" bigint NOT NULL,
	"alt_text" varchar(300) DEFAULT '' NOT NULL,
	"caption" varchar(500) DEFAULT '' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_assets_size_bytes_non_negative" CHECK ("media_assets"."size_bytes" >= 0),
	CONSTRAINT "media_assets_sort_order_non_negative" CHECK ("media_assets"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "owner_recovery_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "owner_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"username" varchar(64) NOT NULL,
	"email" varchar(254) NOT NULL,
	"password_hash" text NOT NULL,
	"totp_secret_encrypted" text,
	"totp_enabled" boolean DEFAULT false NOT NULL,
	"totp_enabled_at" timestamp with time zone,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(120) NOT NULL,
	"title" varchar(180) NOT NULL,
	"summary" text NOT NULL,
	"purpose" text DEFAULT '' NOT NULL,
	"challenges" text DEFAULT '' NOT NULL,
	"implementation" text DEFAULT '' NOT NULL,
	"technologies" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"repo_url" varchar(512),
	"live_url" varchar(512),
	"status" "project_status" DEFAULT 'draft' NOT NULL,
	"featured" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "projects_sort_order_non_negative" CHECK ("projects"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"token_hash" varchar(128) NOT NULL,
	"csrf_secret" varchar(128) NOT NULL,
	"two_factor_verified" boolean DEFAULT false NOT NULL,
	"ip_address" varchar(64),
	"user_agent" varchar(512),
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_profile" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"singleton_key" varchar(32) DEFAULT 'default' NOT NULL,
	"full_name" varchar(120) NOT NULL,
	"headline" varchar(200) NOT NULL,
	"short_summary" text NOT NULL,
	"about_content" text DEFAULT '' NOT NULL,
	"location" varchar(120) DEFAULT '' NOT NULL,
	"availability_text" varchar(160) DEFAULT '' NOT NULL,
	"contact_email" varchar(254) NOT NULL,
	"social_links" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"seo_title" varchar(160) DEFAULT '' NOT NULL,
	"seo_description" varchar(320) DEFAULT '' NOT NULL,
	"og_image_media_id" uuid,
	"active_cv_media_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_profile_singleton_key_default" CHECK ("site_profile"."singleton_key" = 'default')
);
--> statement-breakpoint
CREATE TABLE "skills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category" varchar(80) NOT NULL,
	"name" varchar(100) NOT NULL,
	"proficiency" varchar(40) DEFAULT '' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "skills_sort_order_non_negative" CHECK ("skills"."sort_order" >= 0)
);
--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_recovery_codes" ADD CONSTRAINT "owner_recovery_codes_owner_user_id_owner_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."owner_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_owner_user_id_owner_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."owner_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_profile" ADD CONSTRAINT "site_profile_og_image_media_id_media_assets_id_fk" FOREIGN KEY ("og_image_media_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_profile" ADD CONSTRAINT "site_profile_active_cv_media_id_media_assets_id_fk" FOREIGN KEY ("active_cv_media_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contact_messages_read_created_idx" ON "contact_messages" USING btree ("is_read","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "media_assets_storage_key_uidx" ON "media_assets" USING btree ("storage_key");--> statement-breakpoint
CREATE INDEX "media_assets_project_order_idx" ON "media_assets" USING btree ("project_id","sort_order");--> statement-breakpoint
CREATE INDEX "media_assets_kind_idx" ON "media_assets" USING btree ("kind");--> statement-breakpoint
CREATE UNIQUE INDEX "owner_recovery_codes_code_hash_uidx" ON "owner_recovery_codes" USING btree ("code_hash");--> statement-breakpoint
CREATE INDEX "owner_recovery_codes_owner_used_idx" ON "owner_recovery_codes" USING btree ("owner_user_id","used_at");--> statement-breakpoint
CREATE UNIQUE INDEX "owner_users_username_uidx" ON "owner_users" USING btree ("username");--> statement-breakpoint
CREATE UNIQUE INDEX "owner_users_email_uidx" ON "owner_users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "projects_slug_uidx" ON "projects" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "projects_status_featured_order_idx" ON "projects" USING btree ("status","featured","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_token_hash_uidx" ON "sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "sessions_owner_user_idx" ON "sessions" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_at_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "site_profile_singleton_key_uidx" ON "site_profile" USING btree ("singleton_key");--> statement-breakpoint
CREATE INDEX "site_profile_og_image_idx" ON "site_profile" USING btree ("og_image_media_id");--> statement-breakpoint
CREATE INDEX "site_profile_active_cv_idx" ON "site_profile" USING btree ("active_cv_media_id");--> statement-breakpoint
CREATE UNIQUE INDEX "skills_category_name_uidx" ON "skills" USING btree ("category","name");--> statement-breakpoint
CREATE INDEX "skills_category_order_idx" ON "skills" USING btree ("category","sort_order");