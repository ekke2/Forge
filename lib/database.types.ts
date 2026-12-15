export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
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
      activity: {
        Row: {
          actor_avatar_url: string | null
          actor_id: string | null
          actor_login: string | null
          dedupe_key: string | null
          id: string
          object_ref: string | null
          object_type: string
          occurred_at: string
          project_id: string
          source: Database["public"]["Enums"]["activity_source"]
          summary: string
          title: string | null
          url: string | null
          verb: string
        }
        Insert: {
          actor_avatar_url?: string | null
          actor_id?: string | null
          actor_login?: string | null
          dedupe_key?: string | null
          id?: string
          object_ref?: string | null
          object_type: string
          occurred_at?: string
          project_id: string
          source: Database["public"]["Enums"]["activity_source"]
          summary: string
          title?: string | null
          url?: string | null
          verb: string
        }
        Update: {
          actor_avatar_url?: string | null
          actor_id?: string | null
          actor_login?: string | null
          dedupe_key?: string | null
          id?: string
          object_ref?: string | null
          object_type?: string
          occurred_at?: string
          project_id?: string
          source?: Database["public"]["Enums"]["activity_source"]
          summary?: string
          title?: string | null
          url?: string | null
          verb?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      app_tasks: {
        Row: {
          stage_id: string | null
          target_date: string | null
          claimed_at: string | null
          open_to_claim: boolean
          assignee_id: string | null
          completed_at: string | null
          created_at: string
          creator_id: string
          description: string | null
          due_date: string | null
          id: string
          linked_issue_number: number | null
          position: number
          priority: Database["public"]["Enums"]["task_priority"]
          project_id: string
          status: Database["public"]["Enums"]["workflow_status"]
          team_id: string | null
          title: string
          updated_at: string
        }
        Insert: {
          stage_id?: string | null
          target_date?: string | null
          claimed_at?: string | null
          open_to_claim?: boolean
          assignee_id?: string | null
          completed_at?: string | null
          created_at?: string
          creator_id: string
          description?: string | null
          due_date?: string | null
          id?: string
          linked_issue_number?: number | null
          position?: number
          priority?: Database["public"]["Enums"]["task_priority"]
          project_id: string
          status?: Database["public"]["Enums"]["workflow_status"]
          team_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          stage_id?: string | null
          target_date?: string | null
          claimed_at?: string | null
          open_to_claim?: boolean
          assignee_id?: string | null
          completed_at?: string | null
          created_at?: string
          creator_id?: string
          description?: string | null
          due_date?: string | null
          id?: string
          linked_issue_number?: number | null
          position?: number
          priority?: Database["public"]["Enums"]["task_priority"]
          project_id?: string
          status?: Database["public"]["Enums"]["workflow_status"]
          team_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_tasks_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "project_stages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "app_tasks_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "app_tasks_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "app_tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      commits_cache: {
        Row: {
          additions: number | null
          author_avatar_url: string | null
          author_login: string | null
          author_name: string | null
          authored_at: string | null
          deletions: number | null
          html_url: string | null
          id: string
          message: string
          project_id: string
          sha: string
          synced_at: string
        }
        Insert: {
          additions?: number | null
          author_avatar_url?: string | null
          author_login?: string | null
          author_name?: string | null
          authored_at?: string | null
          deletions?: number | null
          html_url?: string | null
          id?: string
          message: string
          project_id: string
          sha: string
          synced_at?: string
        }
        Update: {
          additions?: number | null
          author_avatar_url?: string | null
          author_login?: string | null
          author_name?: string | null
          authored_at?: string | null
          deletions?: number | null
          html_url?: string | null
          id?: string
          message?: string
          project_id?: string
          sha?: string
          synced_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "commits_cache_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      contribution_stats_cache: {
        Row: {
          commits: number
          id: string
          issues_closed: number
          member_avatar_url: string | null
          member_login: string
          period: string
          project_id: string
          prs_merged: number
          prs_opened: number
          reviews: number
          synced_at: string
        }
        Insert: {
          commits?: number
          id?: string
          issues_closed?: number
          member_avatar_url?: string | null
          member_login: string
          period?: string
          project_id: string
          prs_merged?: number
          prs_opened?: number
          reviews?: number
          synced_at?: string
        }
        Update: {
          commits?: number
          id?: string
          issues_closed?: number
          member_avatar_url?: string | null
          member_login?: string
          period?: string
          project_id?: string
          prs_merged?: number
          prs_opened?: number
          reviews?: number
          synced_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contribution_stats_cache_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      expectation_conditions: {
        Row: {
          body: string
          created_at: string
          expectation_id: string
          id: string
          position: number
          ticked_at: string | null
          ticked_by: string | null
        }
        Insert: {
          body: string
          created_at?: string
          expectation_id: string
          id?: string
          position?: number
          ticked_at?: string | null
          ticked_by?: string | null
        }
        Update: {
          body?: string
          created_at?: string
          expectation_id?: string
          id?: string
          position?: number
          ticked_at?: string | null
          ticked_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expectation_conditions_expectation_id_fkey"
            columns: ["expectation_id"]
            isOneToOne: false
            referencedRelation: "work_expectations"
            referencedColumns: ["id"]
          },
        ]
      }
      github_mock_overrides: {
        Row: {
          created_at: string
          id: string
          kind: string
          number: number
          payload: Json
          project_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          kind: string
          number: number
          payload: Json
          project_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          number?: number
          payload?: Json
          project_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "github_mock_overrides_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      github_tokens: {
        Row: {
          access_token: string
          refresh_token: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          access_token: string
          refresh_token?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token?: string
          refresh_token?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "github_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      handovers: {
        Row: {
          checklist: string[]
          created_at: string
          from_assignee_id: string | null
          from_stage_id: string
          handed_by: string | null
          id: string
          kind: Database["public"]["Enums"]["handover_kind"]
          note: string | null
          project_id: string
          responded_at: string | null
          responded_by: string | null
          response_reason: string | null
          status: Database["public"]["Enums"]["handover_status"]
          task_id: string
          to_stage_id: string
        }
        Insert: {
          checklist?: string[]
          created_at?: string
          from_assignee_id?: string | null
          from_stage_id: string
          handed_by?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["handover_kind"]
          note?: string | null
          project_id?: string
          responded_at?: string | null
          responded_by?: string | null
          response_reason?: string | null
          status?: Database["public"]["Enums"]["handover_status"]
          task_id: string
          to_stage_id: string
        }
        Update: {
          checklist?: string[]
          created_at?: string
          from_assignee_id?: string | null
          from_stage_id?: string
          handed_by?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["handover_kind"]
          note?: string | null
          project_id?: string
          responded_at?: string | null
          responded_by?: string | null
          response_reason?: string | null
          status?: Database["public"]["Enums"]["handover_status"]
          task_id?: string
          to_stage_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "handovers_from_stage_id_fkey"
            columns: ["from_stage_id"]
            isOneToOne: false
            referencedRelation: "project_stages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "handovers_to_stage_id_fkey"
            columns: ["to_stage_id"]
            isOneToOne: false
            referencedRelation: "project_stages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "handovers_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "app_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "handovers_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "handovers_handed_by_fkey"
            columns: ["handed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "handovers_from_assignee_id_fkey"
            columns: ["from_assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "handovers_responded_by_fkey"
            columns: ["responded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      issue_workflow: {
        Row: {
          assignee_id: string | null
          claimed_at: string | null
          id: string
          issue_number: number
          open_to_claim: boolean
          position: number
          priority: Database["public"]["Enums"]["task_priority"]
          project_id: string
          status: Database["public"]["Enums"]["workflow_status"]
          team_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          assignee_id?: string | null
          claimed_at?: string | null
          open_to_claim?: boolean
          team_id?: string | null
          id?: string
          issue_number: number
          position?: number
          priority?: Database["public"]["Enums"]["task_priority"]
          project_id: string
          status?: Database["public"]["Enums"]["workflow_status"]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          assignee_id?: string | null
          claimed_at?: string | null
          open_to_claim?: boolean
          team_id?: string | null
          id?: string
          issue_number?: number
          position?: number
          priority?: Database["public"]["Enums"]["task_priority"]
          project_id?: string
          status?: Database["public"]["Enums"]["workflow_status"]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "issue_workflow_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "issue_workflow_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "issue_workflow_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "issue_workflow_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      issues_cache: {
        Row: {
          assignees: Json
          author_avatar_url: string | null
          author_login: string | null
          body: string | null
          comments_count: number
          github_closed_at: string | null
          github_created_at: string | null
          github_id: number
          github_updated_at: string | null
          html_url: string | null
          id: string
          labels: Json
          milestone_title: string | null
          number: number
          project_id: string
          state: Database["public"]["Enums"]["issue_state"]
          state_reason: string | null
          synced_at: string
          title: string
        }
        Insert: {
          assignees?: Json
          author_avatar_url?: string | null
          author_login?: string | null
          body?: string | null
          comments_count?: number
          github_closed_at?: string | null
          github_created_at?: string | null
          github_id: number
          github_updated_at?: string | null
          html_url?: string | null
          id?: string
          labels?: Json
          milestone_title?: string | null
          number: number
          project_id: string
          state?: Database["public"]["Enums"]["issue_state"]
          state_reason?: string | null
          synced_at?: string
          title: string
        }
        Update: {
          assignees?: Json
          author_avatar_url?: string | null
          author_login?: string | null
          body?: string | null
          comments_count?: number
          github_closed_at?: string | null
          github_created_at?: string | null
          github_id?: number
          github_updated_at?: string | null
          html_url?: string | null
          id?: string
          labels?: Json
          milestone_title?: string | null
          number?: number
          project_id?: string
          state?: Database["public"]["Enums"]["issue_state"]
          state_reason?: string | null
          synced_at?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "issues_cache_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      kpi_daily: {
        Row: {
          built_at: string
          day: string
          done_count: number
          due_count: number
          in_progress: number
          on_time_count: number
          open_assigned: number
          overdue_open: number
          project_id: string
          review_waiting_now: number
          review_waits: number[]
          team_id: string | null
          user_id: string | null
          workspace_id: string
        }
        Insert: {
          built_at?: string
          day: string
          done_count?: number
          due_count?: number
          in_progress?: number
          on_time_count?: number
          open_assigned?: number
          overdue_open?: number
          project_id: string
          review_waiting_now?: number
          review_waits?: number[]
          team_id?: string | null
          user_id?: string | null
          workspace_id: string
        }
        Update: {
          built_at?: string
          day?: string
          done_count?: number
          due_count?: number
          in_progress?: number
          on_time_count?: number
          open_assigned?: number
          overdue_open?: number
          project_id?: string
          review_waiting_now?: number
          review_waits?: number[]
          team_id?: string | null
          user_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kpi_daily_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpi_daily_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpi_daily_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpi_daily_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          author_id: string
          body: string
          channel: string | null
          created_at: string
          id: string
          issue_number: number | null
          project_id: string
        }
        Insert: {
          author_id: string
          body: string
          channel?: string | null
          created_at?: string
          id?: string
          issue_number?: number | null
          project_id: string
        }
        Update: {
          author_id?: string
          body?: string
          channel?: string | null
          created_at?: string
          id?: string
          issue_number?: number | null
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      pr_reviews: {
        Row: {
          body: string | null
          github_id: number | null
          id: string
          pr_number: number
          project_id: string
          reviewer_avatar_url: string | null
          reviewer_login: string
          state: string
          submitted_at: string | null
          synced_at: string
        }
        Insert: {
          body?: string | null
          github_id?: number | null
          id?: string
          pr_number: number
          project_id: string
          reviewer_avatar_url?: string | null
          reviewer_login: string
          state: string
          submitted_at?: string | null
          synced_at?: string
        }
        Update: {
          body?: string | null
          github_id?: number | null
          id?: string
          pr_number?: number
          project_id?: string
          reviewer_avatar_url?: string | null
          reviewer_login?: string
          state?: string
          submitted_at?: string | null
          synced_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pr_reviews_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          email: string | null
          github_user_id: number | null
          github_username: string | null
          id: string
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          github_user_id?: number | null
          github_username?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          github_user_id?: number | null
          github_username?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      project_members: {
        Row: {
          created_at: string
          id: string
          project_id: string
          role: Database["public"]["Enums"]["member_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          project_id: string
          role?: Database["public"]["Enums"]["member_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          project_id?: string
          role?: Database["public"]["Enums"]["member_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_members_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      project_stages: {
        Row: {
          created_at: string
          id: string
          name: string
          position: number
          project_id: string
          team_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          position?: number
          project_id: string
          team_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          position?: number
          project_id?: string
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_stages_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_stages_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          created_at: string
          default_branch: string
          description: string | null
          github_mode: string
          id: string
          is_private: boolean
          last_synced_at: string | null
          name: string
          owner_id: string
          plan: Database["public"]["Enums"]["project_plan"]
          plan_seats: number
          repo_full_name: string
          repo_github_id: number | null
          repo_name: string
          repo_owner: string
          repo_url: string | null
          slug: string
          sync_error: string | null
          sync_status: Database["public"]["Enums"]["sync_state"]
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          default_branch?: string
          description?: string | null
          github_mode?: string
          id?: string
          is_private?: boolean
          last_synced_at?: string | null
          name: string
          owner_id: string
          plan?: Database["public"]["Enums"]["project_plan"]
          plan_seats?: number
          repo_full_name: string
          repo_github_id?: number | null
          repo_name: string
          repo_owner: string
          repo_url?: string | null
          slug: string
          sync_error?: string | null
          sync_status?: Database["public"]["Enums"]["sync_state"]
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          created_at?: string
          default_branch?: string
          description?: string | null
          github_mode?: string
          id?: string
          is_private?: boolean
          last_synced_at?: string | null
          name?: string
          owner_id?: string
          plan?: Database["public"]["Enums"]["project_plan"]
          plan_seats?: number
          repo_full_name?: string
          repo_github_id?: number | null
          repo_name?: string
          repo_owner?: string
          repo_url?: string | null
          slug?: string
          sync_error?: string | null
          sync_status?: Database["public"]["Enums"]["sync_state"]
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pull_requests_cache: {
        Row: {
          additions: number
          author_avatar_url: string | null
          author_login: string | null
          base_ref: string | null
          body: string | null
          changed_files: number
          ci_state: string | null
          comments_count: number
          commits_count: number
          deletions: number
          draft: boolean
          first_review_at: string | null
          first_review_recorded_at: string | null
          first_reviewer_login: string | null
          github_created_at: string | null
          github_id: number
          github_merged_at: string | null
          github_updated_at: string | null
          head_ref: string | null
          html_url: string | null
          id: string
          labels: Json
          linked_issue_number: number | null
          number: number
          project_id: string
          requested_reviewers: Json
          review_decision: string | null
          reviews_checked_for: string | null
          state: Database["public"]["Enums"]["pr_state"]
          synced_at: string
          title: string
        }
        Insert: {
          additions?: number
          author_avatar_url?: string | null
          author_login?: string | null
          base_ref?: string | null
          body?: string | null
          changed_files?: number
          ci_state?: string | null
          comments_count?: number
          commits_count?: number
          deletions?: number
          draft?: boolean
          first_review_at?: string | null
          first_review_recorded_at?: string | null
          first_reviewer_login?: string | null
          github_created_at?: string | null
          github_id: number
          github_merged_at?: string | null
          github_updated_at?: string | null
          head_ref?: string | null
          html_url?: string | null
          id?: string
          labels?: Json
          linked_issue_number?: number | null
          number: number
          project_id: string
          requested_reviewers?: Json
          review_decision?: string | null
          reviews_checked_for?: string | null
          state?: Database["public"]["Enums"]["pr_state"]
          synced_at?: string
          title: string
        }
        Update: {
          additions?: number
          author_avatar_url?: string | null
          author_login?: string | null
          base_ref?: string | null
          body?: string | null
          changed_files?: number
          ci_state?: string | null
          comments_count?: number
          commits_count?: number
          deletions?: number
          draft?: boolean
          first_review_at?: string | null
          first_review_recorded_at?: string | null
          first_reviewer_login?: string | null
          github_created_at?: string | null
          github_id?: number
          github_merged_at?: string | null
          github_updated_at?: string | null
          head_ref?: string | null
          html_url?: string | null
          id?: string
          labels?: Json
          linked_issue_number?: number | null
          number?: number
          project_id?: string
          requested_reviewers?: Json
          review_decision?: string | null
          reviews_checked_for?: string | null
          state?: Database["public"]["Enums"]["pr_state"]
          synced_at?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "pull_requests_cache_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      role_changes: {
        Row: {
          changed_at: string
          changed_by: string | null
          from_role: string | null
          id: string
          team_id: string | null
          to_role: string | null
          user_id: string | null
          workspace_id: string
        }
        Insert: {
          changed_at?: string
          changed_by?: string | null
          from_role?: string | null
          id?: string
          team_id?: string | null
          to_role?: string | null
          user_id?: string | null
          workspace_id: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          from_role?: string | null
          id?: string
          team_id?: string | null
          to_role?: string | null
          user_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_changes_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_changes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      status_events: {
        Row: {
          stage_id: string | null
          changed_at: string
          changed_by: string | null
          from_status: Database["public"]["Enums"]["workflow_status"] | null
          id: string
          issue_number: number | null
          project_id: string
          task_id: string | null
          to_status: Database["public"]["Enums"]["workflow_status"]
        }
        Insert: {
          stage_id?: string | null
          changed_at?: string
          changed_by?: string | null
          from_status?: Database["public"]["Enums"]["workflow_status"] | null
          id?: string
          issue_number?: number | null
          project_id: string
          task_id?: string | null
          to_status: Database["public"]["Enums"]["workflow_status"]
        }
        Update: {
          stage_id?: string | null
          changed_at?: string
          changed_by?: string | null
          from_status?: Database["public"]["Enums"]["workflow_status"] | null
          id?: string
          issue_number?: number | null
          project_id?: string
          task_id?: string | null
          to_status?: Database["public"]["Enums"]["workflow_status"]
        }
        Relationships: [
          {
            foreignKeyName: "status_events_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "project_stages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "status_events_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "status_events_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "status_events_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "app_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      sync_runs: {
        Row: {
          duration_ms: number | null
          error: string | null
          finished_at: string | null
          id: string
          project_id: string
          started_at: string
          stats: Json
          status: Database["public"]["Enums"]["sync_run_status"]
          trigger: Database["public"]["Enums"]["sync_trigger"]
        }
        Insert: {
          duration_ms?: number | null
          error?: string | null
          finished_at?: string | null
          id?: string
          project_id: string
          started_at?: string
          stats?: Json
          status?: Database["public"]["Enums"]["sync_run_status"]
          trigger?: Database["public"]["Enums"]["sync_trigger"]
        }
        Update: {
          duration_ms?: number | null
          error?: string | null
          finished_at?: string | null
          id?: string
          project_id?: string
          started_at?: string
          stats?: Json
          status?: Database["public"]["Enums"]["sync_run_status"]
          trigger?: Database["public"]["Enums"]["sync_trigger"]
        }
        Relationships: [
          {
            foreignKeyName: "sync_runs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["team_role"]
          team_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["team_role"]
          team_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["team_role"]
          team_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      team_projects: {
        Row: {
          created_at: string
          project_id: string
          team_id: string
        }
        Insert: {
          created_at?: string
          project_id: string
          team_id: string
        }
        Update: {
          created_at?: string
          project_id?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_projects_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_projects_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      team_reports: {
        Row: {
          comment: string | null
          id: string
          numbers: Json
          period_end: string
          period_start: string
          status: Database["public"]["Enums"]["team_report_status"]
          submitted_at: string
          submitted_by: string | null
          team_id: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          comment?: string | null
          id?: string
          numbers?: Json
          period_end?: string
          period_start: string
          status: Database["public"]["Enums"]["team_report_status"]
          submitted_at?: string
          submitted_by?: string | null
          team_id: string
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          comment?: string | null
          id?: string
          numbers?: Json
          period_end?: string
          period_start?: string
          status?: Database["public"]["Enums"]["team_report_status"]
          submitted_at?: string
          submitted_by?: string | null
          team_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_reports_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_reports_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_reports_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          created_at: string
          id: string
          name: string
          reports_to_id: string | null
          updated_at: string
          wip_limit: number
          works_in_code: boolean
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          reports_to_id?: string | null
          updated_at?: string
          wip_limit?: number
          works_in_code?: boolean
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          reports_to_id?: string | null
          updated_at?: string
          wip_limit?: number
          works_in_code?: boolean
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teams_reports_to_id_fkey"
            columns: ["reports_to_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      work_expectations: {
        Row: {
          stage_id: string | null
          issue_workflow_id: string | null
          acknowledged_at: string | null
          assignee_id: string | null
          concern: string | null
          concern_at: string | null
          created_at: string
          done_at: string | null
          due_date: string
          extended_late: boolean
          extension_count: number
          extension_request_reason: string | null
          extension_requested_at: string | null
          extension_requested_date: string | null
          id: string
          last_extension_reason: string | null
          met_at: string | null
          original_due_date: string
          project_id: string
          set_by: string | null
          signed_off_at: string | null
          signed_off_by: string | null
          status: Database["public"]["Enums"]["expectation_status"]
          task_id: string | null
          updated_at: string
          waived_reason: string | null
        }
        Insert: {
          stage_id?: string | null
          issue_workflow_id?: string | null
          acknowledged_at?: string | null
          assignee_id?: string | null
          concern?: string | null
          concern_at?: string | null
          created_at?: string
          done_at?: string | null
          due_date: string
          extended_late?: boolean
          extension_count?: number
          extension_request_reason?: string | null
          extension_requested_at?: string | null
          extension_requested_date?: string | null
          id?: string
          last_extension_reason?: string | null
          met_at?: string | null
          original_due_date?: string
          project_id: string
          set_by?: string | null
          signed_off_at?: string | null
          signed_off_by?: string | null
          status?: Database["public"]["Enums"]["expectation_status"]
          task_id?: string | null
          updated_at?: string
          waived_reason?: string | null
        }
        Update: {
          stage_id?: string | null
          issue_workflow_id?: string | null
          acknowledged_at?: string | null
          assignee_id?: string | null
          concern?: string | null
          concern_at?: string | null
          created_at?: string
          done_at?: string | null
          due_date?: string
          extended_late?: boolean
          extension_count?: number
          extension_request_reason?: string | null
          extension_requested_at?: string | null
          extension_requested_date?: string | null
          id?: string
          last_extension_reason?: string | null
          met_at?: string | null
          original_due_date?: string
          project_id?: string
          set_by?: string | null
          signed_off_at?: string | null
          signed_off_by?: string | null
          status?: Database["public"]["Enums"]["expectation_status"]
          task_id?: string | null
          updated_at?: string
          waived_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "work_expectations_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "project_stages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_expectations_issue_workflow_id_fkey"
            columns: ["issue_workflow_id"]
            isOneToOne: true
            referencedRelation: "issue_workflow"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_expectations_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "app_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_expectations_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_expectations_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_members: {
        Row: {
          can_connect_projects: boolean | null
          created_at: string
          id: string
          role: Database["public"]["Enums"]["workspace_role"]
          user_id: string
          workspace_id: string
        }
        Insert: {
          can_connect_projects?: boolean | null
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["workspace_role"]
          user_id: string
          workspace_id: string
        }
        Update: {
          can_connect_projects?: boolean | null
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["workspace_role"]
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          created_at: string
          id: string
          leads_can_connect: boolean
          name: string
          owner_id: string | null
          pms_can_connect: boolean
          setup_completed_at: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          leads_can_connect?: boolean
          name: string
          owner_id?: string | null
          pms_can_connect?: boolean
          setup_completed_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          leads_can_connect?: boolean
          name?: string
          owner_id?: string | null
          pms_can_connect?: boolean
          setup_completed_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspaces_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      activity_source: "github" | "forge"
      expectation_status: "open" | "overdue" | "met" | "waived"
      handover_kind: "forward" | "send_back"
      handover_status: "pending" | "accepted" | "declined" | "cancelled"
      issue_state: "open" | "closed"
      member_role: "owner" | "admin" | "member" | "viewer"
      pr_state: "open" | "closed" | "merged"
      project_plan: "free" | "team"
      sync_run_status: "running" | "success" | "error"
      sync_state: "idle" | "syncing" | "error"
      team_role: "lead" | "developer"
      team_report_status: "on_track" | "at_risk" | "off_track"
      sync_trigger: "initial" | "manual" | "scheduled"
      task_priority: "none" | "low" | "medium" | "high" | "urgent"
      workflow_status: "todo" | "in_progress" | "in_review" | "done"
      workspace_role: "admin" | "project_manager" | "member" | "viewer"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
    Enums: {
      activity_source: ["github", "forge"],
      expectation_status: ["open", "overdue", "met", "waived"],
      handover_kind: ["forward", "send_back"],
      handover_status: ["pending", "accepted", "declined", "cancelled"],
      issue_state: ["open", "closed"],
      member_role: ["owner", "admin", "member", "viewer"],
      pr_state: ["open", "closed", "merged"],
      project_plan: ["free", "team"],
      sync_run_status: ["running", "success", "error"],
      sync_state: ["idle", "syncing", "error"],
      team_role: ["lead", "developer"],
      team_report_status: ["on_track", "at_risk", "off_track"],
      sync_trigger: ["initial", "manual", "scheduled"],
      task_priority: ["none", "low", "medium", "high", "urgent"],
      workflow_status: ["todo", "in_progress", "in_review", "done"],
      workspace_role: ["admin", "project_manager", "member", "viewer"],
    },
  },
} as const

