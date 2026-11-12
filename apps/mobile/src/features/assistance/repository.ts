/** Assistance requests and incidents. Reads are scoped by RLS; writes via the `api` Edge Function. */
import {
  FUNCTION_NAMES,
  HELPDESK_TEAM_ID,
  type AssistanceMutationResponse,
  type UpdateAssistanceRequestInput,
} from '@isf/shared';
import type { Subscribe } from '@/lib/offline';
import { iso, type Row } from '@/lib/rows';
import { callFunction, getSupabase, unwrapRows, watchTable } from '@/lib/supabase';
import type { AssistanceModel, AssistanceScope } from './models';

function map(v: Row): AssistanceModel {
  return {
    id: String(v.id),
    kind: v.kind as AssistanceModel['kind'],
    requesterUid: String(v.requester_uid),
    requesterName: String(v.requester_name ?? ''),
    teamId: String(v.team_id),
    category: v.category as AssistanceModel['category'],
    description: String(v.description ?? ''),
    priority: (v.priority as AssistanceModel['priority']) ?? 'normal',
    status: v.status as AssistanceModel['status'],
    assignedVolunteerId: (v.assigned_volunteer_id as string | null) ?? null,
    escalatedToFacultyId: (v.escalated_to_faculty_id as string | null) ?? null,
    resolution: (v.resolution as string | null) ?? null,
    createdAt: iso(v.created_at),
  };
}

/** Each scope narrows the list to one relationship (RLS still decides what is visible). */
function filterFor(scope: AssistanceScope, uid: string, teamId?: string): [string, string] | null {
  switch (scope) {
    case 'mine':
      return ['requester_uid', uid];
    case 'assigned':
      return ['assigned_volunteer_id', uid];
    case 'escalated':
      return ['escalated_to_faculty_id', uid];
    case 'helpdesk':
      return ['team_id', HELPDESK_TEAM_ID];
    case 'team':
      return ['team_id', teamId ?? ''];
    case 'all':
      return null;
  }
}

export const assistanceRepository = {
  subscribe(scope: AssistanceScope, uid: string, teamId?: string): Subscribe<AssistanceModel[]> {
    return (onNext, onError) => {
      const f = filterFor(scope, uid, teamId);
      return watchTable(
        [{ table: 'assistance_requests', ...(f ? { filter: `${f[0]}=eq.${f[1]}` } : {}) }],
        async () => {
          let q = getSupabase().from('assistance_requests').select('*');
          if (f) q = q.eq(f[0], f[1]);
          return unwrapRows(await q.order('created_at', { ascending: false }).limit(100)).map(map);
        },
        onNext,
        onError,
      );
    };
  },
  update: (input: UpdateAssistanceRequestInput) =>
    callFunction<UpdateAssistanceRequestInput, AssistanceMutationResponse>(
      FUNCTION_NAMES.updateAssistanceRequest,
      input,
    ),
};
