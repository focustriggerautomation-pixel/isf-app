/** Privacy (R-10): own consents and data requests; Super Admin sees all requests. Writes through the api. */
import {
  FUNCTION_NAMES,
  type CreateDataRequestInput,
  type DataRequestModel,
  type DeleteMyAccountInput,
  type SetMyConsentInput,
  type UpdateDataRequestInput,
} from '@isf/shared';
import type { Subscribe } from '@/lib/offline';
import type { Row } from '@/lib/rows';
import { callFunction, getSupabase, unwrapRows, watchTable } from '@/lib/supabase';

const mapRequest = (r: Row): DataRequestModel => ({
  id: String(r.id),
  userId: String(r.user_id),
  kind: r.kind as DataRequestModel['kind'],
  status: r.status as DataRequestModel['status'],
  createdAt: String(r.created_at),
  handledAt: r.handled_at ? String(r.handled_at) : null,
});

export const privacyRepository = {
  /** Current WhatsApp-updates consent of `uid` (latest record), false when never given. */
  subscribeWhatsAppConsent:
    (uid: string): Subscribe<boolean> =>
    (onNext, onError) =>
      watchTable(
        [{ table: 'consents' }],
        async () =>
          unwrapRows(
            await getSupabase()
              .from('consents')
              .select('granted')
              .eq('user_id', uid)
              .eq('purpose', 'whatsapp_updates')
              .order('at', { ascending: false })
              .limit(1),
          )[0]?.granted === true,
        onNext,
        onError,
      ),

  /** `uid`: that person's own requests; without it, every request Super Admin may see (row-level security). */
  subscribeRequests:
    (uid?: string): Subscribe<DataRequestModel[]> =>
    (onNext, onError) =>
      watchTable(
        [{ table: 'data_requests' }],
        async () => {
          let q = getSupabase().from('data_requests').select('*');
          if (uid) q = q.eq('user_id', uid);
          return unwrapRows(await q.order('created_at', { ascending: false })).map(mapRequest);
        },
        onNext,
        onError,
      ),

  setConsent: (input: SetMyConsentInput) =>
    callFunction<SetMyConsentInput, unknown>(FUNCTION_NAMES.setMyConsent, input),
  request: (input: CreateDataRequestInput) =>
    callFunction<CreateDataRequestInput, { id: string; existing: boolean }>(FUNCTION_NAMES.createDataRequest, input),
  update: (input: UpdateDataRequestInput) =>
    callFunction<UpdateDataRequestInput, unknown>(FUNCTION_NAMES.updateDataRequest, input),
  deleteAccount: (input: DeleteMyAccountInput) =>
    callFunction<DeleteMyAccountInput, { ok: true; uid: string; deletedAt: string }>(
      FUNCTION_NAMES.deleteMyAccount,
      input,
    ),
};
