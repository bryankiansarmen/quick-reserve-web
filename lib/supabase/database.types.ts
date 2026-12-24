
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "availability_slots": {
                  Row: {
                    "created_at": string,"end_time": string,"id": string,"is_booked": boolean,"listing_id": string,"local_date": string | null,"start_time": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"end_time": string,"id"?: string,"is_booked"?: boolean,"listing_id": string,"local_date"?: string | null,"start_time": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"end_time"?: string,"id"?: string,"is_booked"?: boolean,"listing_id"?: string,"local_date"?: string | null,"start_time"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "availability_slots_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "listings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "availability_slots_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "published_listings_with_rating"
      referencedColumns: ["id"]
    }
                  ]
                },"bookings": {
                  Row: {
                    "accepted_at": string | null,"amount_cents": number,"authorized_at": string | null,"buyer_id": string,"cancel_reason": string | null,"capture_method": string,"confirmed_at": string | null,"created_at": string,"hold_released_at": string | null,"id": string,"listing_id": string,"respond_by": string | null,"slot_id": string,"status": string,"stripe_payment_intent_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"amount_cents": number,"authorized_at"?: string | null,"buyer_id": string,"cancel_reason"?: string | null,"capture_method"?: string,"confirmed_at"?: string | null,"created_at"?: string,"hold_released_at"?: string | null,"id"?: string,"listing_id": string,"respond_by"?: string | null,"slot_id": string,"status"?: string,"stripe_payment_intent_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "accepted_at"?: string | null,"amount_cents"?: number,"authorized_at"?: string | null,"buyer_id"?: string,"cancel_reason"?: string | null,"capture_method"?: string,"confirmed_at"?: string | null,"created_at"?: string,"hold_released_at"?: string | null,"id"?: string,"listing_id"?: string,"respond_by"?: string | null,"slot_id"?: string,"status"?: string,"stripe_payment_intent_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bookings_buyer_id_fkey"
      columns: ["buyer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "listings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "published_listings_with_rating"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_slot_id_fkey"
      columns: ["slot_id"]
isOneToOne: false
      referencedRelation: "availability_slots"
      referencedColumns: ["id"]
    }
                  ]
                },"listings": {
                  Row: {
                    "booking_mode": string,"category": string,"created_at": string,"description": string | null,"id": string,"images": (string)[] | null,"lat": number | null,"lng": number | null,"location": string,"price_cents": number,"seller_id": string,"status": string,"time_zone": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_mode"?: string,"category": string,"created_at"?: string,"description"?: string | null,"id"?: string,"images"?: (string)[] | null,"lat"?: number | null,"lng"?: number | null,"location": string,"price_cents": number,"seller_id": string,"status"?: string,"time_zone"?: string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "booking_mode"?: string,"category"?: string,"created_at"?: string,"description"?: string | null,"id"?: string,"images"?: (string)[] | null,"lat"?: number | null,"lng"?: number | null,"location"?: string,"price_cents"?: number,"seller_id"?: string,"status"?: string,"time_zone"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "listings_seller_id_fkey"
      columns: ["seller_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_url": string | null,"bio": string | null,"created_at": string,"full_name": string,"id": string,"roles": (string)[],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"bio"?: string | null,"created_at"?: string,"full_name"?: string,"id": string,"roles"?: (string)[],"updated_at"?: string
                  }
                  Update: {
                    "avatar_url"?: string | null,"bio"?: string | null,"created_at"?: string,"full_name"?: string,"id"?: string,"roles"?: (string)[],"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"reviews": {
                  Row: {
                    "booking_id": string,"comment": string | null,"created_at": string,"id": string,"rating": number,"reviewer_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id": string,"comment"?: string | null,"created_at"?: string,"id"?: string,"rating": number,"reviewer_id": string
                  }
                  Update: {
                    "booking_id"?: string,"comment"?: string | null,"created_at"?: string,"id"?: string,"rating"?: number,"reviewer_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reviews_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: true
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_reviewer_id_fkey"
      columns: ["reviewer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "published_listings_with_rating": {
                  Row: {
                    "avg_rating": number,"booking_mode": string,"category": string,"created_at": string,"description": string | null,"id": string,"images": (string)[] | null,"lat": number | null,"lng": number | null,"location": string,"price_cents": number,"review_count": number | null,"seller_id": string,"status": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                           "avg_rating"?: never,"booking_mode"?: string | null,"category"?: string | null,"created_at"?: string | null,"description"?: string | null,"id"?: string | null,"images"?: (string)[] | null,"lat"?: number | null,"lng"?: number | null,"location"?: string | null,"price_cents"?: number | null,"review_count"?: never,"seller_id"?: string | null,"status"?: string | null,"title"?: string | null,"updated_at"?: string | null
                         }
                        Update: {
                           "avg_rating"?: never,"booking_mode"?: string | null,"category"?: string | null,"created_at"?: string | null,"description"?: string | null,"id"?: string | null,"images"?: (string)[] | null,"lat"?: number | null,"lng"?: number | null,"location"?: string | null,"price_cents"?: number | null,"review_count"?: never,"seller_id"?: string | null,"status"?: string | null,"title"?: string | null,"updated_at"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "listings_seller_id_fkey"
      columns: ["seller_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "accept_booking":
{ Args: { "p_booking_id": string }; Returns: Json
                           },
"authorize_booking":
{ Args: { "p_capture_before": string,"p_payment_intent_id": string }; Returns: Json
                           },
"booked_listing_ids":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"booked_slot_ids":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"cancel_booking":
{ Args: { "p_booking_id": string,"p_expected_status"?: string }; Returns: Json
                           },
"confirm_booking":
{ Args: { "p_payment_intent_id": string }; Returns: Json
                           },
"decline_booking":
{ Args: { "p_booking_id": string }; Returns: Json
                           },
"lock_request_for_seller":
{ Args: { "p_booking_id": string }; Returns: {
              "accepted_at": string | null,
"amount_cents": number,
"authorized_at": string | null,
"buyer_id": string,
"cancel_reason": string | null,
"capture_method": string,
"confirmed_at": string | null,
"created_at": string,
"hold_released_at": string | null,
"id": string,
"listing_id": string,
"respond_by": string | null,
"slot_id": string,
"status": string,
"stripe_payment_intent_id": string | null,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "bookings"
        isOneToOne: true
        isSetofReturn: false
      } },
"release_booking":
{ Args: { "p_payment_intent_id": string }; Returns: Json
                           },
"run_booking_lifecycle":
{ Args: Record<PropertyKey, never>; Returns: Json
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
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
