import type { AssistanceCategory, AssistanceKind, AssistancePriority, AssistanceStatus } from '@isf/shared';

export interface AssistanceModel {
  id: string;
  kind: AssistanceKind;
  requesterUid: string;
  requesterName: string;
  teamId: string;
  category: AssistanceCategory;
  description: string;
  priority: AssistancePriority;
  status: AssistanceStatus;
  assignedVolunteerId: string | null;
  escalatedToFacultyId: string | null;
  resolution: string | null;
  createdAt: string | null;
}

export type AssistanceScope = 'mine' | 'assigned' | 'helpdesk' | 'escalated' | 'team' | 'all';
