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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      account_deletion_requests: {
        Row: {
          barbershop_id: string | null
          barbershop_name: string | null
          barbershop_slug: string | null
          completed_at: string | null
          deletion_report: NonNullable<Json>
          deletion_started_at: string | null
          details_expires_at: string | null
          details_purged_at: string | null
          id: string
          requested_at: string
          requester_user_id: string | null
          resolution_note: string | null
          retention_hold_reason: string | null
          retention_hold_until: string | null
          reviewed_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          barbershop_id?: string | null
          barbershop_name?: string | null
          barbershop_slug?: string | null
          completed_at?: string | null
          deletion_report?: NonNullable<Json>
          deletion_started_at?: string | null
          details_expires_at?: string | null
          details_purged_at?: string | null
          id?: string
          requested_at?: string
          requester_user_id?: string | null
          resolution_note?: string | null
          retention_hold_reason?: string | null
          retention_hold_until?: string | null
          reviewed_at?: string | null
          status?: string
        }
        Update: {
          barbershop_id?: string | null
          barbershop_name?: string | null
          barbershop_slug?: string | null
          completed_at?: string | null
          deletion_report?: NonNullable<Json>
          deletion_started_at?: string | null
          details_expires_at?: string | null
          details_purged_at?: string | null
          id?: string
          requested_at?: string
          requester_user_id?: string | null
          resolution_note?: string | null
          retention_hold_reason?: string | null
          retention_hold_until?: string | null
          reviewed_at?: string | null
          status?: string
        }
        Relationships: []
      }
      appointment_history: {
        Row: {
          actor_name: string
          actor_type: string
          actor_user_id: string | null
          appointment_id: string
          barbershop_id: string | null
          created_at: string
          event_type: string
          id: string
          new_values: Json | null
          occurred_at: string
          old_values: Json | null
        }
        ComputedFields: never
        Insert: {
          actor_name: string
          actor_type: string
          actor_user_id?: string | null
          appointment_id: string
          barbershop_id?: string | null
          created_at?: string
          event_type: string
          id?: string
          new_values?: Json | null
          occurred_at?: string
          old_values?: Json | null
        }
        Update: {
          actor_name?: string
          actor_type?: string
          actor_user_id?: string | null
          appointment_id?: string
          barbershop_id?: string | null
          created_at?: string
          event_type?: string
          id?: string
          new_values?: Json | null
          occurred_at?: string
          old_values?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "appointment_history_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
      appointments: {
        Row: {
          barber_id: string | null
          barbershop_id: string
          created_at: string
          customer_id: string | null
          ends_at: string
          id: string
          notes: string | null
          price: number
          service_id: string | null
          starts_at: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          barber_id?: string | null
          barbershop_id: string
          created_at?: string
          customer_id?: string | null
          ends_at: string
          id?: string
          notes?: string | null
          price?: number
          service_id?: string | null
          starts_at: string
          status?: string
          updated_at?: string
        }
        Update: {
          barber_id?: string | null
          barbershop_id?: string
          created_at?: string
          customer_id?: string | null
          ends_at?: string
          id?: string
          notes?: string | null
          price?: number
          service_id?: string | null
          starts_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_barber_id_fkey"
            columns: ["barber_id"]
            isOneToOne: false
            referencedRelation: "barbers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_barber_same_shop_fk"
            columns: ["barber_id", "barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbers"
            referencedColumns: ["id", "barbershop_id"]
          },
          {
            foreignKeyName: "appointments_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_customer_same_shop_fk"
            columns: ["customer_id", "barbershop_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "barbershop_id"]
          },
          {
            foreignKeyName: "appointments_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_service_same_shop_fk"
            columns: ["service_id", "barbershop_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id", "barbershop_id"]
          },
        ]
      }
      barber_daily_availability: {
        Row: {
          available_date: string
          barber_id: string
          barbershop_id: string
          created_at: string
          id: string
          intervals: NonNullable<Json>
          is_available: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          available_date: string
          barber_id: string
          barbershop_id: string
          created_at?: string
          id?: string
          intervals?: NonNullable<Json>
          is_available?: boolean
          updated_at?: string
        }
        Update: {
          available_date?: string
          barber_id?: string
          barbershop_id?: string
          created_at?: string
          id?: string
          intervals?: NonNullable<Json>
          is_available?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "barber_daily_availability_barber_same_shop_fk"
            columns: ["barber_id", "barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbers"
            referencedColumns: ["id", "barbershop_id"]
          },
          {
            foreignKeyName: "barber_daily_availability_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
      barber_time_blocks: {
        Row: {
          barber_id: string
          barbershop_id: string
          created_at: string
          ends_at: string
          id: string
          reason: string | null
          starts_at: string
        }
        ComputedFields: never
        Insert: {
          barber_id: string
          barbershop_id: string
          created_at?: string
          ends_at: string
          id?: string
          reason?: string | null
          starts_at: string
        }
        Update: {
          barber_id?: string
          barbershop_id?: string
          created_at?: string
          ends_at?: string
          id?: string
          reason?: string | null
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "barber_time_blocks_barber_same_shop_fk"
            columns: ["barber_id", "barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbers"
            referencedColumns: ["id", "barbershop_id"]
          },
          {
            foreignKeyName: "barber_time_blocks_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
      barber_weekly_hours: {
        Row: {
          barber_id: string
          barbershop_id: string
          created_at: string
          day_of_week: number
          end_time: string
          id: string
          start_time: string
        }
        ComputedFields: never
        Insert: {
          barber_id: string
          barbershop_id: string
          created_at?: string
          day_of_week: number
          end_time: string
          id?: string
          start_time: string
        }
        Update: {
          barber_id?: string
          barbershop_id?: string
          created_at?: string
          day_of_week?: number
          end_time?: string
          id?: string
          start_time?: string
        }
        Relationships: [
          {
            foreignKeyName: "barber_weekly_hours_barber_same_shop_fk"
            columns: ["barber_id", "barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbers"
            referencedColumns: ["id", "barbershop_id"]
          },
          {
            foreignKeyName: "barber_weekly_hours_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
      barbers: {
        Row: {
          active: boolean
          barbershop_id: string
          created_at: string
          id: string
          name: string
          phone: string | null
          photo_url: string | null
          specialty: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          barbershop_id: string
          created_at?: string
          id?: string
          name: string
          phone?: string | null
          photo_url?: string | null
          specialty?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          barbershop_id?: string
          created_at?: string
          id?: string
          name?: string
          phone?: string | null
          photo_url?: string | null
          specialty?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "barbers_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
      barbershop_status_history: {
        Row: {
          actor_user_id: string | null
          barbershop_id: string | null
          created_at: string
          id: string
          new_is_active: boolean
          previous_is_active: boolean
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          barbershop_id?: string | null
          created_at?: string
          id?: string
          new_is_active: boolean
          previous_is_active: boolean
          reason?: string | null
        }
        Update: {
          actor_user_id?: string | null
          barbershop_id?: string | null
          created_at?: string
          id?: string
          new_is_active?: boolean
          previous_is_active?: boolean
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "barbershop_status_history_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
      barbershop_weekly_hours: {
        Row: {
          barbershop_id: string
          break_end: string | null
          break_start: string | null
          close_time: string | null
          created_at: string
          day_of_week: number
          id: string
          is_closed: boolean
          open_time: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          barbershop_id: string
          break_end?: string | null
          break_start?: string | null
          close_time?: string | null
          created_at?: string
          day_of_week: number
          id?: string
          is_closed?: boolean
          open_time?: string | null
          updated_at?: string
        }
        Update: {
          barbershop_id?: string
          break_end?: string | null
          break_start?: string | null
          close_time?: string | null
          created_at?: string
          day_of_week?: number
          id?: string
          is_closed?: boolean
          open_time?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "barbershop_weekly_hours_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
      barbershops: {
        Row: {
          address: string | null
          address_number: string | null
          cep: string | null
          city: string | null
          cover_image_url: string | null
          created_at: string
          id: string
          is_active: boolean
          logo_url: string | null
          name: string
          owner_user_id: string
          phone: string | null
          public_hours_text: string | null
          slogan: string | null
          slug: string
          state: string | null
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          address_number?: string | null
          cep?: string | null
          city?: string | null
          cover_image_url?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name: string
          owner_user_id: string
          phone?: string | null
          public_hours_text?: string | null
          slogan?: string | null
          slug: string
          state?: string | null
          timezone?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          address_number?: string | null
          cep?: string | null
          city?: string | null
          cover_image_url?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name?: string
          owner_user_id?: string
          phone?: string | null
          state?: string | null
          public_hours_text?: string | null
          slogan?: string | null
          slug?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "barbershops_owner_user_id_fkey"
            columns: ["owner_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          barbershop_id: string
          created_at: string
          email: string | null
          id: string
          name: string
          notes: string | null
          phone: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          barbershop_id: string
          created_at?: string
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          barbershop_id?: string
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customers_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          barbershop_id: string
          category: string | null
          created_at: string
          description: string
          expense_date: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          barbershop_id: string
          category?: string | null
          created_at?: string
          description: string
          expense_date?: string
          id?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          barbershop_id?: string
          category?: string | null
          created_at?: string
          description?: string
          expense_date?: string
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          appointment_id: string | null
          barbershop_id: string
          created_at: string
          event_type: string
          id: string
          message: string
          read_at: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          appointment_id?: string | null
          barbershop_id: string
          created_at?: string
          event_type?: string
          id?: string
          message: string
          read_at?: string | null
          title: string
        }
        Update: {
          appointment_id?: string | null
          barbershop_id?: string
          created_at?: string
          event_type?: string
          id?: string
          message?: string
          read_at?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          full_name: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          full_name?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      services: {
        Row: {
          active: boolean
          barbershop_id: string
          created_at: string
          description: string | null
          duration_minutes: number
          id: string
          name: string
          photo_url: string | null
          price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          barbershop_id: string
          created_at?: string
          description?: string | null
          duration_minutes?: number
          id?: string
          name: string
          photo_url?: string | null
          price?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          barbershop_id?: string
          created_at?: string
          description?: string | null
          duration_minutes?: number
          id?: string
          name?: string
          photo_url?: string | null
          price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "services_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
        ]
      }
      support_attachments: {
        Row: {
          created_at: string
          file_name: string
          id: string
          message_id: string | null
          mime_type: string
          object_path: string
          size_bytes: number
          ticket_id: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          id?: string
          message_id?: string | null
          mime_type: string
          object_path: string
          size_bytes: number
          ticket_id: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string
          id?: string
          message_id?: string | null
          mime_type?: string
          object_path?: string
          size_bytes?: number
          ticket_id?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "support_attachments_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "support_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_attachments_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      support_messages: {
        Row: {
          body: string
          created_at: string
          id: string
          sender_type: string
          sender_user_id: string | null
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          sender_type: string
          sender_user_id?: string | null
          ticket_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          sender_type?: string
          sender_user_id?: string | null
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_messages_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          barber_id: string | null
          barbershop_id: string | null
          category: string
          closed_at: string | null
          created_at: string
          customer_id: string | null
          description: string
          id: string
          priority: string
          requester_type: string
          requester_user_id: string | null
          status: string
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          barber_id?: string | null
          barbershop_id?: string | null
          category: string
          closed_at?: string | null
          created_at?: string
          customer_id?: string | null
          description: string
          id?: string
          priority?: string
          requester_type: string
          requester_user_id?: string | null
          status?: string
          subject: string
          updated_at?: string
        }
        Update: {
          barber_id?: string | null
          barbershop_id?: string | null
          category?: string
          closed_at?: string | null
          created_at?: string
          customer_id?: string | null
          description?: string
          id?: string
          priority?: string
          requester_type?: string
          requester_user_id?: string | null
          status?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_tickets_barber_id_fkey"
            columns: ["barber_id"]
            isOneToOne: false
            referencedRelation: "barbers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_tickets_barbershop_id_fkey"
            columns: ["barbershop_id"]
            isOneToOne: false
            referencedRelation: "barbershops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_tickets_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_create_barber_agenda_link: {
        Args: { _barber_id: string }
        Returns: string
      }
      admin_find_barber_by_agenda_token: {
        Args: { _token: string }
        Returns: string
      }
      admin_get_barber_agenda_links: {
        Args: { _barber_ids: string[] }
        Returns: {
          barber_id: string
          token: string
        }[]
      }
      admin_rotate_barber_agenda_link: {
        Args: { _barber_id: string }
        Returns: string
      }
      admin_set_barbershop_status: {
        Args: {
          _admin_user_id: string
          _is_active: boolean
          _reason?: string
          _shop_id: string
        }
        Returns: {
          changed: boolean
          is_active: boolean
          shop_id: string
        }[]
      }
      barber_is_available_for_interval: {
        Args: { _barber_id: string; _ends_at: string; _starts_at: string }
        Returns: boolean
      }
      cancel_my_customer_appointment: {
        Args: { _appointment_id: string }
        Returns: undefined
      }
      claim_account_deletion_execution: {
        Args: {
          p_request_id: string
          p_requester_user_id: string
          p_started_at: string
        }
        Returns: boolean
      }
      claim_my_customer_profile: {
        Args: { _slug: string }
        Returns: {
          customer_name: string
          customer_phone: string
          status: string
        }[]
      }
      create_customer_booking: {
        Args: {
          _barber_id: string
          _customer_name: string
          _customer_phone: string
          _date: string
          _service_id: string
          _slug: string
          _time: string
        }
        Returns: {
          appointment_id: string
          barber_name: string
          ends_at: string
          price: number
          service_name: string
          starts_at: string
        }[]
      }
      create_public_booking: {
        Args: {
          _barber_id: string
          _customer_name: string
          _customer_phone: string
          _date: string
          _service_id: string
          _slug: string
          _time: string
        }
        Returns: {
          appointment_id: string
          barber_name: string
          ends_at: string
          price: number
          service_name: string
          starts_at: string
        }[]
      }
      ensure_my_customer_registration: {
        Args: {
          _customer_name: string
          _customer_phone?: string
          _slug: string
        }
        Returns: {
          customer_name: string
          customer_phone: string
          status: string
        }[]
      }
      get_my_customer_appointments: {
        Args: Record<PropertyKey, never>
        Returns: {
          appointment_id: string
          barber_name: string
          barbershop_id: string
          barbershop_name: string
          barbershop_slug: string
          ends_at: string
          price: number
          service_name: string
          starts_at: string
          status: string
          timezone: string
        }[]
      }
      get_my_customer_reschedule_slots: {
        Args: { _appointment_id: string; _date: string }
        Returns: {
          slot_time: string
        }[]
      }
      get_public_barbershop_by_slug: {
        Args: { _slug: string }
        Returns: {
          address: string
          id: string
          logo_url: string
          name: string
          phone: string
          public_hours_text: string
          slogan: string
          slug: string
          timezone: string
        }[]
      }
      get_public_barbershop_hours_by_slug: {
        Args: { _slug: string }
        Returns: {
          break_end: string
          break_start: string
          close_time: string
          day_of_week: number
          is_closed: boolean
          open_time: string
        }[]
      }
      get_public_booking_slots: {
        Args: {
          _barber_id: string
          _date: string
          _service_id: string
          _slug: string
        }
        Returns: {
          slot_time: string
        }[]
      }
      is_shop_owner: { Args: { _shop: string }; Returns: boolean }
      preview_my_barbershop_deletion: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      request_my_barbershop_deletion: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      reschedule_my_customer_appointment: {
        Args: { _appointment_id: string; _date: string; _time: string }
        Returns: {
          ends_at: string
          starts_at: string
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
  public: {
    Enums: {},
  },
} as const
