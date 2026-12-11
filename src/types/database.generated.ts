export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {

  "public": {
          Tables: {
            "calendar_event_exceptions": {
                  Row: {
                    "event_id": string,"household_id": string,"id": string,"original_start": string,"override_event_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "event_id": string,"household_id": string,"id"?: string,"original_start": string,"override_event_id"?: string | null
                  }
                  Update: {
                    "event_id"?: string,"household_id"?: string,"id"?: string,"original_start"?: string,"override_event_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "calendar_event_exceptions_override_fk"
      columns: ["household_id","override_event_id"]
isOneToOne: false
      referencedRelation: "calendar_events"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "calendar_event_exceptions_series_fk"
      columns: ["household_id","event_id"]
isOneToOne: false
      referencedRelation: "calendar_events"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"calendar_event_members": {
                  Row: {
                    "event_id": string,"household_id": string,"id": string,"member_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "event_id": string,"household_id": string,"id"?: string,"member_id": string
                  }
                  Update: {
                    "event_id"?: string,"household_id"?: string,"id"?: string,"member_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "calendar_event_members_household_id_event_id_fkey"
      columns: ["household_id","event_id"]
isOneToOne: false
      referencedRelation: "calendar_events"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "calendar_event_members_household_id_member_id_fkey"
      columns: ["household_id","member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"calendar_event_reminders": {
                  Row: {
                    "event_id": string,"household_id": string,"id": string,"offset_minutes": number
                  }
                  ComputedFields: never
                  Insert: {
                    "event_id": string,"household_id": string,"id"?: string,"offset_minutes": number
                  }
                  Update: {
                    "event_id"?: string,"household_id"?: string,"id"?: string,"offset_minutes"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "calendar_event_reminders_household_id_event_id_fkey"
      columns: ["household_id","event_id"]
isOneToOne: false
      referencedRelation: "calendar_events"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"calendar_events": {
                  Row: {
                    "all_day": boolean,"color": string | null,"created_at": string,"created_by": string | null,"description": string | null,"end_at": string | null,"end_date": string | null,"end_wall": string,"household_id": string,"id": string,"location": string | null,"recurrence_rule": string | null,"recurrence_stop": string | null,"start_at": string | null,"start_date": string | null,"start_wall": string,"time_zone": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "all_day": boolean,"color"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"end_at"?: string | null,"end_date"?: never,"end_wall": string,"household_id": string,"id": string,"location"?: string | null,"recurrence_rule"?: string | null,"recurrence_stop"?: string | null,"start_at"?: string | null,"start_date"?: never,"start_wall": string,"time_zone": string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "all_day"?: boolean,"color"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"end_at"?: string | null,"end_date"?: never,"end_wall"?: string,"household_id"?: string,"id"?: string,"location"?: string | null,"recurrence_rule"?: string | null,"recurrence_stop"?: string | null,"start_at"?: string | null,"start_date"?: never,"start_wall"?: string,"time_zone"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "calendar_events_household_id_created_by_fkey"
      columns: ["household_id","created_by"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "calendar_events_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"devices": {
                  Row: {
                    "active_member_id": string | null,"default_member_id": string | null,"household_id": string,"id": string,"name": string,"profile_behavior": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active_member_id"?: string | null,"default_member_id"?: string | null,"household_id": string,"id": string,"name": string,"profile_behavior"?: string
                  }
                  Update: {
                    "active_member_id"?: string | null,"default_member_id"?: string | null,"household_id"?: string,"id"?: string,"name"?: string,"profile_behavior"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "devices_household_id_active_member_id_fkey"
      columns: ["household_id","active_member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "devices_household_id_default_member_id_fkey"
      columns: ["household_id","default_member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "devices_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"household_members": {
                  Row: {
                    "active": boolean,"allow_profile_switch": boolean,"display_color": string,"display_name": string,"enable_availability": boolean,"enable_checkins": boolean,"enable_emotions": boolean,"enable_rocking_chair": boolean,"enable_stickers": boolean,"household_id": string,"id": string,"member_type": string,"rocking_chair_minutes": number | null,"show_on_dashboard": boolean,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"allow_profile_switch"?: boolean,"display_color": string,"display_name": string,"enable_availability"?: boolean,"enable_checkins"?: boolean,"enable_emotions"?: boolean,"enable_rocking_chair"?: boolean,"enable_stickers"?: boolean,"household_id": string,"id"?: string,"member_type": string,"rocking_chair_minutes"?: number | null,"show_on_dashboard"?: boolean,"sort_order"?: number
                  }
                  Update: {
                    "active"?: boolean,"allow_profile_switch"?: boolean,"display_color"?: string,"display_name"?: string,"enable_availability"?: boolean,"enable_checkins"?: boolean,"enable_emotions"?: boolean,"enable_rocking_chair"?: boolean,"enable_stickers"?: boolean,"household_id"?: string,"id"?: string,"member_type"?: string,"rocking_chair_minutes"?: number | null,"show_on_dashboard"?: boolean,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "household_members_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"households": {
                  Row: {
                    "created_at": string,"event_color": string,"id": string,"name": string,"setup_step": number,"time_zone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_color"?: string,"id"?: string,"name": string,"setup_step"?: number,"time_zone": string
                  }
                  Update: {
                    "created_at"?: string,"event_color"?: string,"id"?: string,"name"?: string,"setup_step"?: number,"time_zone"?: string
                  }
                  Relationships: [

                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "advance_household_setup":
{ Args: { "p_household_id": string,"p_step": number }; Returns: undefined
                           },
"delete_calendar_event":
{ Args: { "p_event_id": string,"p_household_id": string,"p_occurrence"?: string,"p_scope": string }; Returns: undefined
                           },
"initialize_household":
{ Args: { "p_event_color": string,"p_name": string,"p_time_zone": string }; Returns: string
                           },
"save_calendar_event":
{ Args: { "p_created_by"?: string,"p_data": Json,"p_event_id"?: string,"p_household_id": string,"p_new_id": string,"p_occurrence"?: string,"p_scope": string }; Returns: string
                           },
"save_device":
{ Args: { "p_active_member_id"?: string,"p_behavior": string,"p_default_member_id"?: string,"p_household_id": string,"p_id": string,"p_name": string }; Returns: undefined
                           },
"save_household_details":
{ Args: { "p_event_color": string,"p_household_id": string,"p_name": string,"p_time_zone": string }; Returns: undefined
                           },
"save_household_members":
{ Args: { "p_household_id": string,"p_members": Json }; Returns: undefined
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {

          }
        }
} as const
