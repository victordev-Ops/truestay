// Database types for the first approved implementation slice.
// Regenerate this file from the hosted schema after migrations are applied.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string;
          username: string | null;
          avatar_path: string | null;
          primary_role: Database["public"]["Enums"]["app_role"] | null;
          active_role: Database["public"]["Enums"]["app_role"] | null;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name?: string;
          username?: string | null;
          avatar_path?: string | null;
          primary_role?: Database["public"]["Enums"]["app_role"] | null;
          active_role?: Database["public"]["Enums"]["app_role"] | null;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string;
          username?: string | null;
          avatar_path?: string | null;
          primary_role?: Database["public"]["Enums"]["app_role"] | null;
          active_role?: Database["public"]["Enums"]["app_role"] | null;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      profile_private: {
        Row: {
          user_id: string;
          phone_number: string | null;
          contact_email: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          phone_number?: string | null;
          contact_email?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          phone_number?: string | null;
          contact_email?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          user_id: string;
          role: Database["public"]["Enums"]["app_role"];
          granted_at: string;
          granted_by: string | null;
        };
        Insert: {
          user_id: string;
          role: Database["public"]["Enums"]["app_role"];
          granted_at?: string;
          granted_by?: string | null;
        };
        Update: {
          user_id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          granted_at?: string;
          granted_by?: string | null;
        };
        Relationships: [];
      };
      role_verifications: {
        Row: {
          user_id: string;
          role: Database["public"]["Enums"]["app_role"];
          verification_type: Database["public"]["Enums"]["verification_type"];
          status: Database["public"]["Enums"]["verification_status"];
          provider: string | null;
          provider_reference: string | null;
          submitted_at: string | null;
          reviewed_by: string | null;
          reviewed_at: string | null;
          rejection_reason: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          role: Database["public"]["Enums"]["app_role"];
          verification_type: Database["public"]["Enums"]["verification_type"];
          status?: Database["public"]["Enums"]["verification_status"];
          provider?: string | null;
          provider_reference?: string | null;
          submitted_at?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          rejection_reason?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          verification_type?: Database["public"]["Enums"]["verification_type"];
          status?: Database["public"]["Enums"]["verification_status"];
          provider?: string | null;
          provider_reference?: string | null;
          submitted_at?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          rejection_reason?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      audit_logs: {
        Row: {
          id: number;
          actor_user_id: string | null;
          action: string;
          entity_type: string;
          entity_id: string | null;
          before_data: Json | null;
          after_data: Json | null;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: number;
          actor_user_id?: string | null;
          action: string;
          entity_type: string;
          entity_id?: string | null;
          before_data?: Json | null;
          after_data?: Json | null;
          metadata?: Json;
          created_at?: string;
        };
        Update: {
          id?: number;
          actor_user_id?: string | null;
          action?: string;
          entity_type?: string;
          entity_id?: string | null;
          before_data?: Json | null;
          after_data?: Json | null;
          metadata?: Json;
          created_at?: string;
        };
        Relationships: [];
      };
      ownership_parties: {
        Row: {
          id: string;
          user_id: string | null;
          party_type: string;
          display_name: string;
          legal_name: string | null;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          party_type: string;
          display_name: string;
          legal_name?: string | null;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          party_type?: string;
          display_name?: string;
          legal_name?: string | null;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      ownership_party_contacts: {
        Row: {
          party_id: string;
          contact_name: string | null;
          email: string | null;
          phone: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          party_id: string;
          contact_name?: string | null;
          email?: string | null;
          phone?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          party_id?: string;
          contact_name?: string | null;
          email?: string | null;
          phone?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      properties: {
        Row: {
          id: string;
          slug: string;
          created_by_user_id: string;
          owner_party_id: string;
          purpose: Database["public"]["Enums"]["property_purpose"];
          property_type: Database["public"]["Enums"]["property_type"];
          title: string;
          description: string;
          price_minor: number;
          maintenance_fee_minor: number | null;
          currency: string;
          bedrooms: number | null;
          bathrooms: number | null;
          toilets: number | null;
          state: string;
          city: string;
          area: string | null;
          status: Database["public"]["Enums"]["property_status"];
          published_at: string | null;
          rejection_reason: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          created_by_user_id: string;
          owner_party_id: string;
          purpose: Database["public"]["Enums"]["property_purpose"];
          property_type: Database["public"]["Enums"]["property_type"];
          title: string;
          description: string;
          price_minor: number;
          maintenance_fee_minor?: number | null;
          currency?: string;
          bedrooms?: number | null;
          bathrooms?: number | null;
          toilets?: number | null;
          state: string;
          city: string;
          area?: string | null;
          status?: Database["public"]["Enums"]["property_status"];
          published_at?: string | null;
          rejection_reason?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          created_by_user_id?: string;
          owner_party_id?: string;
          purpose?: Database["public"]["Enums"]["property_purpose"];
          property_type?: Database["public"]["Enums"]["property_type"];
          title?: string;
          description?: string;
          price_minor?: number;
          maintenance_fee_minor?: number | null;
          currency?: string;
          bedrooms?: number | null;
          bathrooms?: number | null;
          toilets?: number | null;
          state?: string;
          city?: string;
          area?: string | null;
          status?: Database["public"]["Enums"]["property_status"];
          published_at?: string | null;
          rejection_reason?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      property_private_details: {
        Row: {
          property_id: string;
          exact_address: string;
          latitude: number | null;
          longitude: number | null;
          contact_name: string | null;
          contact_phone: string | null;
          contact_email: string | null;
          access_notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          property_id: string;
          exact_address: string;
          latitude?: number | null;
          longitude?: number | null;
          contact_name?: string | null;
          contact_phone?: string | null;
          contact_email?: string | null;
          access_notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          property_id?: string;
          exact_address?: string;
          latitude?: number | null;
          longitude?: number | null;
          contact_name?: string | null;
          contact_phone?: string | null;
          contact_email?: string | null;
          access_notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      property_representatives: {
        Row: {
          id: string;
          property_id: string;
          user_id: string;
          representative_role: Database["public"]["Enums"]["representative_role"];
          status: Database["public"]["Enums"]["representative_status"];
          authorized_by_party_id: string | null;
          created_by: string;
          created_at: string;
          updated_at: string;
          revoked_at: string | null;
        };
        Insert: {
          id?: string;
          property_id: string;
          user_id: string;
          representative_role?: Database["public"]["Enums"]["representative_role"];
          status?: Database["public"]["Enums"]["representative_status"];
          authorized_by_party_id?: string | null;
          created_by: string;
          created_at?: string;
          updated_at?: string;
          revoked_at?: string | null;
        };
        Update: {
          id?: string;
          property_id?: string;
          user_id?: string;
          representative_role?: Database["public"]["Enums"]["representative_role"];
          status?: Database["public"]["Enums"]["representative_status"];
          authorized_by_party_id?: string | null;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
          revoked_at?: string | null;
        };
        Relationships: [];
      };
      property_authorizations: {
        Row: {
          id: string;
          property_id: string;
          ownership_party_id: string;
          representative_user_id: string | null;
          method: Database["public"]["Enums"]["authorization_method"];
          status: Database["public"]["Enums"]["authorization_status"];
          submitted_by: string;
          reviewed_by: string | null;
          reviewed_at: string | null;
          rejection_reason: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          property_id: string;
          ownership_party_id: string;
          representative_user_id?: string | null;
          method: Database["public"]["Enums"]["authorization_method"];
          status?: Database["public"]["Enums"]["authorization_status"];
          submitted_by: string;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          rejection_reason?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          property_id?: string;
          ownership_party_id?: string;
          representative_user_id?: string | null;
          method?: Database["public"]["Enums"]["authorization_method"];
          status?: Database["public"]["Enums"]["authorization_status"];
          submitted_by?: string;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          rejection_reason?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      property_authorization_documents: {
        Row: {
          id: string;
          authorization_id: string;
          storage_path: string;
          document_type: string;
          uploaded_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          authorization_id: string;
          storage_path: string;
          document_type: string;
          uploaded_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          authorization_id?: string;
          storage_path?: string;
          document_type?: string;
          uploaded_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      amenities: {
        Row: {
          id: string;
          slug: string;
          name: string;
          category: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          name: string;
          category?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          name?: string;
          category?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      property_amenities: {
        Row: {
          property_id: string;
          amenity_id: string;
        };
        Insert: {
          property_id: string;
          amenity_id: string;
        };
        Update: {
          property_id?: string;
          amenity_id?: string;
        };
        Relationships: [];
      };
      property_fees: {
        Row: {
          id: string;
          property_id: string;
          fee_type: string;
          custom_label: string | null;
          amount_basis: string;
          amount_minor: number | null;
          percentage_basis_points: number | null;
          frequency: string;
          description: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          property_id: string;
          fee_type: string;
          custom_label?: string | null;
          amount_basis: string;
          amount_minor?: number | null;
          percentage_basis_points?: number | null;
          frequency: string;
          description?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          property_id?: string;
          fee_type?: string;
          custom_label?: string | null;
          amount_basis?: string;
          amount_minor?: number | null;
          percentage_basis_points?: number | null;
          frequency?: string;
          description?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      property_publication_declarations: {
        Row: {
          id: string;
          property_id: string;
          user_id: string;
          declaration_version: string;
          declaration_text: string;
          accepted_at: string;
        };
        Insert: {
          id?: string;
          property_id: string;
          user_id: string;
          declaration_version: string;
          declaration_text: string;
          accepted_at?: string;
        };
        Update: never;
        Relationships: [];
      };
      agent_clients: {
        Row: {
          id: string;
          agent_user_id: string;
          full_name: string;
          phone: string | null;
          email: string | null;
          stage: string;
          property_interest: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          agent_user_id: string;
          full_name: string;
          phone?: string | null;
          email?: string | null;
          stage?: string;
          property_interest?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          full_name?: string;
          phone?: string | null;
          email?: string | null;
          stage?: string;
          property_interest?: string | null;
          notes?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      agent_client_interactions: {
        Row: {
          id: string;
          client_id: string;
          agent_user_id: string;
          interaction_type: string;
          summary: string;
          occurred_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          agent_user_id: string;
          interaction_type?: string;
          summary: string;
          occurred_at?: string;
          created_at?: string;
        };
        Update: {
          interaction_type?: string;
          summary?: string;
          occurred_at?: string;
        };
        Relationships: [];
      };
      inspection_bookings: {
        Row: {
          id: string;
          agent_user_id: string;
          client_id: string | null;
          property_id: string | null;
          client_name: string;
          property_label: string | null;
          scheduled_at: string;
          status: string;
          notes: string | null;
          created_at: string;
          updated_at: string;
          tenant_user_id: string | null;
          workflow_state: string;
          proposed_scheduled_at: string | null;
          agent_fee_minor: number | null;
          platform_fee_minor: number;
          total_due_minor: number | null;
          currency: string;
          payment_state: string;
          payment_reference: string | null;
          payment_verified_at: string | null;
          qr_token_hash: string | null;
          qr_expires_at: string | null;
          qr_scanned_at: string | null;
          qr_scanned_by: string | null;
          agent_confirmed_at: string | null;
          tenant_confirmed_at: string | null;
          dispute_reason: string | null;
          settlement_state: string;
          gps_verified_at: string | null; gps_verified_by: string | null; gps_distance_m: number | null; gps_accuracy_m: number | null;
          escrowpay_transaction_id: string | null; escrowpay_funded_minor: number | null; escrowpay_agent_payout_completed_at: string | null; escrowpay_platform_payout_completed_at: string | null; availability_end_at: string | null; manager_message: string | null;
        };
        Insert: {
          id?: string;
          agent_user_id: string;
          client_id?: string | null;
          property_id?: string | null;
          client_name: string;
          property_label?: string | null;
          scheduled_at: string;
          status?: string;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
          tenant_user_id?: string | null; workflow_state?: string; proposed_scheduled_at?: string | null;
          agent_fee_minor?: number | null; platform_fee_minor?: number; total_due_minor?: number | null; currency?: string;
          payment_state?: string; payment_reference?: string | null; payment_verified_at?: string | null;
          qr_token_hash?: string | null; qr_expires_at?: string | null; qr_scanned_at?: string | null; qr_scanned_by?: string | null;
          agent_confirmed_at?: string | null; tenant_confirmed_at?: string | null; dispute_reason?: string | null; settlement_state?: string;
          gps_verified_at?: string | null; gps_verified_by?: string | null; gps_distance_m?: number | null; gps_accuracy_m?: number | null; escrowpay_transaction_id?: string | null; escrowpay_funded_minor?: number | null; availability_end_at?: string | null; manager_message?: string | null;
        };
        Update: {
          client_id?: string | null; property_id?: string | null; client_name?: string; property_label?: string | null;
          scheduled_at?: string; status?: string; notes?: string | null; updated_at?: string;
          tenant_user_id?: string | null; workflow_state?: string; proposed_scheduled_at?: string | null; agent_fee_minor?: number | null;
          platform_fee_minor?: number; total_due_minor?: number | null; currency?: string; payment_state?: string; payment_reference?: string | null;
          payment_verified_at?: string | null; qr_token_hash?: string | null; qr_expires_at?: string | null; qr_scanned_at?: string | null;
          qr_scanned_by?: string | null; agent_confirmed_at?: string | null; tenant_confirmed_at?: string | null; dispute_reason?: string | null; settlement_state?: string;
          gps_verified_at?: string | null; gps_verified_by?: string | null; gps_distance_m?: number | null; gps_accuracy_m?: number | null; escrowpay_transaction_id?: string | null; escrowpay_funded_minor?: number | null; availability_end_at?: string | null; manager_message?: string | null;
        };
        Relationships: [];
      };
      property_media: {
        Row: {
          id: string;
          property_id: string;
          storage_path: string;
          media_type: Database["public"]["Enums"]["media_type"];
          mime_type: string;
          width: number | null;
          height: number | null;
          position: number;
          alt_text: string | null;
          status: Database["public"]["Enums"]["media_status"];
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          property_id: string;
          storage_path: string;
          media_type?: Database["public"]["Enums"]["media_type"];
          mime_type: string;
          width?: number | null;
          height?: number | null;
          position?: number;
          alt_text?: string | null;
          status?: Database["public"]["Enums"]["media_status"];
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          property_id?: string;
          storage_path?: string;
          media_type?: Database["public"]["Enums"]["media_type"];
          mime_type?: string;
          width?: number | null;
          height?: number | null;
          position?: number;
          alt_text?: string | null;
          status?: Database["public"]["Enums"]["media_status"];
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      public_profiles: {
        Row: {
          id: string;
          full_name: string;
          avatar_path: string | null;
        };
        Relationships: [];
      };
      public_properties: {
        Row: {
          id: string;
          slug: string;
          title: string;
          description: string;
          purpose: Database["public"]["Enums"]["property_purpose"];
          property_type: Database["public"]["Enums"]["property_type"];
          price_minor: number;
          currency: string;
          bedrooms: number | null;
          bathrooms: number | null;
          toilets: number | null;
          state: string;
          city: string;
          area: string | null;
          published_at: string | null;
          created_at: string;
          authorization_status: Database["public"]["Enums"]["authorization_status"];
          maintenance_fee_minor: number | null;
          rent_period: "monthly" | "yearly";
          last_updated_at: string;
          poster_type: "agent" | "landlord";
        };
        Relationships: [];
      };
      public_property_media: {
        Row: {
          id: string;
          property_id: string;
          storage_path: string;
          media_type: Database["public"]["Enums"]["media_type"];
          mime_type: string;
          width: number | null;
          height: number | null;
          position: number;
          alt_text: string | null;
        };
        Relationships: [];
      };
      public_property_amenities: {
        Row: {
          property_id: string;
          amenity_id: string;
          slug: string;
          name: string;
          category: string | null;
        };
        Relationships: [];
      };
      public_property_fees: {
        Row: {
          id: string;
          property_id: string;
          fee_type: string;
          custom_label: string | null;
          amount_basis: string;
          amount_minor: number | null;
          percentage_basis_points: number | null;
          frequency: string;
          description: string | null;
          created_at: string;
        };
        Relationships: [];
      };
    };
    Functions: {
      ensure_own_profile: { Args: Record<string, never>; Returns: undefined; };
      complete_role_onboarding: { Args: { _role: Database["public"]["Enums"]["app_role"] }; Returns: undefined; };
      request_additional_role: { Args: { _role: Database["public"]["Enums"]["app_role"] }; Returns: undefined; };
      switch_active_role: { Args: { _role: Database["public"]["Enums"]["app_role"] }; Returns: undefined; };
      delete_account_data: {
        Args: { _user_id: string };
        Returns: Json;
      };
      admin_review_role_verification: { Args: { _user_id: string; _role: Database["public"]["Enums"]["app_role"]; _verification_type: Database["public"]["Enums"]["verification_type"]; _status: Database["public"]["Enums"]["verification_status"]; _rejection_reason?: string | null }; Returns: undefined; };
      has_role: {
        Args: {
          _user_id: string;
          _role: Database["public"]["Enums"]["app_role"];
        };
        Returns: boolean;
      };
      has_active_role: {
        Args: {
          _user_id: string;
          _role: Database["public"]["Enums"]["app_role"];
        };
        Returns: boolean;
      };
      is_admin: {
        Args: {
          _user_id: string;
        };
        Returns: boolean;
      };
      owns_property: {
        Args: {
          _property_id: string;
          _user_id: string;
        };
        Returns: boolean;
      };
      is_active_representative: {
        Args: {
          _property_id: string;
          _user_id: string;
        };
        Returns: boolean;
      };
      can_manage_property: {
        Args: {
          _property_id: string;
          _user_id: string;
        };
        Returns: boolean;
      };
      can_view_property_private: {
        Args: {
          _property_id: string;
          _user_id: string;
        };
        Returns: boolean;
      };
      is_property_published: {
        Args: {
          _property_id: string;
        };
        Returns: boolean;
      };
      get_property_contact: {
        Args: {
          _property_id: string;
        };
        Returns: {
          exact_address: string;
          latitude: number | null;
          longitude: number | null;
          contact_name: string | null;
          contact_phone: string | null;
          contact_email: string | null;
          access_notes: string | null;
        }[];
      };
      create_tenant_inspection_request: { Args: { _property_id: string; _scheduled_at: string; _notes?: string | null }; Returns: Database["public"]["Tables"]["inspection_bookings"]["Row"]; };
      create_tenant_inspection_request_v2: { Args: { _property_id: string; _available_from: string; _available_until: string; _notes?: string | null }; Returns: Database["public"]["Tables"]["inspection_bookings"]["Row"]; };
      set_property_inspection_fee: { Args: { _property_id: string; _fee_minor: number }; Returns: undefined; };
      set_property_inspection_fee_config: { Args: { _property_id: string; _available: boolean; _fee_minor: number }; Returns: undefined; };
      get_public_inspection_fee: { Args: { _property_id: string }; Returns: number | null; };
      get_public_inspection_fee_config: { Args: { _property_id: string }; Returns: Json; };
      decide_tenant_inspection_request: { Args: { _booking_id: string; _decision: string; _proposed_at?: string | null }; Returns: Database["public"]["Tables"]["inspection_bookings"]["Row"]; };
      decide_tenant_inspection_request_v2: { Args: { _booking_id: string; _decision: string; _proposed_at?: string | null; _manager_message?: string | null }; Returns: Database["public"]["Tables"]["inspection_bookings"]["Row"]; };
      accept_proposed_inspection_time: { Args: { _booking_id: string }; Returns: Database["public"]["Tables"]["inspection_bookings"]["Row"]; };
      mark_inspection_qr_scanned: { Args: { _booking_id: string; _agent_user_id: string }; Returns: Database["public"]["Tables"]["inspection_bookings"]["Row"]; };
      confirm_inspection_attendance: { Args: { _booking_id: string }; Returns: Database["public"]["Tables"]["inspection_bookings"]["Row"]; };
      report_inspection_dispute: { Args: { _booking_id: string; _reason: string }; Returns: Database["public"]["Tables"]["inspection_bookings"]["Row"]; };
      admin_set_user_role: {
        Args: {
          _user_id: string;
          _role: Database["public"]["Enums"]["app_role"];
          _grant: boolean;
        };
        Returns: undefined;
      };
      admin_moderate_property: {
        Args: {
          _property_id: string;
          _status: Database["public"]["Enums"]["property_status"];
          _reason?: string | null;
        };
        Returns: undefined;
      };
      admin_review_property_authorization: {
        Args: {
          _authorization_id: string;
          _status: Database["public"]["Enums"]["authorization_status"];
          _reason?: string | null;
        };
        Returns: undefined;
      };
    };
    Enums: {
      app_role: "tenant" | "agent" | "landlord" | "artisan" | "admin";
      verification_status: "unverified" | "pending" | "verified" | "rejected";
      verification_type: "identity" | "agent";
      property_purpose: "rent" | "sale";
      property_type:
        | "apartment"
        | "house"
        | "duplex"
        | "bungalow"
        | "land"
        | "commercial"
        | "other";
      property_status:
        | "draft"
        | "pending_review"
        | "published"
        | "rented"
        | "sold"
        | "rejected"
        | "archived";
      representative_role:
        | "agent"
        | "manager"
        | "landlord_representative"
        | "other";
      representative_status: "pending" | "active" | "revoked";
      authorization_method:
        | "landlord_authorization"
        | "ownership_document"
        | "management_agreement"
        | "other";
      authorization_status: "unverified" | "pending" | "verified" | "rejected";
      media_type: "image" | "video";
      media_status: "pending" | "approved" | "rejected";
    };
    CompositeTypes: {};
  };
};
