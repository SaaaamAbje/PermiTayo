/**
 * Hand-written types for the Phase 2 to 5 schema (supabase/migrations).
 * Replace with generated types (`supabase gen types typescript`) once a
 * project is linked; the shape below matches that output.
 */

export type DbRole =
  | "applicant"
  | "bplo_personnel"
  | "department_personnel"
  | "department_head"
  | "administrator";

export type AccountStatus = "active" | "inactive" | "suspended" | "pending";

export type OwnershipType = "sole_proprietorship" | "partnership" | "corporation" | "cooperative" | "other";
export type EstablishmentStatus = "not_yet_operating" | "operating" | "temporarily_closed" | "permanently_closed";
export type BusinessRecordStatus = "pending_verification" | "active" | "inactive";
export type DbApplicationStatus =
  | "draft"
  | "submitted"
  | "initial_bplo_review"
  | "for_departmental_review"
  | "department_review_in_progress"
  | "pending_department_clarification"
  | "pending_applicant_action"
  | "departmental_review_completed"
  | "for_final_bplo_review"
  | "returned_for_correction"
  | "approved"
  | "rejected"
  | "cancelled";

export type AssignmentPriority = "low" | "normal" | "high" | "urgent";
export type AssignmentStatus =
  | "pending"
  | "in_progress"
  | "recommended_for_clearance"
  | "needs_clarification"
  | "requires_correction"
  | "not_recommended"
  | "completed"
  | "removed";
export type ReviewOutcome =
  | "recommended_for_clearance"
  | "needs_clarification"
  | "requires_correction"
  | "not_recommended"
  | "completed";
export type DocumentStatus = "uploaded" | "under_review" | "accepted" | "needs_resubmission";
export type DocumentMimeType = "application/pdf" | "image/jpeg" | "image/png";
export type VerificationProcessingStatus = "queued" | "processing" | "completed" | "failed";
export type VerificationOverallResult = "passed" | "needs_review" | "failed" | "inconclusive";

/** Stored finding (see src/lib/verification/schemas.ts). */
export type StoredFinding = {
  category: "classification" | "completeness" | "consistency" | "expiration" | "readability" | "technical";
  severity: "low" | "medium" | "high" | "critical";
  field: string | null;
  description: string;
  evidence: string | null;
  recommendation: string;
  source_page: number | null;
  source: "rules" | "ai";
};
export type StoredExtractedField = { field: string; value: string; source_page: number | null; confidence: number };

/** Columns BPLO personnel and administrators may write on permit_requirements. */
export type RequirementWritable = {
  name: string;
  description: string | null;
  applicant_instructions: string | null;
  is_required: boolean;
  accepted_file_types: DocumentMimeType[];
  max_file_size: number;
  display_order: number;
  is_active: boolean;
};

/** Columns an applicant may write on business_establishments (enforced by column grants). */
export type BusinessWritable = {
  registered_business_name: string;
  trade_name: string | null;
  business_description: string | null;
  business_type: string;
  ownership_type: OwnershipType;
  business_category: string;
  business_email: string | null;
  business_contact_number: string;
  province: string;
  municipality: string;
  barangay: string;
  street_address: string | null;
  zip_code: string;
  owner_full_name: string;
  owner_email: string | null;
  owner_contact_number: string;
  nature_of_business: string;
  employee_count: number;
  estimated_capital: number | null;
  establishment_status: EstablishmentStatus;
  date_established: string | null;
};

/** Columns an applicant may write on permit_applications while it is a draft. */
export type ApplicationWritable = {
  business_id: string;
  permit_type_id: string;
  business_name: string | null;
  business_address: string | null;
  nature_of_business: string | null;
  business_category: string | null;
  applicant_remarks: string | null;
};

