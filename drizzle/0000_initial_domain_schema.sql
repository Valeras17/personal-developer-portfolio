CREATE TYPE "public"."education_entry_type" AS ENUM('degree', 'course', 'certification', 'award');--> statement-breakpoint
CREATE TYPE "public"."message_status" AS ENUM('new', 'read', 'replied', 'archived');--> statement-breakpoint
CREATE TYPE "public"."project_asset_kind" AS ENUM('image', 'video');--> statement-breakpoint
CREATE TYPE "public"."publication_status" AS ENUM('draft', 'published');--> statement-breakpoint
CREATE TABLE "contact_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sender_name" varchar(160) NOT NULL,
	"sender_email" varchar(254) NOT NULL,
	"subject" varchar(200),
	"body" text NOT NULL,
	"message_status" "message_status" DEFAULT 'new' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "education_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entry_type" "education_entry_type" NOT NULL,
	"title" varchar(200) NOT NULL,
	"institution" varchar(200) NOT NULL,
	"description" text,
	"start_date" date,
	"end_date" date,
	"credential_url" varchar(500),
	"publication_status" "publication_status" DEFAULT 'draft' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "education_entries_date_range_chk" CHECK ("education_entries"."start_date" IS NULL OR "education_entries"."end_date" IS NULL OR "education_entries"."end_date" >= "education_entries"."start_date")
);
--> statement-breakpoint
CREATE TABLE "experience_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"role_title" varchar(200) NOT NULL,
	"organization" varchar(200) NOT NULL,
	"location" varchar(160),
	"summary" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"publication_status" "publication_status" DEFAULT 'draft' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "experience_entries_date_range_chk" CHECK ("experience_entries"."end_date" IS NULL OR "experience_entries"."end_date" >= "experience_entries"."start_date")
);
--> statement-breakpoint
CREATE TABLE "primary_cv" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"title" varchar(200) DEFAULT 'Curriculum Vitae' NOT NULL,
	"storage_key" varchar(500) NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"mime_type" varchar(120) DEFAULT 'application/pdf' NOT NULL,
	"size_bytes" bigint NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "primary_cv_singleton_chk" CHECK ("primary_cv"."id" = 1),
	CONSTRAINT "primary_cv_size_positive_chk" CHECK ("primary_cv"."size_bytes" > 0),
	CONSTRAINT "primary_cv_pdf_only_chk" CHECK ("primary_cv"."mime_type" = 'application/pdf')
);
--> statement-breakpoint
CREATE TABLE "project_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" "project_asset_kind" NOT NULL,
	"title" varchar(200),
	"alt_text" varchar(300) DEFAULT '' NOT NULL,
	"storage_key" varchar(500) NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"mime_type" varchar(120) NOT NULL,
	"size_bytes" bigint NOT NULL,
	"width" integer,
	"height" integer,
	"duration_seconds" integer,
	"is_cover" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_assets_size_positive_chk" CHECK ("project_assets"."size_bytes" > 0),
	CONSTRAINT "project_assets_dimensions_positive_chk" CHECK (("project_assets"."width" IS NULL OR "project_assets"."width" > 0) AND ("project_assets"."height" IS NULL OR "project_assets"."height" > 0)),
	CONSTRAINT "project_assets_duration_positive_chk" CHECK ("project_assets"."duration_seconds" IS NULL OR "project_assets"."duration_seconds" > 0)
);
--> statement-breakpoint
CREATE TABLE "project_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(120) NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_presentations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"title" varchar(200) NOT NULL,
	"storage_key" varchar(500) NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"mime_type" varchar(120) DEFAULT 'application/pdf' NOT NULL,
	"size_bytes" bigint NOT NULL,
	"allow_download" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_presentations_size_positive_chk" CHECK ("project_presentations"."size_bytes" > 0),
	CONSTRAINT "project_presentations_pdf_only_chk" CHECK ("project_presentations"."mime_type" = 'application/pdf')
);
--> statement-breakpoint
CREATE TABLE "project_skills" (
	"project_id" uuid NOT NULL,
	"skill_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "project_skills_pkey" PRIMARY KEY("project_id","skill_id")
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(160) NOT NULL,
	"title" varchar(200) NOT NULL,
	"summary" text NOT NULL,
	"description" text NOT NULL,
	"category_id" uuid,
	"publication_status" "publication_status" DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"github_url" varchar(500),
	"live_demo_url" varchar(500),
	"seo_title" varchar(200),
	"seo_description" varchar(320),
	"featured" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_profile" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"site_title" varchar(160) NOT NULL,
	"headline" varchar(240) NOT NULL,
	"intro" text NOT NULL,
	"about_heading" varchar(200) NOT NULL,
	"about_bio" text NOT NULL,
	"default_seo_description" varchar(320) NOT NULL,
	"github_url" varchar(500),
	"linkedin_url" varchar(500),
	"contact_email" varchar(254),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_profile_singleton_chk" CHECK ("site_profile"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "skills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(120) NOT NULL,
	"name" varchar(120) NOT NULL,
	"group_name" varchar(120),
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supporting_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"education_entry_id" uuid NOT NULL,
	"title" varchar(200) NOT NULL,
	"storage_key" varchar(500) NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"mime_type" varchar(120) DEFAULT 'application/pdf' NOT NULL,
	"size_bytes" bigint NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supporting_documents_size_positive_chk" CHECK ("supporting_documents"."size_bytes" > 0),
	CONSTRAINT "supporting_documents_pdf_only_chk" CHECK ("supporting_documents"."mime_type" = 'application/pdf')
);
--> statement-breakpoint
ALTER TABLE "project_assets" ADD CONSTRAINT "project_assets_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_presentations" ADD CONSTRAINT "project_presentations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_skills" ADD CONSTRAINT "project_skills_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_skills" ADD CONSTRAINT "project_skills_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_category_id_project_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."project_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supporting_documents" ADD CONSTRAINT "supporting_documents_education_entry_id_education_entries_id_fk" FOREIGN KEY ("education_entry_id") REFERENCES "public"."education_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contact_messages_status_created_idx" ON "contact_messages" USING btree ("message_status","created_at");--> statement-breakpoint
CREATE INDEX "education_entries_status_type_sort_idx" ON "education_entries" USING btree ("publication_status","entry_type","sort_order");--> statement-breakpoint
CREATE INDEX "experience_entries_status_sort_idx" ON "experience_entries" USING btree ("publication_status","sort_order","start_date");--> statement-breakpoint
CREATE UNIQUE INDEX "primary_cv_storage_key_uidx" ON "primary_cv" USING btree ("storage_key");--> statement-breakpoint
CREATE UNIQUE INDEX "project_assets_storage_key_uidx" ON "project_assets" USING btree ("storage_key");--> statement-breakpoint
CREATE INDEX "project_assets_project_sort_idx" ON "project_assets" USING btree ("project_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "project_categories_slug_uidx" ON "project_categories" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "project_categories_name_uidx" ON "project_categories" USING btree ("name");--> statement-breakpoint
CREATE INDEX "project_categories_sort_idx" ON "project_categories" USING btree ("sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "project_presentations_storage_key_uidx" ON "project_presentations" USING btree ("storage_key");--> statement-breakpoint
CREATE INDEX "project_presentations_project_sort_idx" ON "project_presentations" USING btree ("project_id","sort_order");--> statement-breakpoint
CREATE INDEX "project_skills_skill_idx" ON "project_skills" USING btree ("skill_id");--> statement-breakpoint
CREATE UNIQUE INDEX "projects_slug_uidx" ON "projects" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "projects_status_sort_idx" ON "projects" USING btree ("publication_status","sort_order");--> statement-breakpoint
CREATE INDEX "projects_category_idx" ON "projects" USING btree ("category_id");--> statement-breakpoint
CREATE UNIQUE INDEX "skills_slug_uidx" ON "skills" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "skills_name_uidx" ON "skills" USING btree ("name");--> statement-breakpoint
CREATE INDEX "skills_group_sort_idx" ON "skills" USING btree ("group_name","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "supporting_documents_storage_key_uidx" ON "supporting_documents" USING btree ("storage_key");--> statement-breakpoint
CREATE INDEX "supporting_documents_entry_sort_idx" ON "supporting_documents" USING btree ("education_entry_id","sort_order");