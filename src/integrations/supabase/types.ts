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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      admin_activity: {
        Row: {
          action: string
          admin_email: string
          admin_id: string
          created_at: string
          detail: string
          id: string
          target_id: string | null
          target_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          admin_email: string
          admin_id: string
          created_at?: string
          detail?: string
          id?: string
          target_id?: string | null
          target_name?: string
        }
        Update: {
          action?: string
          admin_email?: string
          admin_id?: string
          created_at?: string
          detail?: string
          id?: string
          target_id?: string | null
          target_name?: string
        }
        Relationships: []
      }
      bookings: {
        Row: {
          attendance: string | null
          booking_code: string | null
          class_session_id: string | null
          client_ref: string | null
          confirmation_token: string
          created_at: string
          customer_email: string
          customer_name: string
          customer_package_id: string | null
          customer_phone: string | null
          drop_in_paid: boolean
          duration_minutes: number
          id: string
          image_url: string | null
          location_address: string | null
          location_id: string | null
          location_name: string | null
          notes: string | null
          reminder_confirmed_at: string | null
          reminder_sent_at: string | null
          review_request_sent_at: string | null
          service_id: string | null
          staff_id: string | null
          staff_name: string | null
          starts_at: string
          status: Database["public"]["Enums"]["booking_status"]
          updated_at: string
          user_id: string
          visit_id: string | null
          whatsapp_consent: boolean
        }
        ComputedFields: never
        Insert: {
          attendance?: string | null
          booking_code?: string | null
          class_session_id?: string | null
          client_ref?: string | null
          confirmation_token?: string
          created_at?: string
          customer_email: string
          customer_name: string
          customer_package_id?: string | null
          customer_phone?: string | null
          drop_in_paid?: boolean
          duration_minutes?: number
          id?: string
          image_url?: string | null
          location_address?: string | null
          location_id?: string | null
          location_name?: string | null
          notes?: string | null
          reminder_confirmed_at?: string | null
          reminder_sent_at?: string | null
          review_request_sent_at?: string | null
          service_id?: string | null
          staff_id?: string | null
          staff_name?: string | null
          starts_at: string
          status?: Database["public"]["Enums"]["booking_status"]
          updated_at?: string
          user_id: string
          visit_id?: string | null
          whatsapp_consent?: boolean
        }
        Update: {
          attendance?: string | null
          booking_code?: string | null
          class_session_id?: string | null
          client_ref?: string | null
          confirmation_token?: string
          created_at?: string
          customer_email?: string
          customer_name?: string
          customer_package_id?: string | null
          customer_phone?: string | null
          drop_in_paid?: boolean
          duration_minutes?: number
          id?: string
          image_url?: string | null
          location_address?: string | null
          location_id?: string | null
          location_name?: string | null
          notes?: string | null
          reminder_confirmed_at?: string | null
          reminder_sent_at?: string | null
          review_request_sent_at?: string | null
          service_id?: string | null
          staff_id?: string | null
          staff_name?: string | null
          starts_at?: string
          status?: Database["public"]["Enums"]["booking_status"]
          updated_at?: string
          user_id?: string
          visit_id?: string | null
          whatsapp_consent?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "bookings_class_session_id_fkey"
            columns: ["class_session_id"]
            isOneToOne: false
            referencedRelation: "class_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_client_ref_fkey"
            columns: ["client_ref"]
            isOneToOne: false
            referencedRelation: "imported_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_customer_package_id_fkey"
            columns: ["customer_package_id"]
            isOneToOne: false
            referencedRelation: "customer_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      class_sessions: {
        Row: {
          capacity: number
          class_type: string | null
          created_at: string
          description: string | null
          duration_minutes: number
          id: string
          instructor_id: string | null
          kind: string
          location_id: string | null
          name: string
          price_cents: number
          recurrence_group: string | null
          room_id: string | null
          starts_at: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          capacity: number
          class_type?: string | null
          created_at?: string
          description?: string | null
          duration_minutes: number
          id?: string
          instructor_id?: string | null
          kind?: string
          location_id?: string | null
          name: string
          price_cents?: number
          recurrence_group?: string | null
          room_id?: string | null
          starts_at: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          capacity?: number
          class_type?: string | null
          created_at?: string
          description?: string | null
          duration_minutes?: number
          id?: string
          instructor_id?: string | null
          kind?: string
          location_id?: string | null
          name?: string
          price_cents?: number
          recurrence_group?: string | null
          room_id?: string | null
          starts_at?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_sessions_instructor_id_fkey"
            columns: ["instructor_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_sessions_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_sessions_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "studio_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      client_seq_counters: {
        Row: {
          last_seq: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_seq?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          last_seq?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      customer_packages: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          name: string
          package_id: string | null
          price_cents: number
          purchased_at: string
          sessions_remaining: number | null
          sessions_total: number | null
          status: string
          updated_at: string
          user_id: string
          visit_value_cents: number | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          name: string
          package_id?: string | null
          price_cents?: number
          purchased_at?: string
          sessions_remaining?: number | null
          sessions_total?: number | null
          status?: string
          updated_at?: string
          user_id: string
          visit_value_cents?: number | null
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          name?: string
          package_id?: string | null
          price_cents?: number
          purchased_at?: string
          sessions_remaining?: number | null
          sessions_total?: number | null
          status?: string
          updated_at?: string
          user_id?: string
          visit_value_cents?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_packages_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "imported_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_packages_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "studio_packages"
            referencedColumns: ["id"]
          },
        ]
      }
      email_send_log: {
        Row: {
          business_id: string | null
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          business_id?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          business_id?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      employees: {
        Row: {
          created_at: string
          email: string | null
          has_own_schedule: boolean
          id: string
          image_url: string | null
          invite_pending: boolean
          is_active: boolean
          member_id: string | null
          name: string
          updated_at: string
          user_id: string
          working_hours: Json | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          has_own_schedule?: boolean
          id?: string
          image_url?: string | null
          invite_pending?: boolean
          is_active?: boolean
          member_id?: string | null
          name: string
          updated_at?: string
          user_id: string
          working_hours?: Json | null
        }
        Update: {
          created_at?: string
          email?: string | null
          has_own_schedule?: boolean
          id?: string
          image_url?: string | null
          invite_pending?: boolean
          is_active?: boolean
          member_id?: string | null
          name?: string
          updated_at?: string
          user_id?: string
          working_hours?: Json | null
        }
        Relationships: []
      }
      imported_clients: {
        Row: {
          client_code: string | null
          client_seq: number | null
          created_at: string
          email: string | null
          id: string
          name: string
          name_key: string | null
          notes: string | null
          phone: string | null
          phone_digits: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          client_code?: string | null
          client_seq?: number | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          name_key?: never
          notes?: string | null
          phone?: string | null
          phone_digits?: never
          updated_at?: string
          user_id: string
        }
        Update: {
          client_code?: string | null
          client_seq?: number | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          name_key?: never
          notes?: string | null
          phone?: string | null
          phone_digits?: never
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      lead_forms: {
        Row: {
          ask_meeting_time: boolean
          ask_phone: boolean
          created_at: string
          intro: string
          notify_emails: string[]
          owner_id: string
          page_mode: string
          questions: NonNullable<Json>
          submit_label: string
          success_message: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ask_meeting_time?: boolean
          ask_phone?: boolean
          created_at?: string
          intro?: string
          notify_emails?: string[]
          owner_id: string
          page_mode?: string
          questions?: NonNullable<Json>
          submit_label?: string
          success_message?: string
          title?: string
          updated_at?: string
        }
        Update: {
          ask_meeting_time?: boolean
          ask_phone?: boolean
          created_at?: string
          intro?: string
          notify_emails?: string[]
          owner_id?: string
          page_mode?: string
          questions?: NonNullable<Json>
          submit_label?: string
          success_message?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_forms_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_submissions: {
        Row: {
          answers: NonNullable<Json>
          booking_id: string | null
          created_at: string
          email: string
          id: string
          name: string
          owner_id: string
          phone: string | null
          preferred_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          booking_id?: string | null
          created_at?: string
          email: string
          id?: string
          name: string
          owner_id: string
          phone?: string | null
          preferred_at?: string | null
          status?: string
        }
        Update: {
          answers?: NonNullable<Json>
          booking_id?: string | null
          created_at?: string
          email?: string
          id?: string
          name?: string
          owner_id?: string
          phone?: string | null
          preferred_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_submissions_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_submissions_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      locations: {
        Row: {
          address: string | null
          created_at: string
          id: string
          maps_url: string | null
          name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          created_at?: string
          id?: string
          maps_url?: string | null
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          address?: string | null
          created_at?: string
          id?: string
          maps_url?: string | null
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          approval_status: string
          booking_template: string
          booking_theme: string
          brand_color: string | null
          business_module: string
          business_name: string | null
          created_at: string
          currency: string
          email: string
          email_branding_enabled: boolean
          features: NonNullable<Json>
          full_name: string | null
          google_maps_url: string | null
          google_place_id: string | null
          google_review_url: string | null
          id: string
          is_active: boolean
          lead_form_enabled: boolean
          location_address: string | null
          logo_url: string | null
          reminder_hours_before: number
          review_request_enabled: boolean
          show_booking_codes: boolean
          slot_capacity: number
          slot_interval_minutes: number
          slug: string | null
          studio_rules: NonNullable<Json>
          timezone: string | null
          updated_at: string
          working_hours: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          approval_status?: string
          booking_template?: string
          booking_theme?: string
          brand_color?: string | null
          business_module?: string
          business_name?: string | null
          created_at?: string
          currency?: string
          email: string
          email_branding_enabled?: boolean
          features?: NonNullable<Json>
          full_name?: string | null
          google_maps_url?: string | null
          google_place_id?: string | null
          google_review_url?: string | null
          id: string
          is_active?: boolean
          lead_form_enabled?: boolean
          location_address?: string | null
          logo_url?: string | null
          reminder_hours_before?: number
          review_request_enabled?: boolean
          show_booking_codes?: boolean
          slot_capacity?: number
          slot_interval_minutes?: number
          slug?: string | null
          studio_rules?: NonNullable<Json>
          timezone?: string | null
          updated_at?: string
          working_hours?: NonNullable<Json>
        }
        Update: {
          approval_status?: string
          booking_template?: string
          booking_theme?: string
          brand_color?: string | null
          business_module?: string
          business_name?: string | null
          created_at?: string
          currency?: string
          email?: string
          email_branding_enabled?: boolean
          features?: NonNullable<Json>
          full_name?: string | null
          google_maps_url?: string | null
          google_place_id?: string | null
          google_review_url?: string | null
          id?: string
          is_active?: boolean
          lead_form_enabled?: boolean
          location_address?: string | null
          logo_url?: string | null
          reminder_hours_before?: number
          review_request_enabled?: boolean
          show_booking_codes?: boolean
          slot_capacity?: number
          slot_interval_minutes?: number
          slug?: string | null
          studio_rules?: NonNullable<Json>
          timezone?: string | null
          updated_at?: string
          working_hours?: NonNullable<Json>
        }
        Relationships: []
      }
      reminder_scheduler_credentials: {
        Row: {
          id: boolean
          secret: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          secret?: string
        }
        Update: {
          id?: boolean
          secret?: string
        }
        Relationships: []
      }
      service_categories: {
        Row: {
          created_at: string
          description: string | null
          id: string
          location_ids: string[]
          location_sort: NonNullable<Json>
          name: string
          sort_order: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          location_ids?: string[]
          location_sort?: NonNullable<Json>
          name: string
          sort_order?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          location_ids?: string[]
          location_sort?: NonNullable<Json>
          name?: string
          sort_order?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      services: {
        Row: {
          category_id: string | null
          created_at: string
          description: string | null
          duration_minutes: number
          has_duration: boolean
          has_schedule: boolean
          has_time: boolean
          id: string
          is_active: boolean
          location_id: string | null
          locations: NonNullable<Json>
          name: string
          price_cents: number
          slot_capacity: number | null
          slot_interval_minutes: number | null
          staff_members: NonNullable<Json>
          updated_at: string
          user_id: string
          working_hours: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          created_at?: string
          description?: string | null
          duration_minutes?: number
          has_duration?: boolean
          has_schedule?: boolean
          has_time?: boolean
          id?: string
          is_active?: boolean
          location_id?: string | null
          locations?: NonNullable<Json>
          name: string
          price_cents?: number
          slot_capacity?: number | null
          slot_interval_minutes?: number | null
          staff_members?: NonNullable<Json>
          updated_at?: string
          user_id: string
          working_hours?: NonNullable<Json>
        }
        Update: {
          category_id?: string | null
          created_at?: string
          description?: string | null
          duration_minutes?: number
          has_duration?: boolean
          has_schedule?: boolean
          has_time?: boolean
          id?: string
          is_active?: boolean
          location_id?: string | null
          locations?: NonNullable<Json>
          name?: string
          price_cents?: number
          slot_capacity?: number | null
          slot_interval_minutes?: number | null
          staff_members?: NonNullable<Json>
          updated_at?: string
          user_id?: string
          working_hours?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "services_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "service_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "services_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      session_ledger: {
        Row: {
          booking_id: string | null
          client_id: string | null
          created_at: string
          created_by: string | null
          customer_package_id: string
          delta: number
          id: string
          note: string | null
          reason: string
          reversed_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          booking_id?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          customer_package_id: string
          delta: number
          id?: string
          note?: string | null
          reason: string
          reversed_at?: string | null
          user_id: string
        }
        Update: {
          booking_id?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          customer_package_id?: string
          delta?: number
          id?: string
          note?: string | null
          reason?: string
          reversed_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_ledger_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_ledger_customer_package_id_fkey"
            columns: ["customer_package_id"]
            isOneToOne: false
            referencedRelation: "customer_packages"
            referencedColumns: ["id"]
          },
        ]
      }
      studio_customer_links: {
        Row: {
          created_at: string
          email: string
          expires_at: string
          id: string
          token_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          expires_at: string
          id?: string
          token_hash: string
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          token_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      studio_packages: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          price_cents: number
          sessions_count: number | null
          sort_order: number
          updated_at: string
          user_id: string
          visit_value_cents: number | null
          validity_days: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          price_cents?: number
          sessions_count?: number | null
          sort_order?: number
          updated_at?: string
          user_id: string
          visit_value_cents?: number | null
          validity_days?: number | null
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          price_cents?: number
          sessions_count?: number | null
          sort_order?: number
          updated_at?: string
          user_id?: string
          visit_value_cents?: number | null
          validity_days?: number | null
        }
        Relationships: []
      }
      studio_pay_rates: {
        Row: {
          created_at: string
          employee_id: string
          id: string
          pay_type: string
          pay_value: number
          starts_on: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          id?: string
          pay_type: string
          pay_value?: number
          starts_on: string
          user_id: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          id?: string
          pay_type?: string
          pay_value?: number
          starts_on?: string
          user_id?: string
        }
        Relationships: []
      }
      studio_payouts: {
        Row: {
          amount_cents: number
          classes: number
          created_by: string | null
          employee_id: string
          id: string
          month: string
          paid_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          classes: number
          created_by?: string | null
          employee_id: string
          id?: string
          month: string
          paid_at?: string
          user_id: string
        }
        Update: {
          amount_cents?: number
          classes?: number
          created_by?: string | null
          employee_id?: string
          id?: string
          month?: string
          paid_at?: string
          user_id?: string
        }
        Relationships: []
      }
      studio_rooms: {
        Row: {
          capacity: number
          created_at: string
          equipment: string | null
          id: string
          location_id: string | null
          name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          capacity: number
          created_at?: string
          equipment?: string | null
          id?: string
          location_id?: string | null
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          capacity?: number
          created_at?: string
          equipment?: string | null
          id?: string
          location_id?: string | null
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "studio_rooms_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          created_at: string
          current_period_end: string | null
          id: string
          status: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          tier: Database["public"]["Enums"]["subscription_tier"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_period_end?: string | null
          id?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          tier?: Database["public"]["Enums"]["subscription_tier"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          current_period_end?: string | null
          id?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          tier?: Database["public"]["Enums"]["subscription_tier"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      team_invites: {
        Row: { created_at: string; expires_at: string; member_id: string; token_hash: string }
        ComputedFields: never
        Insert: { created_at?: string; expires_at: string; member_id: string; token_hash: string }
        Update: { created_at?: string; expires_at?: string; member_id?: string; token_hash?: string }
        Relationships: []
      }
      team_members: {
        Row: {
          access: string
          booking_emails_enabled: boolean
          created_at: string
          email: string
          employee_id: string | null
          full_name: string | null
          id: string
          invite_pending: boolean
          invited_at: string | null
          location_ids: string[]
          member_id: string
          own_bookings_only: boolean
          owner_id: string
          permissions: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access?: string
          booking_emails_enabled?: boolean
          created_at?: string
          email: string
          full_name?: string | null
          employee_id?: string | null
          id?: string
          invite_pending?: boolean
          invited_at?: string | null
          own_bookings_only?: boolean
          location_ids?: string[]
          member_id: string
          owner_id: string
          permissions?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          access?: string
          booking_emails_enabled?: boolean
          created_at?: string
          email?: string
          full_name?: string | null
          employee_id?: string | null
          id?: string
          invite_pending?: boolean
          invited_at?: string | null
          own_bookings_only?: boolean
          location_ids?: string[]
          member_id?: string
          owner_id?: string
          permissions?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      whatsapp_connection_state: {
        Row: {
          event: string | null
          id: boolean
          paused: boolean
          review_hold: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          event?: string | null
          id?: boolean
          paused?: boolean
          review_hold?: boolean
          updated_at?: string
        }
        Update: {
          event?: string | null
          id?: boolean
          paused?: boolean
          review_hold?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_inbound_messages: {
        Row: {
          message_id: string
          payload: NonNullable<Json>
          received_at: string
        }
        ComputedFields: never
        Insert: {
          message_id: string
          payload: NonNullable<Json>
          received_at?: string
        }
        Update: {
          message_id?: string
          payload?: NonNullable<Json>
          received_at?: string
        }
        Relationships: []
      }
      whatsapp_message_statuses: {
        Row: {
          delivery_id: string
          errors: Json | null
          message_id: string
          provider_timestamp: string
          status: string
        }
        ComputedFields: never
        Insert: {
          delivery_id: string
          errors?: Json | null
          message_id: string
          provider_timestamp: string
          status: string
        }
        Update: {
          delivery_id?: string
          errors?: Json | null
          message_id?: string
          provider_timestamp?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_message_statuses_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_webhook_events"
            referencedColumns: ["delivery_id"]
          },
        ]
      }
      whatsapp_opt_outs: {
        Row: {
          opted_out_at: string
          recipient: string
          source_message_id: string
        }
        ComputedFields: never
        Insert: {
          opted_out_at?: string
          recipient: string
          source_message_id: string
        }
        Update: {
          opted_out_at?: string
          recipient?: string
          source_message_id?: string
        }
        Relationships: []
      }
      whatsapp_outbound_messages: {
        Row: {
          booking_id: string
          created_at: string
          delivered_at: string | null
          error: Json | null
          failed_at: string | null
          id: string
          kind: string
          provider_message_id: string | null
          read_at: string | null
          recipient: string
          sent_at: string | null
          state: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          booking_id: string
          created_at?: string
          delivered_at?: string | null
          error?: Json | null
          failed_at?: string | null
          id?: string
          kind?: string
          provider_message_id?: string | null
          read_at?: string | null
          recipient: string
          sent_at?: string | null
          state?: string
          user_id: string
        }
        Update: {
          booking_id?: string
          created_at?: string
          delivered_at?: string | null
          error?: Json | null
          failed_at?: string | null
          id?: string
          kind?: string
          provider_message_id?: string | null
          read_at?: string | null
          recipient?: string
          sent_at?: string | null
          state?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_outbound_messages_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_webhook_events: {
        Row: {
          delivery_id: string
          event: string
          next_attempt_at: string
          payload: NonNullable<Json>
          processed_at: string | null
          processing_error: string | null
          received_at: string
        }
        ComputedFields: never
        Insert: {
          delivery_id: string
          event: string
          next_attempt_at?: string
          payload: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
        }
        Update: {
          delivery_id?: string
          event?: string
          next_attempt_at?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      business_owner_id: { Args: { _uid: string }; Returns: string }
      admin_account_summary: {
        Args: never
        Returns: {
          approval_status: string
          booking_count: number
          bookings_30d: number
          business_id: string | null
          business_module: string
          business_name: string | null
          client_count: number
          created_at: string
          email: string
          features: Json
          full_name: string | null
          id: string
          is_active: boolean
          is_admin: boolean
          last_booking_at: string | null
          lead_form_enabled: boolean
          logo_url: string | null
          service_count: number
          slug: string | null
          team_count: number
          upcoming_count: number
        }[]
      }
      can_manage_studio_session: {
        Args: { _instructor: string; _owner: string }
        Returns: boolean
      }
      generate_booking_code: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      generate_unique_slug: { Args: { base_text: string }; Returns: string }
      get_active_services_for_business: {
        Args: { p_business_id: string }
        Returns: {
          category_id: string
          description: string
          duration_minutes: number
          has_duration: boolean
          has_schedule: boolean
          has_time: boolean
          id: string
          location_id: string
          locations: Json
          name: string
          price_cents: number
          slot_capacity: number
          slot_interval_minutes: number
          staff_members: Json
          working_hours: Json
        }[]
      }
      get_booking_categories_for_business: {
        Args: { p_business_id: string }
        Returns: {
          description: string
          id: string
          location_ids: string[]
          location_sort: Json
          name: string
          sort_order: number
        }[]
      }
      get_booking_template_for_business: {
        Args: { p_business_id: string }
        Returns: string
      }
      check_in_booking: {
        Args: { p_booking_id: string; p_token: string }
        Returns: {
          already_completed: boolean
          booking_code: string
          customer_email: string
          customer_name: string
          duration_minutes: number
          id: string
          starts_at: string
        }[]
      }
      find_client_by_phone: { Args: { p_owner: string; p_phone: string }; Returns: string }
      get_busy_blocks: {
        Args: { p_business_id: string; p_from: string; p_to: string }
        Returns: {
          duration_minutes: number
          service_id: string | null
          staff_id: string | null
          starts_at: string
        }[]
      }
      get_business_by_id: {
        Args: { p_id: string }
        Returns: {
          booking_theme: string
          brand_color: string
          business_name: string
          currency: string
          email_branding_enabled: boolean
          google_maps_url: string
          google_review_url: string
          id: string
          location_address: string
          logo_url: string
          show_booking_codes: boolean
          slot_capacity: number
          slot_interval_minutes: number
          slug: string
          working_hours: Json
        }[]
      }
      get_business_by_slug: {
        Args: { p_slug: string }
        Returns: {
          booking_theme: string
          brand_color: string
          business_name: string
          currency: string
          email_branding_enabled: boolean
          google_maps_url: string
          google_review_url: string
          id: string
          location_address: string
          logo_url: string
          show_booking_codes: boolean
          slot_capacity: number
          slot_interval_minutes: number
          slug: string
          working_hours: Json
        }[]
      }
      get_lead_form_for_business: {
        Args: { p_business_id: string }
        Returns: {
          ask_meeting_time: boolean
          ask_phone: boolean
          intro: string
          page_mode: string
          questions: Json
          submit_label: string
          success_message: string
          title: string
        }[]
      }
      get_locations_for_business: {
        Args: { p_business_id: string }
        Returns: {
          address: string
          id: string
          maps_url: string
          name: string
        }[]
      }
      get_service_day_count: {
        Args: {
          p_business_id: string
          p_from: string
          p_service_id: string
          p_to: string
        }
        Returns: number
      }
      get_business_timezone: {
        Args: { p_business_id: string }
        Returns: string
      }
      get_slot_counts: {
        Args: { p_business_id: string; p_from: string; p_to: string }
        Returns: {
          starts_at: string
          taken_count: number
        }[]
      }
      get_studio_public_info: {
        Args: { p_business_id: string }
        Returns: {
          cancel_cutoff_hours: number
          is_studio: boolean
          require_package: boolean
        }[]
      }
      get_studio_timetable: {
        Args: { p_business_id: string; p_from: string; p_to: string }
        Returns: {
          capacity: number
          class_type: string
          description: string
          duration_minutes: number
          id: string
          instructor_id: string
          instructor_image: string
          instructor_name: string
          kind: string
          location_id: string
          location_name: string
          name: string
          price_cents: number
          room_name: string
          spots_left: number
          starts_at: string
        }[]
      }
      has_full_business_access: { Args: { _owner: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_active_account: { Args: { _uid: string }; Returns: boolean }
      is_approved_business_owner: { Args: { _uid: string }; Returns: boolean }
      is_business_member: { Args: { _owner: string }; Returns: boolean }
      is_studio_business: { Args: { _owner: string }; Returns: boolean }
      is_studio_staff: { Args: { _owner: string }; Returns: boolean }
      lead_form_active: { Args: { _owner: string }; Returns: boolean }
      process_whatsapp_event: {
        Args: { p_delivery_id: string }
        Returns: undefined
      }
      profile_exists: { Args: { p_id: string }; Returns: boolean }
      reconcile_whatsapp_statuses: {
        Args: { p_message_id: string }
        Returns: undefined
      }
      recover_whatsapp_events: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      reserve_lead_meeting: {
        Args: {
          p_answers: Json
          p_business_id: string
          p_email: string
          p_name: string
          p_offset: number
          p_phone: string
          p_request_id: string
          p_service_id: string
          p_staff_id: string
          p_starts_at: string
        }
        Returns: {
          booking_id: string
          lead_id: string
        }[]
      }
      service_belongs_to_business: {
        Args: { p_business_id: string; p_service_id: string }
        Returns: boolean
      }
      studio_adjust_sessions: {
        Args: { p_customer_package_id: string; p_delta: number; p_note: string }
        Returns: number
      }
      studio_assign_package: {
        Args: {
          p_client_id: string
          p_expires_at?: string
          p_package_id: string
          p_purchased_at?: string
        }
        Returns: string
      }
      studio_book_class: {
        Args: {
          p_client_id?: string
          p_email: string
          p_name: string
          p_notes?: string
          p_phone?: string
          p_session_id: string
        }
        Returns: {
          booking_code: string
          booking_id: string
          confirmation_token: string
        }[]
      }
      studio_cancel_session: { Args: { p_session_id: string }; Returns: number }
      studio_class_pay: {
        Args: { p_from: string; p_owner: string; p_to: string }
        Returns: {
          attended: number
          class_name: string
          instructor_id: string
          instructor_name: string
          month: string
          paid: number
          pay_cents: number
          pay_type: string
          pay_value: number
          session_id: string
          starts_at: string
          value_cents: number | null
        }[]
      }
      studio_class_roster: {
        Args: { p_session_id: string }
        Returns: {
          attendance: string | null
          client_id: string | null
          customer_email: string | null
          customer_name: string
          customer_phone: string | null
          drop_in_paid: boolean
          id: string
          sessions_left: number | null
          status: string
          used_package: boolean
          visits: number
        }[]
      }
      studio_mark_all_attended: { Args: { p_session_id: string }; Returns: number }
      get_salon_public_info: { Args: { p_business_id: string }; Returns: boolean }
      is_salon_business: { Args: { _owner: string }; Returns: boolean }
      salon_book_visit: {
        Args: { p_business_id: string; p_email: string; p_items: Json; p_name: string; p_notes?: string; p_phone?: string; p_starts_at: string }
        Returns: { booking_code: string; booking_id: string; confirmation_token: string; plan: Json }[]
      }
      salon_check_visit: { Args: { p_items: Json; p_starts_at: string; p_visit_id?: string }; Returns: Json }
      salon_save_visit: {
        Args: { p_customer: Json; p_items: Json; p_owner: string; p_starts_at: string; p_status?: string; p_visit_id: string | null }
        Returns: string
      }
      salon_visit_times: {
        Args: { p_business_id: string; p_day: string; p_items: Json; p_search?: number }
        Returns: { ends_at: string; plan: Json; starts_at: string }[]
      }
      studio_mark_paid: { Args: { p_employee_id: string; p_month: string }; Returns: number }
      studio_my_clients: {
        Args: never
        Returns: {
          client_id: string
          email: string | null
          last_visit: string | null
          name: string
          next_class: string | null
          phone: string | null
          sessions_left: number | null
          visits: number
        }[]
      }
      studio_set_pay_rate: {
        Args: { p_employee_id: string; p_from?: string; p_type: string; p_value: number }
        Returns: undefined
      }
      studio_effective_capacity: {
        Args: { p_session_id: string }
        Returns: number
      }
      studio_instructor_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      studio_instructor_owner: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      studio_reschedule_class: {
        Args: {
          p_booking_id: string
          p_new_session_id: string
          p_token?: string
        }
        Returns: undefined
      }
      studio_reverse_deduction: {
        Args: { p_actor: string; p_booking_id: string }
        Returns: undefined
      }
      studio_session_counts: {
        Args: { p_from: string; p_owner: string; p_to: string }
        Returns: {
          absent: number
          attended: number
          booked: number
          capacity: number
          session_id: string
        }[]
      }
      studio_set_attendance: {
        Args: { p_booking_id: string; p_status: string }
        Returns: string
      }
      studio_update_customer_package: {
        Args: { p_expires_at: string; p_id: string; p_status: string }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "admin"
      booking_status: "pending" | "confirmed" | "cancelled" | "completed"
      subscription_status:
        | "active"
        | "trialing"
        | "canceled"
        | "past_due"
        | "incomplete"
        | "none"
      subscription_tier: "starter" | "pro" | "max"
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
  public: {
    Enums: {
      app_role: ["admin"],
      booking_status: ["pending", "confirmed", "cancelled", "completed"],
      subscription_status: [
        "active",
        "trialing",
        "canceled",
        "past_due",
        "incomplete",
        "none",
      ],
      subscription_tier: ["starter", "pro", "max"],
    },
  },
} as const
