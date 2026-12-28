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
    PostgrestVersion: "17.2"
  }
  ops: {
    Tables: {
      accounts: {
        Row: {
          cancel_at_period_end: boolean
          created_at: string
          current_period_end: string | null
          has_billing: boolean
          id: string
          owner_id: string
          plan: string
          price_lookup_key: string | null
          subscription_started_at: string | null
          subscription_status: string | null
          updated_at: string
        }
        ComputedFields: never
        // Written by service_role only (the billing webhook); members read these columns (Stripe ids are
        // not granted to authenticated; the owner's own come from my_account).
        Insert: { owner_id: string }
        Update: { plan?: string }
        Relationships: []
      }
      withdrawals: {
        Row: {
          account_id: string | null
          billing_interval: string | null
          completed_at: string | null
          created_at: string
          currency: string | null
          email: string
          id: string
          name: string
          plan: string
          received_at: string
          refund_amount: number | null
          status: string
          stripe_refund_id: string | null
          stripe_subscription_id: string
          subscription_started_at: string | null
        }
        ComputedFields: never
        // Written by the billing edge function (service role); the account owner reads their own.
        Insert: never
        Update: never
        Relationships: []
      }
      invites: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          project_id: string
          revoked_at: string | null
        }
        ComputedFields: never
        // Created by the team edge function (service role); owners read, never write.
        Insert: never
        Update: never
        Relationships: []
      }
      notification_preferences: {
        Row: {
          feedback: boolean
          project_id: string
          replies: boolean
          updated_at: string
          usage: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          feedback?: boolean
          project_id: string
          replies?: boolean
          updated_at?: string
          usage?: boolean
          user_id: string
        }
        Update: {
          feedback?: boolean
          replies?: boolean
          updated_at?: string
          usage?: boolean
        }
        Relationships: []
      }
      installs: {
        Row: {
          app_version: string
          build: number | null
          first_seen_at: string
          install_id: string
          install_source: string | null
          last_seen_at: string
          locale: string | null
          os_version: string | null
          platform: string
          project_id: string
          push_token: string | null
          push_token_type: string | null
          region: string | null
          sessions: number
          traits: NonNullable<Json>
          update_outcome: string | null
          update_rule: string | null
          update_target: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          app_version: string
          build?: number | null
          first_seen_at?: string
          install_id: string
          install_source?: string | null
          last_seen_at?: string
          locale?: string | null
          os_version?: string | null
          platform: string
          project_id: string
          push_token?: string | null
          push_token_type?: string | null
          region?: string | null
          sessions?: number
          traits?: NonNullable<Json>
          update_outcome?: string | null
          update_rule?: string | null
          update_target?: string | null
          user_id?: string | null
        }
        Update: {
          app_version?: string
          build?: number | null
          first_seen_at?: string
          install_id?: string
          install_source?: string | null
          last_seen_at?: string
          locale?: string | null
          os_version?: string | null
          platform?: string
          project_id?: string
          push_token?: string | null
          push_token_type?: string | null
          region?: string | null
          sessions?: number
          traits?: NonNullable<Json>
          update_outcome?: string | null
          update_rule?: string | null
          update_target?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "installs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      manifest_history: {
        Row: {
          id: number
          manifest: NonNullable<Json>
          project_id: string
          published_at: string
          published_by: string | null
          revision: number
        }
        ComputedFields: never
        Insert: {
          id?: never
          manifest: NonNullable<Json>
          project_id: string
          published_at?: string
          published_by?: string | null
          revision: number
        }
        Update: {
          id?: never
          manifest?: NonNullable<Json>
          project_id?: string
          published_at?: string
          published_by?: string | null
          revision?: number
        }
        Relationships: [
          {
            foreignKeyName: "manifest_history_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      manifests: {
        Row: {
          manifest: NonNullable<Json>
          project_id: string
          revision: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          manifest: NonNullable<Json>
          project_id: string
          revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          manifest?: NonNullable<Json>
          project_id?: string
          revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "manifests_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      members: {
        Row: {
          created_at: string
          project_id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          project_id: string
          role?: string
          user_id: string
        }
        Update: {
          created_at?: string
          project_id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "members_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          author: string
          author_user: string | null
          body: string
          created_at: string
          id: string
          project_id: string
          report_id: string
        }
        ComputedFields: never
        Insert: {
          author: string
          author_user?: string | null
          body: string
          created_at?: string
          id?: string
          project_id: string
          report_id: string
        }
        Update: {
          author?: string
          author_user?: string | null
          body?: string
          created_at?: string
          id?: string
          project_id?: string
          report_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_project_id_report_id_fkey"
            columns: ["project_id", "report_id"]
            isOneToOne: false
            referencedRelation: "reports"
            referencedColumns: ["project_id", "id"]
          },
        ]
      }
      projects: {
        Row: {
          account_id: string | null
          created_at: string
          id: string
          name: string
          public_key: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          created_at?: string
          id?: string
          name: string
          public_key?: string
          slug: string
        }
        Update: {
          account_id?: string | null
          created_at?: string
          id?: string
          name?: string
          public_key?: string
          slug?: string
        }
        Relationships: []
      }
      push_sends: {
        Row: {
          audience: Json
          capped: number
          claimed: number
          created_at: string
          created_by: string | null
          error: string | null
          failed: number
          finished_at: string | null
          id: string
          invalid: number
          kind: string
          matched: number
          message: Json
          platform: string
          project_id: string
          sent: number
          status: string
          via: string
        }
        ComputedFields: never
        Insert: never
        Update: never
        Relationships: []
      }
      push_settings: {
        Row: {
          auto_below_minimum_days: number | null
          auto_new_version_days: number | null
          project_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: never
        Update: never
        Relationships: []
      }
      reports: {
        Row: {
          attachments: NonNullable<Json>
          context: NonNullable<Json>
          created_at: string
          device: NonNullable<Json>
          email: string | null
          id: string
          install_id: string | null
          kind: string
          message: string
          project_id: string
          status: string
          thread_token: string
          update_state: Json | null
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          context?: NonNullable<Json>
          created_at?: string
          device?: NonNullable<Json>
          email?: string | null
          id: string
          install_id?: string | null
          kind: string
          message: string
          project_id: string
          status?: string
          thread_token?: string
          update_state?: Json | null
        }
        Update: {
          attachments?: NonNullable<Json>
          context?: NonNullable<Json>
          created_at?: string
          device?: NonNullable<Json>
          email?: string | null
          id?: string
          install_id?: string | null
          kind?: string
          message?: string
          project_id?: string
          status?: string
          thread_token?: string
          update_state?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "reports_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      account_usage: {
        Args: { p_account: string }
        Returns: { active_installs: number; apps: number; extra_members: number }[]
      }
      account_install_state: {
        Args: { p_account: string }
        Returns: { installs_counted: number; installs_over_since: string | null; installs_capped: boolean }[]
      }
      my_account: {
        Args: never
        Returns: Database["ops"]["Tables"]["accounts"]["Row"]
      }
      admin_overview: {
        Args: never
        Returns: {
          active_1d: number
          active_30d: number
          active_7d: number
          created_at: string
          identified: number
          installs: number
          last_check_in: string | null
          last_report: string | null
          manifest_published: string | null
          manifest_revision: number | null
          members: number
          name: string
          outdated_recommended: number
          outdated_required: number
          project_id: string
          reports: number
          reports_7d: number
          reports_new: number
          slug: string
          with_push: number
        }[]
      }
      admin_users: {
        Args: never
        Returns: {
          created_at: string
          email: string
          is_admin: boolean
          last_sign_in_at: string | null
          projects: string[]
          user_id: string
        }[]
      }
      is_admin: { Args: never; Returns: boolean }
      push_overview: { Args: { p_project: string }; Returns: Json }
      push_audience_count: { Args: { p_project: string; p_audience: Json; p_via?: string }; Returns: Json }
      push_save_settings: { Args: { p_project: string; p_new_version_days: number | null; p_below_minimum_days: number | null }; Returns: undefined }
      push_remove_provider: { Args: { p_project: string; p_provider: string }; Returns: undefined }
      is_owner: { Args: { p_project: string }; Returns: boolean }
      invite_preview: {
        Args: { p_token: string }
        Returns: { email: string; email_matches: boolean; expires_at: string; project_name: string; project_slug: string; state: string }[]
      }
      accept_invite: { Args: { p_token: string }; Returns: string }
      revoke_invite: { Args: { p_invite: string }; Returns: undefined }
      remove_member: { Args: { p_project: string; p_user: string }; Returns: undefined }
      project_members: {
        Args: { p_project: string }
        Returns: { created_at: string; email: string; role: string; user_id: string }[]
      }
      create_app: {
        Args: { p_manifest?: Json; p_name: string; p_slug: string }
        Returns: {
          created_at: string
          id: string
          name: string
          public_key: string
          slug: string
        }
        SetofOptions: {
          from: "*"
          to: "projects"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_project: {
        Args: { p_name: string; p_slug: string }
        Returns: {
          created_at: string
          id: string
          name: string
          public_key: string
          slug: string
        }
        SetofOptions: {
          from: "*"
          to: "projects"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      daily_active: {
        Args: { p_days?: number; p_project: string }
        Returns: {
          app_version: string
          day: string
          installs: number
          platform: string
        }[]
      }
      is_member: { Args: { p_project: string }; Returns: boolean }
      is_member_folder: { Args: { p_folder: string }; Returns: boolean }
      publish_manifest: {
        Args: {
          p_expected_revision: number
          p_manifest: Json
          p_project: string
        }
        Returns: number
      }
      slug_available: { Args: { p_slug: string }; Returns: boolean }
      reply: {
        Args: { p_body: string; p_project: string; p_report: string }
        Returns: undefined
      }
      version_breakdown: {
        Args: { p_days?: number; p_project: string }
        Returns: {
          app_version: string
          identified: number
          installs: number
          last_seen_at: string
          platform: string
          recommended: number
          required: number
          with_push: number
        }[]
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
  ops: {
    Enums: {},
  },
} as const
