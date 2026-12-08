export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      asset_views: {
        Row: {
          asset_id: string
          created_at: string
          deleted_at: string | null
          id: string
          image: string | null
          prompt: string
          user_id: string
          view: string
        }
        Insert: {
          asset_id: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          image?: string | null
          prompt?: string
          user_id?: string
          view: string
        }
        Update: {
          asset_id?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          image?: string | null
          prompt?: string
          user_id?: string
          view?: string
        }
        Relationships: [
          {
            foreignKeyName: "asset_views_asset_id_user_id_fkey"
            columns: ["asset_id", "user_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      assets: {
        Row: {
          created_at: string
          deleted_at: string | null
          description: string
          description_i18n: Json
          id: string
          kind: string
          name: string
          name_i18n: Json
          project_id: string | null
          prompt: string
          seed_key: string | null
          still_status: string
          used_in_shots: number[]
          user_id: string
          voice_id: string | null
          voice_name: string | null
          voice_preview_url: string | null
          voice_provider: string | null
          voice_source: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          description?: string
          description_i18n?: Json
          id?: string
          kind: string
          name: string
          name_i18n?: Json
          project_id?: string | null
          prompt?: string
          seed_key?: string | null
          still_status?: string
          used_in_shots?: number[]
          user_id?: string
          voice_id?: string | null
          voice_name?: string | null
          voice_preview_url?: string | null
          voice_provider?: string | null
          voice_source?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          description?: string
          description_i18n?: Json
          id?: string
          kind?: string
          name?: string
          name_i18n?: Json
          project_id?: string | null
          prompt?: string
          seed_key?: string | null
          still_status?: string
          used_in_shots?: number[]
          user_id?: string
          voice_id?: string | null
          voice_name?: string | null
          voice_preview_url?: string | null
          voice_provider?: string | null
          voice_source?: string
        }
        Relationships: [
          {
            foreignKeyName: "assets_project_id_user_id_fkey"
            columns: ["project_id", "user_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      bible_rules: {
        Row: {
          applies_to: Json
          category: string
          category_i18n: Json
          check_text: string
          created_at: string
          id: string
          name: string
          name_i18n: Json
          project_id: string
          prompt_text: string
          seed_key: string | null
          severity: string
          status: string
          user_id: string
        }
        Insert: {
          applies_to?: Json
          category: string
          category_i18n?: Json
          check_text: string
          created_at?: string
          id?: string
          name: string
          name_i18n?: Json
          project_id: string
          prompt_text: string
          seed_key?: string | null
          severity: string
          status?: string
          user_id?: string
        }
        Update: {
          applies_to?: Json
          category?: string
          category_i18n?: Json
          check_text?: string
          created_at?: string
          id?: string
          name?: string
          name_i18n?: Json
          project_id?: string
          prompt_text?: string
          seed_key?: string | null
          severity?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bible_rules_project_id_user_id_fkey"
            columns: ["project_id", "user_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      buzzy_connections: {
        Row: {
          client_id: string
          encrypted_tokens: string
          expires_at: string
          refresh_lock: string | null
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          client_id: string
          encrypted_tokens: string
          expires_at: string
          refresh_lock?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          client_id?: string
          encrypted_tokens?: string
          expires_at?: string
          refresh_lock?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      buzzy_oauth_states: {
        Row: {
          client_id: string
          encrypted_verifier: string
          expires_at: string
          redirect_uri: string
          state_hash: string
          user_id: string
        }
        Insert: {
          client_id: string
          encrypted_verifier: string
          expires_at: string
          redirect_uri: string
          state_hash: string
          user_id: string
        }
        Update: {
          client_id?: string
          encrypted_verifier?: string
          expires_at?: string
          redirect_uri?: string
          state_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      buzzy_relay_calls: {
        Row: {
          created_at: string
          expected_input: Json
          expires_at: string
          id: string
          response: Json | null
          session_ciphertext: string | null
          status: string
          token_hash: string
          tool: string
          user_id: string
        }
        Insert: {
          created_at?: string
          expected_input: Json
          expires_at?: string
          id?: string
          response?: Json | null
          session_ciphertext?: string | null
          status?: string
          token_hash: string
          tool: string
          user_id: string
        }
        Update: {
          created_at?: string
          expected_input?: Json
          expires_at?: string
          id?: string
          response?: Json | null
          session_ciphertext?: string | null
          status?: string
          token_hash?: string
          tool?: string
          user_id?: string
        }
        Relationships: []
      }
      credit_ledger: {
        Row: {
          amount: number
          attempt: number
          created_at: string
          id: string
          job_id: string
          project_id: string
          status: string
          user_id: string
        }
        Insert: {
          amount: number
          attempt: number
          created_at?: string
          id?: string
          job_id: string
          project_id: string
          status: string
          user_id: string
        }
        Update: {
          amount?: number
          attempt?: number
          created_at?: string
          id?: string
          job_id?: string
          project_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_ledger_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "production_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_ledger_project_id_user_id_fkey"
            columns: ["project_id", "user_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      elevenlabs_connections: {
        Row: {
          key_ciphertext: string
          key_hint: string
          updated_at: string
          user_id: string
        }
        Insert: {
          key_ciphertext: string
          key_hint: string
          updated_at?: string
          user_id: string
        }
        Update: {
          key_ciphertext?: string
          key_hint?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      elevenlabs_library_requests: {
        Row: {
          cost: number
          created_at: string
          id: number
          user_id: string
        }
        Insert: {
          cost: number
          created_at?: string
          id?: never
          user_id: string
        }
        Update: {
          cost?: number
          created_at?: string
          id?: never
          user_id?: string
        }
        Relationships: []
      }
      media_exports: {
        Row: {
          created_at: string
          edl_path: string | null
          error: string | null
          file_path: string | null
          id: string
          kind: string
          project_id: string
          status: string
          user_id: string
          workflow_id: string | null
        }
        Insert: {
          created_at?: string
          edl_path?: string | null
          error?: string | null
          file_path?: string | null
          id?: string
          kind: string
          project_id: string
          status?: string
          user_id: string
          workflow_id?: string | null
        }
        Update: {
          created_at?: string
          edl_path?: string | null
          error?: string | null
          file_path?: string | null
          id?: string
          kind?: string
          project_id?: string
          status?: string
          user_id?: string
          workflow_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "media_exports_project_id_user_id_fkey"
            columns: ["project_id", "user_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      model_catalog: {
        Row: {
          id: string
          kind: string
          name: string
          raw: Json
          spec: Json
          synced_at: string
          user_id: string
        }
        Insert: {
          id: string
          kind: string
          name: string
          raw: Json
          spec: Json
          synced_at?: string
          user_id: string
        }
        Update: {
          id?: string
          kind?: string
          name?: string
          raw?: Json
          spec?: Json
          synced_at?: string
          user_id?: string
        }
        Relationships: []
      }
      model_prices: {
        Row: {
          credits: number
          model: string
          per: string
          resolution: string
          updated_at: string
          user_id: string
        }
        Insert: {
          credits: number
          model: string
          per: string
          resolution: string
          updated_at?: string
          user_id: string
        }
        Update: {
          credits?: number
          model?: string
          per?: string
          resolution?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      music_tracks: {
        Row: {
          archived_at: string | null
          byte_size: number
          content_type: string
          created_at: string
          duration: number | null
          file_path: string
          id: string
          name: string
          project_id: string
          status: string
          user_id: string
        }
        Insert: {
          archived_at?: string | null
          byte_size: number
          content_type: string
          created_at?: string
          duration?: number | null
          file_path: string
          id?: string
          name: string
          project_id: string
          status?: string
          user_id: string
        }
        Update: {
          archived_at?: string | null
          byte_size?: number
          content_type?: string
          created_at?: string
          duration?: number | null
          file_path?: string
          id?: string
          name?: string
          project_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "music_tracks_project_id_user_id_fkey"
            columns: ["project_id", "user_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      narration_lines: {
        Row: {
          created_at: string
          id: string
          position: number
          project_id: string
          shot_from: number
          shot_to: number
          speaker_asset_id: string | null
          text: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          position: number
          project_id: string
          shot_from: number
          shot_to: number
          speaker_asset_id?: string | null
          text: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          position?: number
          project_id?: string
          shot_from?: number
          shot_to?: number
          speaker_asset_id?: string | null
          text?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "narration_lines_project_id_user_id_fkey"
            columns: ["project_id", "user_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "narration_lines_speaker_asset_id_user_id_fkey"
            columns: ["speaker_asset_id", "user_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      production_jobs: {
        Row: {
          asset_view_id: string | null
          attempt: number
          audio_paths: Json
          block_id: string | null
          buzzy_task_id: string | null
          character_count: number | null
          created_at: string
          credits: number
          error: string | null
          id: string
          kind: string
          max_attempts: number
          model: string
          narration_line_id: string | null
          order_id: string | null
          order_picture: string | null
          parameters: Json
          project_id: string
          prompt: string
          provider_status: number | null
          quote_expires_at: string
          settled_at: string | null
          references_json: Json
          shot_id: string | null
          status: string
          user_id: string
          voice_source: string
          workflow_id: string | null
        }
        Insert: {
          asset_view_id?: string | null
          attempt?: number
          audio_paths?: Json
          block_id?: string | null
          buzzy_task_id?: string | null
          character_count?: number | null
          created_at?: string
          credits: number
          error?: string | null
          id?: string
          kind: string
          max_attempts?: number
          model: string
          narration_line_id?: string | null
          order_id?: string | null
          order_picture?: string | null
          parameters: Json
          project_id: string
          prompt: string
          provider_status?: number | null
          quote_expires_at?: string
          settled_at?: string | null
          references_json?: Json
          shot_id?: string | null
          status?: string
          user_id: string
          voice_source?: string
          workflow_id?: string | null
        }
        Update: {
          asset_view_id?: string | null
          attempt?: number
          audio_paths?: Json
          block_id?: string | null
          buzzy_task_id?: string | null
          character_count?: number | null
          created_at?: string
          credits?: number
          error?: string | null
          id?: string
          kind?: string
          max_attempts?: number
          model?: string
          narration_line_id?: string | null
          order_id?: string | null
          order_picture?: string | null
          parameters?: Json
          project_id?: string
          prompt?: string
          provider_status?: number | null
          quote_expires_at?: string
          settled_at?: string | null
          references_json?: Json
          shot_id?: string | null
          status?: string
          user_id?: string
          voice_source?: string
          workflow_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "production_jobs_asset_view_id_user_id_fkey"
            columns: ["asset_view_id", "user_id"]
            isOneToOne: false
            referencedRelation: "asset_views"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "production_jobs_block_id_user_id_fkey"
            columns: ["block_id", "user_id"]
            isOneToOne: false
            referencedRelation: "video_blocks"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "production_jobs_narration_line_id_user_id_fkey"
            columns: ["narration_line_id", "user_id"]
            isOneToOne: false
            referencedRelation: "narration_lines"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "production_jobs_project_id_user_id_fkey"
            columns: ["project_id", "user_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "production_jobs_shot_id_user_id_fkey"
            columns: ["shot_id", "user_id"]
            isOneToOne: false
            referencedRelation: "shots"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      project_assets: {
        Row: {
          asset_id: string
          project_id: string
          user_id: string
        }
        Insert: {
          asset_id: string
          project_id: string
          user_id?: string
        }
        Update: {
          asset_id?: string
          project_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_assets_asset_id_user_id_fkey"
            columns: ["asset_id", "user_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "project_assets_project_id_user_id_fkey"
            columns: ["project_id", "user_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      projects: {
        Row: {
          archived_at: string | null
          aspect_ratio: string
          created_at: string
          id: string
          language: string
          monthly_credit_limit: number
          target_length: number
          title: string
          user_id: string
        }
        Insert: {
          archived_at?: string | null
          aspect_ratio?: string
          created_at?: string
          id?: string
          language?: string
          monthly_credit_limit?: number
          target_length?: number
          title: string
          user_id?: string
        }
        Update: {
          archived_at?: string | null
          aspect_ratio?: string
          created_at?: string
          id?: string
          language?: string
          monthly_credit_limit?: number
          target_length?: number
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      prompt_versions: {
        Row: {
          created_at: string
          id: string
          name: string
          placeholders: string[]
          slug: string
          stage: number | null
          text: string
          user_id: string
          version: number
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          placeholders?: string[]
          slug: string
          stage?: number | null
          text: string
          user_id?: string
          version: number
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          placeholders?: string[]
          slug?: string
          stage?: number | null
          text?: string
          user_id?: string
          version?: number
        }
        Relationships: []
      }
      rule_proposals: {
        Row: {
          accepted_rule_id: string | null
          applies_to: Json
          category: string
          category_i18n: Json
          check_text: string
          created_at: string
          id: string
          name: string
          name_i18n: Json
          project_id: string
          prompt_text: string
          severity: string
          source_index: number | null
          source_run_id: string | null
          source_stage: number | null
          status: string
          user_id: string
        }
        Insert: {
          accepted_rule_id?: string | null
          applies_to?: Json
          category: string
          category_i18n?: Json
          check_text: string
          created_at?: string
          id?: string
          name: string
          name_i18n?: Json
          project_id: string
          prompt_text: string
          severity: string
          source_index?: number | null
          source_run_id?: string | null
          source_stage?: number | null
          status?: string
          user_id?: string
        }
        Update: {
          accepted_rule_id?: string | null
          applies_to?: Json
          category?: string
          category_i18n?: Json
          check_text?: string
          created_at?: string
          id?: string
          name?: string
          name_i18n?: Json
          project_id?: string
          prompt_text?: string
          severity?: string
          source_index?: number | null
          source_run_id?: string | null
          source_stage?: number | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "proposal_run_owner"
            columns: ["source_run_id", "user_id"]
            isOneToOne: false
            referencedRelation: "stage_runs"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "rule_proposals_accepted_rule_id_fkey"
            columns: ["accepted_rule_id"]
            isOneToOne: false
            referencedRelation: "bible_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rule_proposals_project_id_user_id_fkey"
            columns: ["project_id", "user_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      shot_references: {
        Row: {
          asset_view_id: string | null
          id: string
          original_label: string
          position: number
          shot_id: string
          user_id: string
        }
        Insert: {
          asset_view_id?: string | null
          id?: string
          original_label: string
          position: number
          shot_id: string
          user_id?: string
        }
        Update: {
          asset_view_id?: string | null
          id?: string
          original_label?: string
          position?: number
          shot_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shot_references_asset_view_id_user_id_fkey"
            columns: ["asset_view_id", "user_id"]
            isOneToOne: false
            referencedRelation: "asset_views"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "shot_references_shot_id_user_id_fkey"
            columns: ["shot_id", "user_id"]
            isOneToOne: false
            referencedRelation: "shots"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      shots: {
        Row: {
          act: number
          action: string
          actName: string
          actSub: string
          angle: string
          archived_at: string | null
          attach: string
          clip_review_state: string | null
          clipStatus: string
          created_at: string
          desc: string
          dur: number
          id: string
          image_model: string
          move: string
          needs_recheck: boolean
          no: number
          notes: string
          project_id: string
          prompt: string
          purpose: string
          review_revision: number
          size: string
          speaker_asset_id: string | null
          stillStatus: string
          user_id: string
          video_model: string | null
          vo: string | null
        }
        Insert: {
          act: number
          action: string
          actName: string
          actSub: string
          angle: string
          archived_at?: string | null
          attach: string
          clip_review_state?: string | null
          clipStatus?: string
          created_at?: string
          desc: string
          dur: number
          id?: string
          image_model?: string
          move: string
          needs_recheck?: boolean
          no: number
          notes?: string
          project_id: string
          prompt: string
          purpose: string
          review_revision?: number
          size: string
          speaker_asset_id?: string | null
          stillStatus?: string
          user_id?: string
          video_model?: string | null
          vo?: string | null
        }
        Update: {
          act?: number
          action?: string
          actName?: string
          actSub?: string
          angle?: string
          archived_at?: string | null
          attach?: string
          clip_review_state?: string | null
          clipStatus?: string
          created_at?: string
          desc?: string
          dur?: number
          id?: string
          image_model?: string
          move?: string
          needs_recheck?: boolean
          no?: number
          notes?: string
          project_id?: string
          prompt?: string
          purpose?: string
          review_revision?: number
          size?: string
          speaker_asset_id?: string | null
          stillStatus?: string
          user_id?: string
          video_model?: string | null
          vo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shots_project_id_user_id_fkey"
            columns: ["project_id", "user_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "shots_speaker_asset_id_user_id_fkey"
            columns: ["speaker_asset_id", "user_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      cut_events: {
        Row: {
          created_at: string
          data: Json
          kind: string
          seq: number
          session_id: string
          step: string
          t: number
          user_id: string
        }
        Insert: {
          created_at?: string
          data?: Json
          kind: string
          seq: number
          session_id: string
          step: string
          t: number
          user_id: string
        }
        Update: {
          created_at?: string
          data?: Json
          kind?: string
          seq?: number
          session_id?: string
          step?: string
          t?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cut_events_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "cut_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      cut_sessions: {
        Row: {
          archived_at: string | null
          event_count: number
          finished_at: string | null
          id: string
          last_at: string
          project_id: string
          started_at: string
          status: string
          title: string
          user_id: string
          variant_id: string | null
        }
        Insert: {
          archived_at?: string | null
          event_count?: number
          finished_at?: string | null
          id?: string
          last_at?: string
          project_id: string
          started_at?: string
          status?: string
          title: string
          user_id: string
          variant_id?: string | null
        }
        Update: {
          archived_at?: string | null
          event_count?: number
          finished_at?: string | null
          id?: string
          last_at?: string
          project_id?: string
          started_at?: string
          status?: string
          title?: string
          user_id?: string
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cut_sessions_project_id_user_id_fkey"
            columns: ["project_id", "user_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "cut_sessions_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variants"
            referencedColumns: ["id"]
          },
        ]
      }
      brand_profiles: {
        Row: { user_id: string; profile: Json; minds: string[]; updated_at: string }
        Insert: { user_id: string; profile?: Json; minds?: string[]; updated_at?: string }
        Update: { user_id?: string; profile?: Json; minds?: string[]; updated_at?: string }
        Relationships: []
      }
      knowledge_items: {
        Row: { id: string; user_id: string; title: string; category: string; body: string; source: string; archived_at: string | null; created_at: string }
        Insert: { id?: string; user_id: string; title: string; category?: string; body: string; source?: string; archived_at?: string | null; created_at?: string }
        Update: { id?: string; user_id?: string; title?: string; category?: string; body?: string; source?: string; archived_at?: string | null; created_at?: string }
        Relationships: []
      }
      inspirations: {
        Row: {
          analysis: Json | null
          archived_at: string | null
          category: string
          created_at: string
          duration: number
          frames: number
          id: string
          input_tokens: number | null
          language: string
          liked: string
          model: string | null
          output_tokens: number | null
          project_id: string
          sheet_paths: string[]
          status: string
          title: string
          user_id: string
          voice: string
        }
        Insert: {
          analysis?: Json | null
          archived_at?: string | null
          category?: string
          created_at?: string
          duration: number
          frames: number
          id?: string
          input_tokens?: number | null
          language?: string
          liked?: string
          model?: string | null
          output_tokens?: number | null
          project_id: string
          sheet_paths?: string[]
          status?: string
          title: string
          user_id: string
          voice?: string
        }
        Update: {
          analysis?: Json | null
          archived_at?: string | null
          category?: string
          created_at?: string
          duration?: number
          frames?: number
          id?: string
          input_tokens?: number | null
          language?: string
          liked?: string
          model?: string | null
          output_tokens?: number | null
          project_id?: string
          sheet_paths?: string[]
          status?: string
          title?: string
          user_id?: string
          voice?: string
        }
        Relationships: [
          {
            foreignKeyName: "inspirations_project_id_user_id_fkey"
            columns: ["project_id", "user_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      source_clips: {
        Row: {
          archived_at: string | null
          byte_size: number
          content_type: string
          created_at: string
          duration: number
          file_path: string
          folder: string
          height: number
          id: string
          name: string
          project_id: string
          status: string
          thumbnail_path: string | null
          user_id: string
          width: number
        }
        Insert: {
          archived_at?: string | null
          byte_size: number
          content_type: string
          created_at?: string
          duration: number
          file_path: string
          folder?: string
          height: number
          id?: string
          name: string
          project_id: string
          status?: string
          thumbnail_path?: string | null
          user_id: string
          width: number
        }
        Update: {
          archived_at?: string | null
          byte_size?: number
          content_type?: string
          created_at?: string
          duration?: number
          file_path?: string
          folder?: string
          height?: number
          id?: string
          name?: string
          project_id?: string
          status?: string
          thumbnail_path?: string | null
          user_id?: string
          width?: number
        }
        Relationships: [
          {
            foreignKeyName: "source_clips_project_id_user_id_fkey"
            columns: ["project_id", "user_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      stage_runs: {
        Row: {
          approved_at: string | null
          created_at: string
          error: string | null
          id: string
          input: Json
          model: string
          output: Json | null
          parent_run_ids: string[]
          project_id: string
          prompt_version_id: string
          raw_text: string
          stage: number
          status: string
          usage: Json | null
          user_id: string
        }
        Insert: {
          approved_at?: string | null
          created_at?: string
          error?: string | null
          id?: string
          input: Json
          model: string
          output?: Json | null
          parent_run_ids?: string[]
          project_id: string
          prompt_version_id: string
          raw_text?: string
          stage: number
          status?: string
          usage?: Json | null
          user_id?: string
        }
        Update: {
          approved_at?: string | null
          created_at?: string
          error?: string | null
          id?: string
          input?: Json
          model?: string
          output?: Json | null
          parent_run_ids?: string[]
          project_id?: string
          prompt_version_id?: string
          raw_text?: string
          stage?: number
          status?: string
          usage?: Json | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stage_runs_project_id_user_id_fkey"
            columns: ["project_id", "user_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "stage_runs_prompt_version_id_user_id_fkey"
            columns: ["prompt_version_id", "user_id"]
            isOneToOne: false
            referencedRelation: "prompt_versions"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      supervisor_runs: {
        Row: {
          completed_at: string | null
          created_at: string
          details: Json | null
          error: string | null
          id: string
          result: Json | null
          status: string
          try_id: string
          user_id: string
          workflow_id: string | null
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          details?: Json | null
          error?: string | null
          id?: string
          result?: Json | null
          status?: string
          try_id: string
          user_id: string
          workflow_id?: string | null
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          details?: Json | null
          error?: string | null
          id?: string
          result?: Json | null
          status?: string
          try_id?: string
          user_id?: string
          workflow_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supervisor_runs_try_id_fkey"
            columns: ["try_id"]
            isOneToOne: false
            referencedRelation: "tries"
            referencedColumns: ["id"]
          },
        ]
      }
      tries: {
        Row: {
          actual_credits: number | null
          asset_id: string | null
          asset_view_id: string | null
          block_id: string | null
          check_details: Json | null
          check_status: string
          created_at: string
          credits_used: number
          decision: string | null
          file_path: string
          id: string
          job_attempt: number | null
          job_id: string | null
          kind: string
          narration_line_id: string | null
          order_id: string | null
          prompt_used: string
          shot_id: string | null
          source: string
          supervisor_result: Json | null
          thumbnail_path: string | null
          user_id: string
        }
        Insert: {
          actual_credits?: number | null
          asset_id?: string | null
          asset_view_id?: string | null
          block_id?: string | null
          check_details?: Json | null
          check_status?: string
          created_at?: string
          credits_used?: number
          decision?: string | null
          file_path: string
          id?: string
          job_attempt?: number | null
          job_id?: string | null
          kind: string
          narration_line_id?: string | null
          order_id?: string | null
          prompt_used?: string
          shot_id?: string | null
          source: string
          supervisor_result?: Json | null
          thumbnail_path?: string | null
          user_id?: string
        }
        Update: {
          actual_credits?: number | null
          asset_id?: string | null
          asset_view_id?: string | null
          block_id?: string | null
          check_details?: Json | null
          check_status?: string
          created_at?: string
          credits_used?: number
          decision?: string | null
          file_path?: string
          id?: string
          job_attempt?: number | null
          job_id?: string | null
          kind?: string
          narration_line_id?: string | null
          order_id?: string | null
          prompt_used?: string
          shot_id?: string | null
          source?: string
          supervisor_result?: Json | null
          thumbnail_path?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tries_asset_id_user_id_fkey"
            columns: ["asset_id", "user_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "tries_asset_view_id_asset_id_user_id_fkey"
            columns: ["asset_view_id", "asset_id", "user_id"]
            isOneToOne: false
            referencedRelation: "asset_views"
            referencedColumns: ["id", "asset_id", "user_id"]
          },
          {
            foreignKeyName: "tries_block_owner"
            columns: ["block_id", "user_id"]
            isOneToOne: false
            referencedRelation: "video_blocks"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "tries_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "production_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tries_narration_line_id_user_id_fkey"
            columns: ["narration_line_id", "user_id"]
            isOneToOne: false
            referencedRelation: "narration_lines"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "tries_shot_id_user_id_fkey"
            columns: ["shot_id", "user_id"]
            isOneToOne: false
            referencedRelation: "shots"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      upload_intents: {
        Row: {
          asset_view_id: string | null
          block_id: string | null
          byte_size: number
          content_type: string
          created_at: string
          expires_at: string
          id: string
          kind: string
          path: string
          shot_id: string | null
          try_id: string | null
          user_id: string
        }
        Insert: {
          asset_view_id?: string | null
          block_id?: string | null
          byte_size: number
          content_type: string
          created_at?: string
          expires_at?: string
          id?: string
          kind: string
          path: string
          shot_id?: string | null
          try_id?: string | null
          user_id?: string
        }
        Update: {
          asset_view_id?: string | null
          block_id?: string | null
          byte_size?: number
          content_type?: string
          created_at?: string
          expires_at?: string
          id?: string
          kind?: string
          path?: string
          shot_id?: string | null
          try_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "upload_intents_asset_view_id_fkey"
            columns: ["asset_view_id"]
            isOneToOne: false
            referencedRelation: "asset_views"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "upload_intents_block_id_user_id_fkey"
            columns: ["block_id", "user_id"]
            isOneToOne: false
            referencedRelation: "video_blocks"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "upload_intents_shot_id_user_id_fkey"
            columns: ["shot_id", "user_id"]
            isOneToOne: false
            referencedRelation: "shots"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "upload_intents_try_id_fkey"
            columns: ["try_id"]
            isOneToOne: false
            referencedRelation: "tries"
            referencedColumns: ["id"]
          },
        ]
      }
      user_preferences: {
        Row: {
          active_project_id: string | null
          user_id: string
        }
        Insert: {
          active_project_id?: string | null
          user_id: string
        }
        Update: {
          active_project_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_preferences_active_project_id_user_id_fkey"
            columns: ["active_project_id", "user_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      video_blocks: {
        Row: {
          archived_at: string | null
          created_at: string
          cut_plan: Json
          generation_duration: number | null
          id: string
          model: string | null
          position: number
          project_id: string
          prompt: string
          prompt_form: string
          quality: string
          reference_paths: Json
          resolution: string | null
          shot_from: number
          shot_to: number
          status: string
          strategy: string
          user_id: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          cut_plan?: Json
          generation_duration?: number | null
          id?: string
          model?: string | null
          position: number
          project_id: string
          prompt?: string
          prompt_form?: string
          quality?: string
          reference_paths?: Json
          resolution?: string | null
          shot_from: number
          shot_to: number
          status?: string
          strategy?: string
          user_id?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          cut_plan?: Json
          generation_duration?: number | null
          id?: string
          model?: string | null
          position?: number
          project_id?: string
          prompt?: string
          prompt_form?: string
          quality?: string
          reference_paths?: Json
          resolution?: string | null
          shot_from?: number
          shot_to?: number
          status?: string
          strategy?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "video_blocks_project_id_user_id_fkey"
            columns: ["project_id", "user_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      voice_takes: {
        Row: {
          archived_at: string | null
          byte_size: number
          created_at: string
          file_path: string
          folder: string
          id: string
          model: string
          project_id: string
          text: string
          user_id: string
          voice_id: string
          voice_name: string
        }
        Insert: {
          archived_at?: string | null
          byte_size: number
          created_at?: string
          file_path: string
          folder?: string
          id?: string
          model: string
          project_id: string
          text: string
          user_id: string
          voice_id: string
          voice_name: string
        }
        Update: {
          archived_at?: string | null
          byte_size?: number
          created_at?: string
          file_path?: string
          folder?: string
          id?: string
          model?: string
          project_id?: string
          text?: string
          user_id?: string
          voice_id?: string
          voice_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "voice_takes_project_id_user_id_fkey"
            columns: ["project_id", "user_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      variants: {
        Row: {
          archived_at: string | null
          byte_size: number
          content_type: string
          created_at: string
          duration: number
          file_path: string
          fix_note: string | null
          fixed_note: string | null
          format: string
          height: number
          hook: string
          id: string
          music_id: string | null
          music_label: string
          plan: Json
          posted: Json
          project_id: string
          replaces: string | null
          source: string
          status: string
          subtitles: string
          thumbnail_path: string | null
          title: string
          updated_at: string
          user_id: string
          width: number
        }
        Insert: {
          archived_at?: string | null
          byte_size: number
          content_type: string
          created_at?: string
          duration: number
          file_path: string
          fix_note?: string | null
          fixed_note?: string | null
          format: string
          height: number
          hook?: string
          id?: string
          music_id?: string | null
          music_label?: string
          plan?: Json
          posted?: Json
          project_id: string
          replaces?: string | null
          source: string
          status?: string
          subtitles?: string
          thumbnail_path?: string | null
          title: string
          updated_at?: string
          user_id: string
          width: number
        }
        Update: {
          archived_at?: string | null
          byte_size?: number
          content_type?: string
          created_at?: string
          duration?: number
          file_path?: string
          fix_note?: string | null
          fixed_note?: string | null
          format?: string
          height?: number
          hook?: string
          id?: string
          music_id?: string | null
          music_label?: string
          plan?: Json
          posted?: Json
          project_id?: string
          replaces?: string | null
          source?: string
          status?: string
          subtitles?: string
          thumbnail_path?: string | null
          title?: string
          updated_at?: string
          user_id?: string
          width?: number
        }
        Relationships: [
          {
            foreignKeyName: "variants_music_id_fkey"
            columns: ["music_id"]
            isOneToOne: false
            referencedRelation: "music_tracks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "variants_project_id_user_id_fkey"
            columns: ["project_id", "user_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "variants_replaces_fkey"
            columns: ["replaces"]
            isOneToOne: false
            referencedRelation: "variants"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_rule_proposal: {
        Args: { p_id: string }
        Returns: {
          applies_to: Json
          category: string
          category_i18n: Json
          check_text: string
          created_at: string
          id: string
          name: string
          name_i18n: Json
          project_id: string
          prompt_text: string
          seed_key: string | null
          severity: string
          status: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "bible_rules"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      approve_stage: {
        Args: { p_id: string }
        Returns: {
          approved_at: string | null
          created_at: string
          error: string | null
          id: string
          input: Json
          model: string
          output: Json | null
          parent_run_ids: string[]
          project_id: string
          prompt_version_id: string
          raw_text: string
          stage: number
          status: string
          usage: Json | null
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "stage_runs"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      complete_upload: {
        Args: { p_id: string; p_thumbnail?: string; p_user: string }
        Returns: {
          actual_credits: number | null
          asset_id: string | null
          asset_view_id: string | null
          block_id: string | null
          check_details: Json | null
          check_status: string
          created_at: string
          credits_used: number
          decision: string | null
          file_path: string
          id: string
          job_attempt: number | null
          job_id: string | null
          kind: string
          narration_line_id: string | null
          prompt_used: string
          shot_id: string | null
          source: string
          supervisor_result: Json | null
          thumbnail_path: string | null
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "tries"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      consume_voice_library: {
        Args: { p_cost: number; p_user: string }
        Returns: boolean
      }
      decide_try: {
        Args: { p_decision: string; p_try: string }
        Returns: {
          actual_credits: number | null
          asset_id: string | null
          asset_view_id: string | null
          block_id: string | null
          check_details: Json | null
          check_status: string
          created_at: string
          credits_used: number
          decision: string | null
          file_path: string
          id: string
          job_attempt: number | null
          job_id: string | null
          kind: string
          narration_line_id: string | null
          prompt_used: string
          shot_id: string | null
          source: string
          supervisor_result: Json | null
          thumbnail_path: string | null
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "tries"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      edit_blocks: {
        Args: {
          p_cut?: number
          p_ids: string[]
          p_operation: string
          p_project: string
        }
        Returns: undefined
      }
      finish_supervisor: {
        Args: { p_details: Json; p_result: Json; p_run: string }
        Returns: undefined
      }
      new_prompt_version: {
        Args: {
          p_name: string
          p_placeholders: string[]
          p_slug: string
          p_stage: number
          p_text: string
        }
        Returns: {
          created_at: string
          id: string
          name: string
          placeholders: string[]
          slug: string
          stage: number | null
          text: string
          user_id: string
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "prompt_versions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      record_manual_image: {
        Args: {
          p_asset_view_id?: string
          p_path: string
          p_prompt?: string
          p_shot_id?: string
        }
        Returns: {
          actual_credits: number | null
          asset_id: string | null
          asset_view_id: string | null
          block_id: string | null
          check_details: Json | null
          check_status: string
          created_at: string
          credits_used: number
          decision: string | null
          file_path: string
          id: string
          job_attempt: number | null
          job_id: string | null
          kind: string
          narration_line_id: string | null
          prompt_used: string
          shot_id: string | null
          source: string
          supervisor_result: Json | null
          thumbnail_path: string | null
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "tries"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reopen_stage: {
        Args: { p_id: string }
        Returns: {
          approved_at: string | null
          created_at: string
          error: string | null
          id: string
          input: Json
          model: string
          output: Json | null
          parent_run_ids: string[]
          project_id: string
          prompt_version_id: string
          raw_text: string
          stage: number
          status: string
          usage: Json | null
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "stage_runs"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reserve_job: {
        Args: { p_attempt: number; p_job: string; p_user: string }
        Returns: {
          asset_view_id: string | null
          attempt: number
          audio_paths: Json
          block_id: string | null
          buzzy_task_id: string | null
          character_count: number | null
          created_at: string
          credits: number
          error: string | null
          id: string
          kind: string
          max_attempts: number
          model: string
          narration_line_id: string | null
          parameters: Json
          project_id: string
          prompt: string
          provider_status: number | null
          quote_expires_at: string
          references_json: Json
          shot_id: string | null
          status: string
          user_id: string
          voice_source: string
          workflow_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "production_jobs"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      rule_matches_shot: {
        Args: { scope: Json; shot: string }
        Returns: boolean
      }
      save_narration: {
        Args: { p_lines: Json; p_project: string }
        Returns: {
          created_at: string
          id: string
          position: number
          project_id: string
          shot_from: number
          shot_to: number
          speaker_asset_id: string | null
          text: string
          updated_at: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "narration_lines"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      set_view_from_try: {
        Args: { p_try: string; p_view: string }
        Returns: {
          asset_id: string
          created_at: string
          deleted_at: string | null
          id: string
          image: string | null
          prompt: string
          user_id: string
          view: string
        }
        SetofOptions: {
          from: "*"
          to: "asset_views"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
