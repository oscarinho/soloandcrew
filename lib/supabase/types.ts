
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "access_grant": {
                  Row: {
                    "created_at": string,"granted_by": string,"id": string,"membership_id": string,"resource_id": string,"resource_type": Database["public"]['Enums']["resource_type"],"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"granted_by": string,"id"?: string,"membership_id": string,"resource_id": string,"resource_type": Database["public"]['Enums']["resource_type"],"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"granted_by"?: string,"id"?: string,"membership_id"?: string,"resource_id"?: string,"resource_type"?: Database["public"]['Enums']["resource_type"],"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "access_grant_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "access_grant_workspace_id_membership_id_fkey"
      columns: ["workspace_id","membership_id"]
isOneToOne: false
      referencedRelation: "membership"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"agent_grant": {
                  Row: {
                    "created_at": string,"created_by": string,"expires_at": string | null,"id": string,"name": string,"oauth_client_id": string | null,"on_behalf_of": string,"revoked_at": string | null,"scopes": (string)[],"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"expires_at"?: string | null,"id"?: string,"name": string,"oauth_client_id"?: string | null,"on_behalf_of": string,"revoked_at"?: string | null,"scopes"?: (string)[],"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"expires_at"?: string | null,"id"?: string,"name"?: string,"oauth_client_id"?: string | null,"on_behalf_of"?: string,"revoked_at"?: string | null,"scopes"?: (string)[],"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "agent_grant_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "agent_grant_workspace_id_on_behalf_of_fkey"
      columns: ["workspace_id","on_behalf_of"]
isOneToOne: false
      referencedRelation: "membership"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"approval_delegation": {
                  Row: {
                    "created_at": string,"delegate_membership_id": string,"granted_by": string,"id": string,"proposal_type": string,"revoked_at": string | null,"valid_from": string,"valid_until": string | null,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"delegate_membership_id": string,"granted_by": string,"id"?: string,"proposal_type": string,"revoked_at"?: string | null,"valid_from"?: string,"valid_until"?: string | null,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"delegate_membership_id"?: string,"granted_by"?: string,"id"?: string,"proposal_type"?: string,"revoked_at"?: string | null,"valid_from"?: string,"valid_until"?: string | null,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "approval_delegation_workspace_id_delegate_membership_id_fkey"
      columns: ["workspace_id","delegate_membership_id"]
isOneToOne: false
      referencedRelation: "membership"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "approval_delegation_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_event": {
                  Row: {
                    "action": string,"actor_type": Database["public"]['Enums']["actor_type"],"actor_user_id": string | null,"agent_grant_id": string | null,"created_at": string,"id": number,"membership_id": string | null,"metadata": NonNullable<Json>,"target_id": string | null,"target_table": string | null,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_type": Database["public"]['Enums']["actor_type"],"actor_user_id"?: string | null,"agent_grant_id"?: string | null,"created_at"?: string,"id"?: never,"membership_id"?: string | null,"metadata"?: NonNullable<Json>,"target_id"?: string | null,"target_table"?: string | null,"workspace_id": string
                  }
                  Update: {
                    "action"?: string,"actor_type"?: Database["public"]['Enums']["actor_type"],"actor_user_id"?: string | null,"agent_grant_id"?: string | null,"created_at"?: string,"id"?: never,"membership_id"?: string | null,"metadata"?: NonNullable<Json>,"target_id"?: string | null,"target_table"?: string | null,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_event_workspace_id_agent_grant_id_fkey"
      columns: ["workspace_id","agent_grant_id"]
isOneToOne: false
      referencedRelation: "agent_grant"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "audit_event_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "audit_event_workspace_id_membership_id_fkey"
      columns: ["workspace_id","membership_id"]
isOneToOne: false
      referencedRelation: "membership"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"board": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"created_by": string | null,"description": string | null,"id": string,"name": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"id"?: string,"name": string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"id"?: string,"name"?: string,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "board_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"board_card": {
                  Row: {
                    "archived_at": string | null,"board_id": string,"created_at": string,"created_by": string | null,"description": string | null,"due_on": string | null,"id": string,"labels": (string)[],"list_id": string,"position": number,"task_id": string | null,"title": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"board_id": string,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"due_on"?: string | null,"id"?: string,"labels"?: (string)[],"list_id": string,"position": number,"task_id"?: string | null,"title": string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"board_id"?: string,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"due_on"?: string | null,"id"?: string,"labels"?: (string)[],"list_id"?: string,"position"?: number,"task_id"?: string | null,"title"?: string,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "board_card_board_fkey"
      columns: ["workspace_id","board_id"]
isOneToOne: false
      referencedRelation: "board"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "board_card_list_fkey"
      columns: ["list_id","board_id"]
isOneToOne: false
      referencedRelation: "board_list"
      referencedColumns: ["id","board_id"]
    },{
      foreignKeyName: "board_card_task_fkey"
      columns: ["workspace_id","task_id"]
isOneToOne: false
      referencedRelation: "task"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"board_list": {
                  Row: {
                    "board_id": string,"created_at": string,"id": string,"name": string,"position": number,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "board_id": string,"created_at"?: string,"id"?: string,"name": string,"position": number,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "board_id"?: string,"created_at"?: string,"id"?: string,"name"?: string,"position"?: number,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "board_list_board_fkey"
      columns: ["workspace_id","board_id"]
isOneToOne: false
      referencedRelation: "board"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"brand_kit_version": {
                  Row: {
                    "approved_at": string | null,"approved_by": string | null,"avoid": (string)[],"colors": NonNullable<Json>,"created_at": string,"created_by": string | null,"fonts": NonNullable<Json>,"id": string,"logo_paths": (string)[],"status": string,"updated_at": string,"version": number,"voice": string | null,"voice_examples": (string)[],"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"avoid"?: (string)[],"colors"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"fonts"?: NonNullable<Json>,"id"?: string,"logo_paths"?: (string)[],"status"?: string,"updated_at"?: string,"version"?: number,"voice"?: string | null,"voice_examples"?: (string)[],"workspace_id": string
                  }
                  Update: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"avoid"?: (string)[],"colors"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"fonts"?: NonNullable<Json>,"id"?: string,"logo_paths"?: (string)[],"status"?: string,"updated_at"?: string,"version"?: number,"voice"?: string | null,"voice_examples"?: (string)[],"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "brand_kit_version_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"brand_profile": {
                  Row: {
                    "avoid": (string)[],"contact_email": string | null,"created_at": string,"created_by": string | null,"domain": string | null,"id": string,"is_default": boolean,"kind": string,"name": string,"slug": string,"updated_at": string,"voice": string | null,"voice_examples": (string)[],"workspace_email": string | null,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avoid"?: (string)[],"contact_email"?: string | null,"created_at"?: string,"created_by"?: string | null,"domain"?: string | null,"id"?: string,"is_default"?: boolean,"kind"?: string,"name": string,"slug": string,"updated_at"?: string,"voice"?: string | null,"voice_examples"?: (string)[],"workspace_email"?: string | null,"workspace_id": string
                  }
                  Update: {
                    "avoid"?: (string)[],"contact_email"?: string | null,"created_at"?: string,"created_by"?: string | null,"domain"?: string | null,"id"?: string,"is_default"?: boolean,"kind"?: string,"name"?: string,"slug"?: string,"updated_at"?: string,"voice"?: string | null,"voice_examples"?: (string)[],"workspace_email"?: string | null,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "brand_profile_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"change_proposal": {
                  Row: {
                    "applied_at": string | null,"applied_ref": string | null,"created_at": string,"decided_at": string | null,"decided_by": string | null,"id": string,"payload": NonNullable<Json>,"proposal_type": string,"proposed_by": string,"proposed_via_agent_grant": string | null,"resource_id": string,"resource_type": Database["public"]['Enums']["resource_type"],"status": Database["public"]['Enums']["proposal_status"],"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "applied_at"?: string | null,"applied_ref"?: string | null,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"id"?: string,"payload"?: NonNullable<Json>,"proposal_type": string,"proposed_by": string,"proposed_via_agent_grant"?: string | null,"resource_id": string,"resource_type": Database["public"]['Enums']["resource_type"],"status"?: Database["public"]['Enums']["proposal_status"],"workspace_id": string
                  }
                  Update: {
                    "applied_at"?: string | null,"applied_ref"?: string | null,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"id"?: string,"payload"?: NonNullable<Json>,"proposal_type"?: string,"proposed_by"?: string,"proposed_via_agent_grant"?: string | null,"resource_id"?: string,"resource_type"?: Database["public"]['Enums']["resource_type"],"status"?: Database["public"]['Enums']["proposal_status"],"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "change_proposal_workspace_id_decided_by_fkey"
      columns: ["workspace_id","decided_by"]
isOneToOne: false
      referencedRelation: "membership"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "change_proposal_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "change_proposal_workspace_id_proposed_by_fkey"
      columns: ["workspace_id","proposed_by"]
isOneToOne: false
      referencedRelation: "membership"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "change_proposal_workspace_id_proposed_via_agent_grant_fkey"
      columns: ["workspace_id","proposed_via_agent_grant"]
isOneToOne: false
      referencedRelation: "agent_grant"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"company": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"name": string,"notes": string | null,"updated_at": string,"website": string | null,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"name": string,"notes"?: string | null,"updated_at"?: string,"website"?: string | null,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"name"?: string,"notes"?: string | null,"updated_at"?: string,"website"?: string | null,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "company_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"contact": {
                  Row: {
                    "company_id": string | null,"created_at": string,"created_by": string | null,"email": string | null,"full_name": string,"id": string,"notes": string | null,"phone": string | null,"source": string | null,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"full_name": string,"id"?: string,"notes"?: string | null,"phone"?: string | null,"source"?: string | null,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"full_name"?: string,"id"?: string,"notes"?: string | null,"phone"?: string | null,"source"?: string | null,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contact_workspace_id_company_id_fkey"
      columns: ["workspace_id","company_id"]
isOneToOne: false
      referencedRelation: "company"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "contact_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"content_piece": {
                  Row: {
                    "approved_at": string | null,"approved_by": string | null,"body": string,"brand_profile_id": string | null,"channel": string,"company_id": string | null,"created_at": string,"created_by": string | null,"id": string,"opportunity_id": string | null,"planned_for": string | null,"published_at": string | null,"published_url": string | null,"status": Database["public"]['Enums']["content_status"],"timezone": string,"title": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"body"?: string,"brand_profile_id"?: string | null,"channel"?: string,"company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"opportunity_id"?: string | null,"planned_for"?: string | null,"published_at"?: string | null,"published_url"?: string | null,"status"?: Database["public"]['Enums']["content_status"],"timezone"?: string,"title": string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"body"?: string,"brand_profile_id"?: string | null,"channel"?: string,"company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"opportunity_id"?: string | null,"planned_for"?: string | null,"published_at"?: string | null,"published_url"?: string | null,"status"?: Database["public"]['Enums']["content_status"],"timezone"?: string,"title"?: string,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "content_piece_brand_profile_fk"
      columns: ["workspace_id","brand_profile_id"]
isOneToOne: false
      referencedRelation: "brand_profile"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "content_piece_workspace_id_company_id_fkey"
      columns: ["workspace_id","company_id"]
isOneToOne: false
      referencedRelation: "company"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "content_piece_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "content_piece_workspace_id_opportunity_id_fkey"
      columns: ["workspace_id","opportunity_id"]
isOneToOne: false
      referencedRelation: "opportunity"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"design": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"created_by": string | null,"document": NonNullable<Json>,"height": number,"id": string,"preset": string,"title": string,"updated_at": string,"updated_by": string | null,"version": number,"width": number,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"document": NonNullable<Json>,"height": number,"id"?: string,"preset": string,"title": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"width": number,"workspace_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"document"?: NonNullable<Json>,"height"?: number,"id"?: string,"preset"?: string,"title"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"width"?: number,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "design_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"design_template": {
                  Row: {
                    "created_at": string,"created_by": string | null,"document": NonNullable<Json>,"height": number,"id": string,"name": string,"preset": string,"updated_at": string,"width": number,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"document": NonNullable<Json>,"height": number,"id"?: string,"name": string,"preset": string,"updated_at"?: string,"width": number,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"document"?: NonNullable<Json>,"height"?: number,"id"?: string,"name"?: string,"preset"?: string,"updated_at"?: string,"width"?: number,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "design_template_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"doc": {
                  Row: {
                    "archived_at": string | null,"content": NonNullable<Json>,"created_at": string,"created_by": string | null,"icon": string | null,"id": string,"import_key": string | null,"parent_id": string | null,"position": number,"search_tsv": unknown,"tags": (string)[],"title": string,"updated_at": string,"updated_by": string | null,"version": number,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"content"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"icon"?: string | null,"id"?: string,"import_key"?: string | null,"parent_id"?: string | null,"position"?: number,"search_tsv"?: unknown,"tags"?: (string)[],"title"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"workspace_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"content"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"icon"?: string | null,"id"?: string,"import_key"?: string | null,"parent_id"?: string | null,"position"?: number,"search_tsv"?: unknown,"tags"?: (string)[],"title"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "doc_parent_fkey"
      columns: ["workspace_id","parent_id"]
isOneToOne: false
      referencedRelation: "doc"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "doc_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"gen_credential": {
                  Row: {
                    "base_url": string,"created_at": string,"created_by": string | null,"id": string,"key_last4": string,"provider": Database["public"]['Enums']["gen_provider"],"updated_at": string,"vault_secret_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "base_url"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"key_last4": string,"provider": Database["public"]['Enums']["gen_provider"],"updated_at"?: string,"vault_secret_id": string,"workspace_id": string
                  }
                  Update: {
                    "base_url"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"key_last4"?: string,"provider"?: Database["public"]['Enums']["gen_provider"],"updated_at"?: string,"vault_secret_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "gen_credential_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"gen_output": {
                  Row: {
                    "body": string,"created_at": string,"created_by": string | null,"file_name": string | null,"generation_meta": NonNullable<Json>,"id": string,"kind": Database["public"]['Enums']["gen_kind"],"media_asset_id": string | null,"mime_type": string | null,"model": string,"provider": Database["public"]['Enums']["gen_provider"],"storage_path": string | null,"title": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string,"created_at"?: string,"created_by"?: string | null,"file_name"?: string | null,"generation_meta"?: NonNullable<Json>,"id"?: string,"kind": Database["public"]['Enums']["gen_kind"],"media_asset_id"?: string | null,"mime_type"?: string | null,"model": string,"provider": Database["public"]['Enums']["gen_provider"],"storage_path"?: string | null,"title": string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"created_by"?: string | null,"file_name"?: string | null,"generation_meta"?: NonNullable<Json>,"id"?: string,"kind"?: Database["public"]['Enums']["gen_kind"],"media_asset_id"?: string | null,"mime_type"?: string | null,"model"?: string,"provider"?: Database["public"]['Enums']["gen_provider"],"storage_path"?: string | null,"title"?: string,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "gen_output_media_asset_fkey"
      columns: ["workspace_id","media_asset_id"]
isOneToOne: false
      referencedRelation: "media_asset"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "gen_output_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"gen_usage": {
                  Row: {
                    "created_at": string,"created_by": string | null,"credential_id": string | null,"error_code": string | null,"id": string,"input_tokens": number | null,"kind": Database["public"]['Enums']["gen_kind"],"model": string,"output_tokens": number | null,"prompt_chars": number,"provider": Database["public"]['Enums']["gen_provider"],"status": string,"units": number | null,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"credential_id"?: string | null,"error_code"?: string | null,"id"?: string,"input_tokens"?: number | null,"kind": Database["public"]['Enums']["gen_kind"],"model": string,"output_tokens"?: number | null,"prompt_chars": number,"provider": Database["public"]['Enums']["gen_provider"],"status": string,"units"?: number | null,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"credential_id"?: string | null,"error_code"?: string | null,"id"?: string,"input_tokens"?: number | null,"kind"?: Database["public"]['Enums']["gen_kind"],"model"?: string,"output_tokens"?: number | null,"prompt_chars"?: number,"provider"?: Database["public"]['Enums']["gen_provider"],"status"?: string,"units"?: number | null,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "gen_usage_credential_fkey"
      columns: ["workspace_id","credential_id"]
isOneToOne: false
      referencedRelation: "gen_credential"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "gen_usage_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"identity_consent": {
                  Row: {
                    "decided_at": string,"granted": boolean,"id": string,"owner_membership_id": string,"purpose": Database["public"]['Enums']["identity_purpose"],"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "decided_at"?: string,"granted": boolean,"id"?: string,"owner_membership_id": string,"purpose": Database["public"]['Enums']["identity_purpose"],"workspace_id": string
                  }
                  Update: {
                    "decided_at"?: string,"granted"?: boolean,"id"?: string,"owner_membership_id"?: string,"purpose"?: Database["public"]['Enums']["identity_purpose"],"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "identity_consent_owner_fkey"
      columns: ["workspace_id","owner_membership_id"]
isOneToOne: false
      referencedRelation: "membership"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "identity_consent_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"identity_item": {
                  Row: {
                    "captured_on": string | null,"created_at": string,"duration_seconds": number | null,"file_name": string,"id": string,"kind": Database["public"]['Enums']["identity_kind"],"label": string,"mime_type": string,"notes": string | null,"owner_membership_id": string,"size_bytes": number,"storage_path": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "captured_on"?: string | null,"created_at"?: string,"duration_seconds"?: number | null,"file_name": string,"id"?: string,"kind": Database["public"]['Enums']["identity_kind"],"label": string,"mime_type": string,"notes"?: string | null,"owner_membership_id": string,"size_bytes": number,"storage_path": string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "captured_on"?: string | null,"created_at"?: string,"duration_seconds"?: number | null,"file_name"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["identity_kind"],"label"?: string,"mime_type"?: string,"notes"?: string | null,"owner_membership_id"?: string,"size_bytes"?: number,"storage_path"?: string,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "identity_item_owner_fkey"
      columns: ["workspace_id","owner_membership_id"]
isOneToOne: false
      referencedRelation: "membership"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "identity_item_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"import_batch": {
                  Row: {
                    "batch_key": string,"created_at": string,"created_by": string | null,"created_count": number,"id": string,"row_count": number,"source": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_key": string,"created_at"?: string,"created_by"?: string | null,"created_count": number,"id"?: string,"row_count": number,"source"?: string,"workspace_id": string
                  }
                  Update: {
                    "batch_key"?: string,"created_at"?: string,"created_by"?: string | null,"created_count"?: number,"id"?: string,"row_count"?: number,"source"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "import_batch_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"interaction": {
                  Row: {
                    "channel": string | null,"contact_id": string,"created_at": string,"created_by": string | null,"evidence_type": Database["public"]['Enums']["evidence_type"],"id": string,"occurred_at": string,"opportunity_id": string | null,"outcome": string | null,"summary": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel"?: string | null,"contact_id": string,"created_at"?: string,"created_by"?: string | null,"evidence_type"?: Database["public"]['Enums']["evidence_type"],"id"?: string,"occurred_at"?: string,"opportunity_id"?: string | null,"outcome"?: string | null,"summary": string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "channel"?: string | null,"contact_id"?: string,"created_at"?: string,"created_by"?: string | null,"evidence_type"?: Database["public"]['Enums']["evidence_type"],"id"?: string,"occurred_at"?: string,"opportunity_id"?: string | null,"outcome"?: string | null,"summary"?: string,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "interaction_workspace_id_contact_id_fkey"
      columns: ["workspace_id","contact_id"]
isOneToOne: false
      referencedRelation: "contact"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "interaction_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "interaction_workspace_id_opportunity_id_fkey"
      columns: ["workspace_id","opportunity_id"]
isOneToOne: false
      referencedRelation: "opportunity"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"invitation": {
                  Row: {
                    "accepted_at": string | null,"created_at": string,"email": string,"expires_at": string,"id": string,"invited_by": string,"role": Database["public"]['Enums']["member_role"],"status": Database["public"]['Enums']["invitation_status"],"token_hash": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"created_at"?: string,"email": string,"expires_at"?: string,"id"?: string,"invited_by": string,"role": Database["public"]['Enums']["member_role"],"status"?: Database["public"]['Enums']["invitation_status"],"token_hash": string,"workspace_id": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"created_at"?: string,"email"?: string,"expires_at"?: string,"id"?: string,"invited_by"?: string,"role"?: Database["public"]['Enums']["member_role"],"status"?: Database["public"]['Enums']["invitation_status"],"token_hash"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invitation_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"media_asset": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"created_by": string | null,"description": string | null,"duration_seconds": number | null,"file_name": string,"generation_meta": NonNullable<Json>,"height": number | null,"id": string,"kind": Database["public"]['Enums']["media_kind"],"mime_type": string,"origin": Database["public"]['Enums']["media_origin"],"size_bytes": number,"storage_path": string,"tags": (string)[],"title": string,"updated_at": string,"width": number | null,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"duration_seconds"?: number | null,"file_name": string,"generation_meta"?: NonNullable<Json>,"height"?: number | null,"id"?: string,"kind": Database["public"]['Enums']["media_kind"],"mime_type": string,"origin"?: Database["public"]['Enums']["media_origin"],"size_bytes": number,"storage_path": string,"tags"?: (string)[],"title": string,"updated_at"?: string,"width"?: number | null,"workspace_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"duration_seconds"?: number | null,"file_name"?: string,"generation_meta"?: NonNullable<Json>,"height"?: number | null,"id"?: string,"kind"?: Database["public"]['Enums']["media_kind"],"mime_type"?: string,"origin"?: Database["public"]['Enums']["media_origin"],"size_bytes"?: number,"storage_path"?: string,"tags"?: (string)[],"title"?: string,"updated_at"?: string,"width"?: number | null,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "media_asset_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"membership": {
                  Row: {
                    "created_at": string,"id": string,"role": Database["public"]['Enums']["member_role"],"status": Database["public"]['Enums']["membership_status"],"updated_at": string,"user_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"role": Database["public"]['Enums']["member_role"],"status"?: Database["public"]['Enums']["membership_status"],"updated_at"?: string,"user_id": string,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"role"?: Database["public"]['Enums']["member_role"],"status"?: Database["public"]['Enums']["membership_status"],"updated_at"?: string,"user_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "membership_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"opportunity": {
                  Row: {
                    "amount": number | null,"closed_at": string | null,"company_id": string | null,"contact_id": string | null,"created_at": string,"created_by": string | null,"currency": string | null,"id": string,"lost_reason": string | null,"pause_reason": string | null,"paused_until": string | null,"stage": Database["public"]['Enums']["opportunity_stage"],"title": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: number | null,"closed_at"?: string | null,"company_id"?: string | null,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string | null,"id"?: string,"lost_reason"?: string | null,"pause_reason"?: string | null,"paused_until"?: string | null,"stage"?: Database["public"]['Enums']["opportunity_stage"],"title": string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "amount"?: number | null,"closed_at"?: string | null,"company_id"?: string | null,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string | null,"id"?: string,"lost_reason"?: string | null,"pause_reason"?: string | null,"paused_until"?: string | null,"stage"?: Database["public"]['Enums']["opportunity_stage"],"title"?: string,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "opportunity_workspace_id_company_id_fkey"
      columns: ["workspace_id","company_id"]
isOneToOne: false
      referencedRelation: "company"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "opportunity_workspace_id_contact_id_fkey"
      columns: ["workspace_id","contact_id"]
isOneToOne: false
      referencedRelation: "contact"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "opportunity_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"page": {
                  Row: {
                    "archived_at": string | null,"body_md": string,"company_id": string | null,"created_at": string,"created_by": string | null,"id": string,"tags": (string)[],"title": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"body_md"?: string,"company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"tags"?: (string)[],"title": string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"body_md"?: string,"company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"tags"?: (string)[],"title"?: string,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "page_workspace_id_company_id_fkey"
      columns: ["workspace_id","company_id"]
isOneToOne: false
      referencedRelation: "company"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "page_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"profile": {
                  Row: {
                    "created_at": string,"display_name": string,"timezone": string,"updated_at": string,"user_id": string,"wip_limit": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name": string,"timezone"?: string,"updated_at"?: string,"user_id": string,"wip_limit"?: number
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string,"timezone"?: string,"updated_at"?: string,"user_id"?: string,"wip_limit"?: number
                  }
                  Relationships: [
                    
                  ]
                },"task": {
                  Row: {
                    "assignee_membership_id": string | null,"company_id": string | null,"completed_at": string | null,"contact_id": string | null,"created_at": string,"created_by": string | null,"due_on": string | null,"id": string,"notes": string | null,"opportunity_id": string | null,"started_at": string | null,"status": Database["public"]['Enums']["task_status"],"title": string,"updated_at": string,"value_tag": Database["public"]['Enums']["task_value"] | null,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assignee_membership_id"?: string | null,"company_id"?: string | null,"completed_at"?: string | null,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"due_on"?: string | null,"id"?: string,"notes"?: string | null,"opportunity_id"?: string | null,"started_at"?: string | null,"status"?: Database["public"]['Enums']["task_status"],"title": string,"updated_at"?: string,"value_tag"?: Database["public"]['Enums']["task_value"] | null,"workspace_id": string
                  }
                  Update: {
                    "assignee_membership_id"?: string | null,"company_id"?: string | null,"completed_at"?: string | null,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"due_on"?: string | null,"id"?: string,"notes"?: string | null,"opportunity_id"?: string | null,"started_at"?: string | null,"status"?: Database["public"]['Enums']["task_status"],"title"?: string,"updated_at"?: string,"value_tag"?: Database["public"]['Enums']["task_value"] | null,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "task_workspace_id_assignee_membership_id_fkey"
      columns: ["workspace_id","assignee_membership_id"]
isOneToOne: false
      referencedRelation: "membership"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "task_workspace_id_company_id_fkey"
      columns: ["workspace_id","company_id"]
isOneToOne: false
      referencedRelation: "company"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "task_workspace_id_contact_id_fkey"
      columns: ["workspace_id","contact_id"]
isOneToOne: false
      referencedRelation: "contact"
      referencedColumns: ["workspace_id","id"]
    },{
      foreignKeyName: "task_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_workspace_id_opportunity_id_fkey"
      columns: ["workspace_id","opportunity_id"]
isOneToOne: false
      referencedRelation: "opportunity"
      referencedColumns: ["workspace_id","id"]
    }
                  ]
                },"whiteboard": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"created_by": string | null,"id": string,"scene": NonNullable<Json>,"title": string,"updated_at": string,"updated_by": string | null,"version": number,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"scene"?: NonNullable<Json>,"title": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"workspace_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"scene"?: NonNullable<Json>,"title"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "whiteboard_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace"
      referencedColumns: ["id"]
    }
                  ]
                },"workspace": {
                  Row: {
                    "created_at": string,"created_by": string,"id": string,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"id"?: string,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"id"?: string,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invitation":
{ Args: { "p_token": string }; Returns: string
                           },
"apply_change_proposal":
{ Args: { "p_proposal": string }; Returns: string
                           },
"approve_brand_kit":
{ Args: { "p_version": string }; Returns: number
                           },
"approve_content_piece":
{ Args: { "p_piece": string }; Returns: Database["public"]['Enums']["content_status"]
                           },
"board_card_create_task":
{ Args: { "p_card": string }; Returns: string
                           },
"board_card_link_task":
{ Args: { "p_card": string,"p_task": string }; Returns: undefined
                           },
"board_card_unlink_task":
{ Args: { "p_card": string }; Returns: undefined
                           },
"board_place_card":
{ Args: { "p_before"?: string,"p_board": string,"p_card": string,"p_list": string }; Returns: boolean
                           },
"board_shift_list":
{ Args: { "p_board": string,"p_direction": number,"p_list": string }; Returns: boolean
                           },
"can_access":
{ Args: { "rid": string,"rtype": Database["public"]['Enums']["resource_type"],"ws": string }; Returns: boolean
                           },
"create_invitation":
{ Args: { "p_email": string,"p_role": Database["public"]['Enums']["member_role"],"p_workspace": string }; Returns: string
                           },
"create_personal_token":
{ Args: { "p_days"?: number,"p_name": string,"p_workspace": string }; Returns: string
                           },
"create_personal_token_v2":
{ Args: { "p_can_propose"?: boolean,"p_days"?: number,"p_name": string,"p_workspace": string }; Returns: string
                           },
"create_personal_token_v3":
{ Args: { "p_can_propose"?: boolean,"p_capture_idea"?: boolean,"p_create_draft"?: boolean,"p_create_task"?: boolean,"p_days"?: number,"p_name": string,"p_workspace": string }; Returns: string
                           },
"create_workspace":
{ Args: { "p_name": string }; Returns: string
                           },
"decide_change_proposal":
{ Args: { "p_approve": boolean,"p_proposal": string }; Returns: Database["public"]['Enums']["proposal_status"]
                           },
"doc_blocks_text":
{ Args: { "blocks": Json }; Returns: string
                           },
"gen_complete_image":
{ Args: { "p_model": string,"p_prompt": string,"p_provider": Database["public"]['Enums']["gen_provider"],"p_size": string,"p_workspace": string }; Returns: Json
                           },
"gen_complete_text":
{ Args: { "p_model": string,"p_prompt": string,"p_provider": Database["public"]['Enums']["gen_provider"],"p_workspace": string }; Returns: Json
                           },
"gen_delete_api_key":
{ Args: { "p_provider": Database["public"]['Enums']["gen_provider"],"p_workspace": string }; Returns: undefined
                           },
"gen_discard_image":
{ Args: { "p_id": string,"p_workspace": string }; Returns: undefined
                           },
"gen_record_image":
{ Args: { "p_bytes": number,"p_id": string,"p_meta": Json,"p_mime": string,"p_model": string,"p_title": string,"p_workspace": string }; Returns: string
                           },
"gen_retitle_output":
{ Args: { "p_id": string,"p_title": string,"p_workspace": string }; Returns: boolean
                           },
"gen_save_api_key":
{ Args: { "p_base_url": string,"p_key": string,"p_provider": Database["public"]['Enums']["gen_provider"],"p_workspace": string }; Returns: string
                           },
"has_role":
{ Args: { "roles": (Database["public"]['Enums']["member_role"])[],"ws": string }; Returns: boolean
                           },
"identity_consent_active":
{ Args: { "p_purpose": Database["public"]['Enums']["identity_purpose"] }; Returns: boolean
                           },
"identity_log_view":
{ Args: { "p_item": string }; Returns: string
                           },
"import_contacts":
{ Args: { "p_batch_key": string,"p_rows": Json,"p_workspace": string }; Returns: Json
                           },
"is_member":
{ Args: { "ws": string }; Returns: boolean
                           },
"log_interaction":
{ Args: { "p_complete_task"?: string,"p_contact": string,"p_evidence": string,"p_next_due"?: string,"p_next_title"?: string,"p_opportunity"?: string,"p_outcome": string,"p_stage"?: Database["public"]['Enums']["opportunity_stage"],"p_summary": string }; Returns: Json
                           },
"mcp_capture_idea":
{ Args: { "p_body"?: string,"p_brand_profile"?: string,"p_channel": string,"p_company"?: string,"p_planned_for"?: string,"p_timezone"?: string,"p_title": string,"p_token": string }; Returns: string
                           },
"mcp_create_content_draft":
{ Args: { "p_body"?: string,"p_brand_profile"?: string,"p_channel": string,"p_company"?: string,"p_planned_for"?: string,"p_timezone"?: string,"p_title": string,"p_token": string }; Returns: string
                           },
"mcp_create_task":
{ Args: { "p_company": string,"p_due_on"?: string,"p_notes"?: string,"p_title": string,"p_token": string }; Returns: string
                           },
"mcp_get_context":
{ Args: { "p_token": string }; Returns: Json
                           },
"mcp_get_today":
{ Args: { "p_date"?: string,"p_token": string }; Returns: Json
                           },
"mcp_list_companies":
{ Args: { "p_token": string }; Returns: Json
                           },
"mcp_list_follow_ups":
{ Args: { "p_due_before"?: string,"p_token": string }; Returns: Json
                           },
"mcp_propose_task":
{ Args: { "p_company": string,"p_due_on": string,"p_notes": string,"p_title": string,"p_token": string }; Returns: string
                           },
"mcp_session_capture_idea":
{ Args: { "p_body"?: string,"p_brand_profile"?: string,"p_channel": string,"p_company"?: string,"p_planned_for"?: string,"p_timezone"?: string,"p_title": string }; Returns: string
                           },
"mcp_session_create_content_draft":
{ Args: { "p_body"?: string,"p_brand_profile"?: string,"p_channel": string,"p_company"?: string,"p_planned_for"?: string,"p_timezone"?: string,"p_title": string }; Returns: string
                           },
"mcp_session_create_task":
{ Args: { "p_company": string,"p_due_on"?: string,"p_notes"?: string,"p_title": string }; Returns: string
                           },
"mcp_session_get_context":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"mcp_session_get_today":
{ Args: { "p_date"?: string }; Returns: Json
                           },
"mcp_session_list_companies":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"mcp_session_list_follow_ups":
{ Args: { "p_due_before"?: string }; Returns: Json
                           },
"mcp_session_propose_task":
{ Args: { "p_company": string,"p_due_on": string,"p_notes": string,"p_title": string }; Returns: string
                           },
"oauth_grant_create":
{ Args: { "p_can_propose": boolean,"p_capture_idea"?: boolean,"p_client_id": string,"p_client_name": string,"p_create_draft"?: boolean,"p_create_task"?: boolean,"p_workspace": string }; Returns: string
                           },
"revoke_invitation":
{ Args: { "p_invitation": string }; Returns: undefined
                           },
"revoke_member":
{ Args: { "p_membership": string }; Returns: undefined
                           },
"save_design":
{ Args: { "p_document": Json,"p_expected_version": number,"p_id": string,"p_title": string }; Returns: number
                           },
"save_doc":
{ Args: { "p_content": Json,"p_expected_version": number,"p_id": string,"p_title": string }; Returns: number
                           },
"save_whiteboard":
{ Args: { "p_expected_version": number,"p_id": string,"p_scene": Json }; Returns: number
                           },
"set_member_role":
{ Args: { "p_membership": string,"p_role": Database["public"]['Enums']["member_role"] }; Returns: undefined
                           },
"task_metrics":
{ Args: { "p_weeks"?: number,"p_workspace": string }; Returns: Json
                           }
          }
          Enums: {
            "actor_type": "person"|"agent","content_status": "idea"|"borrador"|"revision"|"aprobado"|"publicado","evidence_type": "observed"|"self_reported"|"measured","gen_kind": "text"|"image","gen_provider": "openai_compatible"|"anthropic"|"xai"|"google"|"elevenlabs","identity_kind": "photo"|"video"|"voice","identity_purpose": "avatar_visual"|"voice_clone"|"reference_only","invitation_status": "pending"|"accepted"|"revoked"|"expired","media_kind": "image"|"video"|"audio","media_origin": "uploaded"|"generated"|"imported","member_role": "owner"|"employee"|"contractor"|"viewer","membership_status": "invited"|"active"|"revoked","opportunity_stage": "contacto"|"conversacion"|"propuesta"|"ganada"|"perdida","proposal_status": "pending"|"approved"|"rejected","resource_type": "client"|"project","task_status": "pendiente"|"en_curso"|"hecho","task_value": "vende"|"construye"|"mantiene"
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
            "actor_type": ["person", "agent"],"content_status": ["idea", "borrador", "revision", "aprobado", "publicado"],"evidence_type": ["observed", "self_reported", "measured"],"gen_kind": ["text", "image"],"gen_provider": ["openai_compatible", "anthropic", "xai", "google", "elevenlabs"],"identity_kind": ["photo", "video", "voice"],"identity_purpose": ["avatar_visual", "voice_clone", "reference_only"],"invitation_status": ["pending", "accepted", "revoked", "expired"],"media_kind": ["image", "video", "audio"],"media_origin": ["uploaded", "generated", "imported"],"member_role": ["owner", "employee", "contractor", "viewer"],"membership_status": ["invited", "active", "revoked"],"opportunity_stage": ["contacto", "conversacion", "propuesta", "ganada", "perdida"],"proposal_status": ["pending", "approved", "rejected"],"resource_type": ["client", "project"],"task_status": ["pendiente", "en_curso", "hecho"],"task_value": ["vende", "construye", "mantiene"]
          }
        }
} as const