/** Frozen copy stored on submission (see submit_permit_application). */
export type SubmissionSnapshot = {
  applicant: { full_name: string; email: string; phone_number: string | null };
  permit_type: { name: string; application_code: string };
  business: Omit<BusinessWritable, "estimated_capital"> & {
    id: string;
    business_reference_number: string;
    record_status: BusinessRecordStatus;
    estimated_capital: number | string | null;
    created_at: string;
    updated_at: string;
  };
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string;
          email: string;
          phone_number: string | null;
          role: DbRole;
          account_status: AccountStatus;
          privacy_notice_accepted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        // Browsers may only update these two columns (enforced by column grants).
        Insert: never;
        Update: { full_name?: string; phone_number?: string | null };
        Relationships: [];
      };
      departments: {
        Row: {
          id: string;
          department_name: string;
          department_code: string;
          description: string | null;
          contact_info: string | null;
          is_external_agency: boolean;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          department_name: string;
          department_code: string;
          description?: string | null;
          is_active?: boolean;
        };
        Update: {
          department_name?: string;
          department_code?: string;
          description?: string | null;
          is_active?: boolean;
        };
        Relationships: [];
      };
      department_members: {
        Row: {
          id: string;
          profile_id: string;
          department_id: string;
          department_position: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "department_members_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "department_members_department_id_fkey";
            columns: ["department_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_logs: {
        Row: {
          id: string;
          user_id: string | null;
          action: string;
          entity_type: string;
          entity_id: string | null;
          description: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "audit_logs_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      permit_types: {
        Row: {
          id: string;
          name: string;
          description: string | null;
          application_code: string;
          is_active: boolean;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: { name: string; application_code: string; description?: string | null; is_active?: boolean; sort_order?: number };
        Update: { name?: string; description?: string | null; is_active?: boolean; sort_order?: number };
        Relationships: [];
      };
      business_establishments: {
        Row: BusinessWritable & {
          id: string;
          owner_id: string;
          business_reference_number: string;
          record_status: BusinessRecordStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<BusinessWritable> &
          Pick<
            BusinessWritable,
            | "registered_business_name"
            | "business_type"
            | "ownership_type"
            | "business_category"
            | "business_contact_number"
            | "barangay"
            | "zip_code"
            | "owner_full_name"
            | "owner_contact_number"
            | "nature_of_business"
            | "establishment_status"
          >;
        Update: Partial<BusinessWritable>;
        Relationships: [
          {
            foreignKeyName: "business_establishments_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      permit_applications: {
        Row: ApplicationWritable & {
          id: string;
          reference_number: string | null;
          applicant_id: string;
          application_status: DbApplicationStatus;
          submission_snapshot: SubmissionSnapshot | null;
          cancellation_reason: string | null;
          cancelled_by: string | null;
          submitted_at: string | null;
          cancelled_at: string | null;
          final_decision_by: string | null;
          final_decision_at: string | null;
          final_decision_remarks: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<ApplicationWritable> & Pick<ApplicationWritable, "business_id" | "permit_type_id">;
        Update: Partial<ApplicationWritable>;
        Relationships: [
          {
            foreignKeyName: "permit_applications_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "business_establishments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "permit_applications_permit_type_id_fkey";
            columns: ["permit_type_id"];
            isOneToOne: false;
            referencedRelation: "permit_types";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "permit_applications_applicant_id_fkey";
            columns: ["applicant_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      application_status_history: {
        Row: {
          id: string;
          application_id: string;
          previous_status: DbApplicationStatus | null;
          new_status: DbApplicationStatus;
          changed_by: string | null;
          remarks: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "application_status_history_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: false;
            referencedRelation: "permit_applications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "application_status_history_changed_by_fkey";
            columns: ["changed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      permit_requirements: {
        Row: RequirementWritable & {
          id: string;
          permit_type_id: string;
          conditions: Record<string, unknown>;
          created_by: string | null;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<RequirementWritable> & { permit_type_id: string; name: string };
        Update: Partial<RequirementWritable>;
        Relationships: [
          {
            foreignKeyName: "permit_requirements_permit_type_id_fkey";
            columns: ["permit_type_id"];
            isOneToOne: false;
            referencedRelation: "permit_types";
            referencedColumns: ["id"];
          },
        ];
      };
      application_documents: {
        Row: {
          id: string;
          application_id: string;
          requirement_id: string;
          applicant_id: string;
          original_filename: string;
          storage_path: string;
          mime_type: DocumentMimeType;
          file_size: number;
          submission_version: number;
          is_current: boolean;
          document_status: DocumentStatus;
          review_comment: string | null;
          last_reviewed_by: string | null;
          last_reviewed_at: string | null;
          uploaded_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "application_documents_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: false;
            referencedRelation: "permit_applications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "application_documents_requirement_id_fkey";
            columns: ["requirement_id"];
            isOneToOne: false;
            referencedRelation: "permit_requirements";
            referencedColumns: ["id"];
          },
        ];
      };
      document_review_history: {
        Row: {
          id: string;
          application_document_id: string;
          reviewed_by: string | null;
          previous_status: DocumentStatus;
          new_status: Exclude<DocumentStatus, "uploaded">;
          review_comment: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "document_review_history_application_document_id_fkey";
            columns: ["application_document_id"];
            isOneToOne: false;
            referencedRelation: "application_documents";
            referencedColumns: ["id"];
          },
        ];
      };
      document_verification_results: {
        Row: {
          id: string;
          application_document_id: string;
          attempt_number: number;
          processing_status: VerificationProcessingStatus;
          overall_result: VerificationOverallResult | null;
          detected_document_type: string | null;
          expected_document_type: string | null;
          classification_match: boolean | null;
          confidence_score: number | null;
          extracted_fields: StoredExtractedField[];
          findings: StoredFinding[];
          quality: Record<string, unknown>;
          summary: string | null;
          extraction_method: "pdf_text" | "ocr" | "pdf_text_and_ocr" | "none" | null;
          page_count: number | null;
          ai_provider: string | null;
          ai_model: string | null;
          error_code: string | null;
          error_message: string | null;
          requested_by: string | null;
          processed_by: string | null;
          processing_started_at: string | null;
          processed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "document_verification_results_application_document_id_fkey";
            columns: ["application_document_id"];
            isOneToOne: false;
            referencedRelation: "application_documents";
            referencedColumns: ["id"];
          },
        ];
      };
      document_extracted_text: {
        Row: {
          verification_result_id: string;
          pages: { page: number; text: string; source: "pdf_text" | "ocr" }[];
          character_count: number;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "document_extracted_text_verification_result_id_fkey";
            columns: ["verification_result_id"];
            isOneToOne: true;
            referencedRelation: "document_verification_results";
            referencedColumns: ["id"];
          },
        ];
      };
      knowledge_sources: {
        Row: {
          id: string;
          title: string;
          description: string | null;
          source_type: string;
          category: string;
          source_filename: string | null;
          storage_path: string | null;
          content_reference: string | null;
          raw_content: string | null;
          version: number;
          status: string;
          processing_error: string | null;
          chunk_count: number;
          embedding_model: string | null;
          created_by: string | null;
          approved_by: string | null;
          created_at: string;
          updated_at: string;
          published_at: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "knowledge_sources_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "knowledge_sources_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      knowledge_source_versions: {
        Row: {
          id: string;
          knowledge_source_id: string;
          version: number;
          title: string;
          description: string | null;
          source_type: string;
          category: string;
          source_filename: string | null;
          content_reference: string | null;
          status: string;
          chunk_count: number;
          changed_by: string | null;
          change_summary: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      knowledge_chunks: {
        Row: {
          id: string;
          knowledge_source_id: string;
          chunk_index: number;
          content: string;
          embedding: string | null;
          page_number: number | null;
          section_heading: string | null;
          metadata: Record<string, unknown>;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "knowledge_chunks_knowledge_source_id_fkey";
            columns: ["knowledge_source_id"];
            isOneToOne: false;
            referencedRelation: "knowledge_sources";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_conversations: {
        Row: {
          id: string;
          user_id: string;
          conversation_title: string;
          conversation_status: "active" | "archived";
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          conversation_title?: string;
          conversation_status?: "active" | "archived";
        };
        Update: {
          conversation_title?: string;
          conversation_status?: "active" | "archived";
        };
        Relationships: [];
      };
      ai_messages: {
        Row: {
          id: string;
          conversation_id: string;
          role: "user" | "assistant" | "system";
          content: string;
          message_metadata: Record<string, unknown>;
          created_at: string;
        };
        Insert: {
          conversation_id: string;
          role: "user" | "assistant" | "system";
          content: string;
          message_metadata?: Record<string, unknown>;
        };
        Update: never;
        Relationships: [];
      };
      ai_agent_runs: {
        Row: {
          id: string;
          user_id: string;
          conversation_id: string | null;
          run_status: "running" | "completed" | "failed" | "timed_out";
          provider: string;
          model: string;
          tool_calls_count: number;
          execution_metadata: Record<string, unknown>;
          started_at: string;
          completed_at: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "ai_agent_runs_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_agent_actions: {
        Row: {
          id: string;
          agent_run_id: string;
          tool_name: string;
          input_metadata: Record<string, unknown>;
          output_metadata: Record<string, unknown>;
          execution_status: "succeeded" | "failed" | "denied";
          error_message: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      ai_retrieval_logs: {
        Row: {
          id: string;
          conversation_id: string | null;
          message_id: string | null;
          retrieved_chunk_ids: string[];
          retrieval_metadata: Record<string, unknown>;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      routing_rules: {
        Row: {
          id: string;
          rule_name: string;
          description: string | null;
          permit_type_id: string;
          business_category: string | null;
          department_id: string;
          conditions: Record<string, unknown>;
          is_required: boolean;
          review_sequence: number;
          review_group: string;
          is_active: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "routing_rules_permit_type_id_fkey";
            columns: ["permit_type_id"];
            isOneToOne: false;
            referencedRelation: "permit_types";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "routing_rules_department_id_fkey";
            columns: ["department_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id"];
          },
        ];
      };
      application_department_assignments: {
        Row: {
          id: string;
          application_id: string;
          department_id: string;
          assigned_to: string | null;
          assigned_by: string | null;
          routing_rule_id: string | null;
          review_sequence: number;
          review_group: string;
          is_required: boolean;
          priority: AssignmentPriority;
          target_date: string | null;
          assignment_status: AssignmentStatus;
          assigned_at: string;
          completed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "application_department_assignments_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: false;
            referencedRelation: "permit_applications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "application_department_assignments_department_id_fkey";
            columns: ["department_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "application_department_assignments_assigned_to_fkey";
            columns: ["assigned_to"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      departmental_reviews: {
        Row: {
          id: string;
          assignment_id: string;
          reviewed_by: string;
          review_outcome: ReviewOutcome;
          findings: string;
          recommendations: string | null;
          internal_remarks: string | null;
          submitted_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "departmental_reviews_assignment_id_fkey";
            columns: ["assignment_id"];
            isOneToOne: false;
            referencedRelation: "application_department_assignments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "departmental_reviews_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      routing_history: {
        Row: {
          id: string;
          application_id: string;
          action: string;
          previous_assignment: Record<string, unknown> | null;
          new_assignment: Record<string, unknown> | null;
          performed_by: string | null;
          remarks: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "routing_history_performed_by_fkey";
            columns: ["performed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          id: string;
          recipient_user_id: string;
          application_id: string | null;
          notification_type:
            | "application_update"
            | "document_verification"
            | "review_assignment"
            | "action_required"
            | "deadline_reminder"
            | "account_security";
          category: "application_updates" | "review_assignments" | "action_required";
          title: string;
          message: string;
          action_url: string | null;
          dedupe_key: string | null;
          is_read: boolean;
          created_at: string;
          read_at: string | null;
        };
        Insert: never;
        Update: { is_read?: boolean; read_at?: string | null };
        Relationships: [
          {
            foreignKeyName: "notifications_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: false;
            referencedRelation: "permit_applications";
            referencedColumns: ["id"];
          },
        ];
      };
      notification_preferences: {
        Row: {
          id: string;
          user_id: string;
          application_status_updates: boolean;
          document_verification_updates: boolean;
          review_assignments: boolean;
          correction_requests: boolean;
          deadline_reminders: boolean;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      log_self_event: { Args: { p_action: string }; Returns: undefined };
      admin_set_user_role: { Args: { p_target: string; p_role: string }; Returns: undefined };
      admin_set_account_status: { Args: { p_target: string; p_status: string }; Returns: undefined };
      admin_assign_department: {
        Args: { p_profile: string; p_department: string; p_position?: string | null };
        Returns: undefined;
      };
      admin_remove_department_assignment: { Args: { p_member: string }; Returns: undefined };
      submit_permit_application: { Args: { p_application: string }; Returns: string };
      cancel_permit_application: { Args: { p_application: string; p_reason?: string | null }; Returns: undefined };
      set_business_record_status: { Args: { p_business: string; p_status: string }; Returns: undefined };
      register_application_document: {
        Args: { p_application: string; p_requirement: string; p_storage_path: string; p_original_filename: string };
        Returns: string;
      };
      review_application_document: { Args: { p_document: string; p_status: string; p_comment?: string | null }; Returns: undefined };
      document_upload_allowed: { Args: { p_application: string; p_requirement: string }; Returns: boolean };
      request_document_verification: { Args: { p_document: string }; Returns: string };
      start_document_verification: { Args: { p_verification: string }; Returns: undefined };
      complete_document_verification: { Args: { p_verification: string; p_result: unknown; p_pages: unknown }; Returns: undefined };
      fail_document_verification: { Args: { p_verification: string; p_error_code: string; p_error_message: string }; Returns: undefined };
      applicant_document_checks: {
        Args: { p_application: string };
        Returns: { application_document_id: string; processing_status: VerificationProcessingStatus }[];
      };
      create_knowledge_source: {
        Args: {
          p_title: string;
          p_description: string;
          p_source_type: string;
          p_category: string;
          p_source_filename?: string | null;
          p_storage_path?: string | null;
          p_content_reference?: string | null;
          p_raw_content?: string | null;
        };
        Returns: string;
      };
      update_knowledge_source: {
        Args: {
          p_source_id: string;
          p_title: string;
          p_description: string;
          p_category: string;
          p_content_reference?: string | null;
          p_raw_content?: string | null;
          p_source_filename?: string | null;
          p_storage_path?: string | null;
          p_bump_version?: boolean;
          p_change_summary?: string | null;
        };
        Returns: undefined;
      };
      start_knowledge_source_processing: { Args: { p_source_id: string }; Returns: undefined };
      save_knowledge_source_chunks: {
        Args: { p_source_id: string; p_chunks: unknown; p_embedding_model: string; p_extracted_text?: string | null };
        Returns: number;
      };
      fail_knowledge_source_processing: { Args: { p_source_id: string; p_error: string }; Returns: undefined };
      publish_knowledge_source: { Args: { p_source_id: string }; Returns: undefined };
      archive_knowledge_source: { Args: { p_source_id: string }; Returns: undefined };
      match_knowledge_chunks: {
        Args: {
          p_query_embedding: string;
          p_match_threshold?: number;
          p_match_count?: number;
          p_category?: string | null;
        };
        Returns: {
          chunk_id: string;
          knowledge_source_id: string;
          source_title: string;
          source_category: string;
          source_type: string;
          source_version: number;
          content_reference: string | null;
          chunk_index: number;
          content: string;
          page_number: number | null;
          section_heading: string | null;
          similarity: number;
        }[];
      };
      start_ai_agent_run: {
        Args: { p_conversation_id: string | null; p_provider: string; p_model: string; p_metadata?: unknown };
        Returns: string;
      };
      log_ai_agent_action: {
        Args: {
          p_run_id: string;
          p_tool_name: string;
          p_input: unknown;
          p_output: unknown;
          p_status: string;
          p_error?: string | null;
        };
        Returns: string;
      };
      complete_ai_agent_run: {
        Args: { p_run_id: string; p_status: string; p_metadata?: unknown };
        Returns: undefined;
      };
      log_ai_retrieval: {
        Args: {
          p_conversation_id: string | null;
          p_message_id: string | null;
          p_chunk_ids: string[];
          p_metadata?: unknown;
        };
        Returns: string;
      };
      admin_upsert_department: {
        Args: {
          p_id?: string | null;
          p_name: string;
          p_code: string;
          p_description?: string | null;
          p_contact_info?: string | null;
          p_is_external_agency?: boolean;
        };
        Returns: string;
      };
      admin_upsert_routing_rule: {
        Args: {
          p_id?: string | null;
          p_rule_name: string;
          p_description?: string | null;
          p_permit_type_id: string;
          p_business_category?: string | null;
          p_department_id: string;
          p_conditions?: unknown;
          p_is_required?: boolean;
          p_review_sequence?: number;
          p_review_group?: string;
          p_is_active?: boolean;
        };
        Returns: string;
      };
      bplo_assign_department: {
        Args: {
          p_application_id: string;
          p_department_id: string;
          p_assigned_to?: string | null;
          p_routing_rule_id?: string | null;
          p_review_sequence?: number;
          p_review_group?: string;
          p_is_required?: boolean;
          p_priority?: string;
          p_target_date?: string | null;
        };
        Returns: string;
      };
      bplo_remove_assignment: { Args: { p_assignment_id: string; p_remarks?: string | null }; Returns: undefined };
      reassign_department_reviewer: { Args: { p_assignment_id: string; p_reviewer_id: string | null }; Returns: undefined };
      department_start_review: { Args: { p_assignment_id: string }; Returns: undefined };
      department_submit_review: {
        Args: {
          p_assignment_id: string;
          p_outcome: string;
          p_findings: string;
          p_recommendations?: string | null;
          p_internal_remarks?: string | null;
        };
        Returns: string;
      };
      head_return_departmental_review: { Args: { p_assignment_id: string; p_remarks: string }; Returns: undefined };
      bplo_set_application_status: {
        Args: { p_application_id: string; p_status: string; p_remarks?: string | null };
        Returns: undefined;
      };
      mark_notification_read: { Args: { p_notification_id: string }; Returns: undefined };
      mark_all_notifications_read: { Args: Record<string, never>; Returns: number };
      upsert_notification_preferences: {
        Args: {
          p_application_status_updates: boolean;
          p_document_verification_updates: boolean;
          p_review_assignments: boolean;
          p_correction_requests: boolean;
          p_deadline_reminders: boolean;
        };
        Returns: undefined;
      };
      get_analytics_overview_counts: {
        Args: Record<string, never>;
        Returns: {
          total_applications: number;
          draft_applications: number;
          total_businesses: number;
          total_applicants: number;
        }[];
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
