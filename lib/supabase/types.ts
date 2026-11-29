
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
                    "created_at": string,"created_by": string,"expires_at": string | null,"id": string,"name": string,"on_behalf_of": string,"revoked_at": string | null,"scopes": (string)[],"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"expires_at"?: string | null,"id"?: string,"name": string,"on_behalf_of": string,"revoked_at"?: string | null,"scopes"?: (string)[],"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"expires_at"?: string | null,"id"?: string,"name"?: string,"on_behalf_of"?: string,"revoked_at"?: string | null,"scopes"?: (string)[],"workspace_id"?: string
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
                },"change_proposal": {
                  Row: {
                    "created_at": string,"decided_at": string | null,"decided_by": string | null,"id": string,"payload": NonNullable<Json>,"proposal_type": string,"proposed_by": string,"proposed_via_agent_grant": string | null,"resource_id": string,"resource_type": Database["public"]['Enums']["resource_type"],"status": Database["public"]['Enums']["proposal_status"],"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"id"?: string,"payload"?: NonNullable<Json>,"proposal_type": string,"proposed_by": string,"proposed_via_agent_grant"?: string | null,"resource_id": string,"resource_type": Database["public"]['Enums']["resource_type"],"status"?: Database["public"]['Enums']["proposal_status"],"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"id"?: string,"payload"?: NonNullable<Json>,"proposal_type"?: string,"proposed_by"?: string,"proposed_via_agent_grant"?: string | null,"resource_id"?: string,"resource_type"?: Database["public"]['Enums']["resource_type"],"status"?: Database["public"]['Enums']["proposal_status"],"workspace_id"?: string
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
                    "approved_at": string | null,"approved_by": string | null,"body": string,"channel": string,"company_id": string | null,"created_at": string,"created_by": string | null,"id": string,"opportunity_id": string | null,"planned_for": string | null,"published_at": string | null,"published_url": string | null,"status": Database["public"]['Enums']["content_status"],"timezone": string,"title": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"body"?: string,"channel"?: string,"company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"opportunity_id"?: string | null,"planned_for"?: string | null,"published_at"?: string | null,"published_url"?: string | null,"status"?: Database["public"]['Enums']["content_status"],"timezone"?: string,"title": string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"body"?: string,"channel"?: string,"company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"opportunity_id"?: string | null,"planned_for"?: string | null,"published_at"?: string | null,"published_url"?: string | null,"status"?: Database["public"]['Enums']["content_status"],"timezone"?: string,"title"?: string,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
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
                    "archived_at": string | null,"body_md": string,"company_id": string | null,"created_at": string,"created_by": string | null,"id": string,"tags": string[],"title": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"body_md"?: string,"company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"tags"?: string[],"title": string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"body_md"?: string,"company_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"tags"?: string[],"title"?: string,"updated_at"?: string,"workspace_id"?: string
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
                    "created_at": string,"display_name": string,"timezone": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name": string,"timezone"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string,"timezone"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [

                  ]
                },"task": {
                  Row: {
                    "assignee_membership_id": string | null,"company_id": string | null,"completed_at": string | null,"contact_id": string | null,"created_at": string,"created_by": string | null,"due_on": string | null,"id": string,"notes": string | null,"opportunity_id": string | null,"status": Database["public"]['Enums']["task_status"],"title": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assignee_membership_id"?: string | null,"company_id"?: string | null,"completed_at"?: string | null,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"due_on"?: string | null,"id"?: string,"notes"?: string | null,"opportunity_id"?: string | null,"status"?: Database["public"]['Enums']["task_status"],"title": string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "assignee_membership_id"?: string | null,"company_id"?: string | null,"completed_at"?: string | null,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"due_on"?: string | null,"id"?: string,"notes"?: string | null,"opportunity_id"?: string | null,"status"?: Database["public"]['Enums']["task_status"],"title"?: string,"updated_at"?: string,"workspace_id"?: string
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
            "approve_brand_kit":
{ Args: { "p_version": string }; Returns: number
                           },
"approve_content_piece":
{ Args: { "p_piece": string }; Returns: Database["public"]['Enums']["content_status"]
                           },
"can_access":
{ Args: { "rid": string,"rtype": Database["public"]['Enums']["resource_type"],"ws": string }; Returns: boolean
                           },
"create_personal_token":
{ Args: { "p_days"?: number,"p_name": string,"p_workspace": string }; Returns: string
                           },
"create_workspace":
{ Args: { "p_name": string }; Returns: string
                           },
"decide_change_proposal":
{ Args: { "p_approve": boolean,"p_proposal": string }; Returns: Database["public"]['Enums']["proposal_status"]
                           },
"has_role":
{ Args: { "roles": (Database["public"]['Enums']["member_role"])[],"ws": string }; Returns: boolean
                           },
"is_member":
{ Args: { "ws": string }; Returns: boolean
                           },
"log_interaction":
{ Args: { "p_complete_task"?: string,"p_contact": string,"p_evidence": string,"p_next_due"?: string,"p_next_title"?: string,"p_opportunity"?: string,"p_outcome": string,"p_stage"?: Database["public"]['Enums']["opportunity_stage"],"p_summary": string }; Returns: Json
                           },
"mcp_get_context":
{ Args: { "p_token": string }; Returns: Json
                           },
"mcp_get_today":
{ Args: { "p_date"?: string,"p_token": string }; Returns: Json
                           },
"mcp_list_follow_ups":
{ Args: { "p_due_before"?: string,"p_token": string }; Returns: Json
                           }
          }
          Enums: {
            "actor_type": "person"|"agent","content_status": "idea"|"borrador"|"revision"|"aprobado"|"publicado","evidence_type": "observed"|"self_reported"|"measured","invitation_status": "pending"|"accepted"|"revoked"|"expired","member_role": "owner"|"employee"|"contractor"|"viewer","membership_status": "invited"|"active"|"revoked","opportunity_stage": "contacto"|"conversacion"|"propuesta"|"ganada"|"perdida","proposal_status": "pending"|"approved"|"rejected","resource_type": "client"|"project","task_status": "pendiente"|"en_curso"|"hecho"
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
            "actor_type": ["person", "agent"],"content_status": ["idea", "borrador", "revision", "aprobado", "publicado"],"evidence_type": ["observed", "self_reported", "measured"],"invitation_status": ["pending", "accepted", "revoked", "expired"],"member_role": ["owner", "employee", "contractor", "viewer"],"membership_status": ["invited", "active", "revoked"],"opportunity_stage": ["contacto", "conversacion", "propuesta", "ganada", "perdida"],"proposal_status": ["pending", "approved", "rejected"],"resource_type": ["client", "project"],"task_status": ["pendiente", "en_curso", "hecho"]
          }
        }
} as const
