/** Check-in operations (§8.2). Privileged: always online, never queued. */
import {
  FUNCTION_NAMES,
  type CheckInInput,
  type CheckInResponse,
  type ReverseCheckInInput,
  type SearchRegistrationsInput,
  type SearchRegistrationsResponse,
} from '@isf/shared';
import { callFunction } from '@/lib/supabase';

export const checkinRepository = {
  checkIn: (input: CheckInInput) => callFunction<CheckInInput, CheckInResponse>(FUNCTION_NAMES.checkIn, input),
  reverse: (input: ReverseCheckInInput) =>
    callFunction<ReverseCheckInInput, { ok: true }>(FUNCTION_NAMES.reverseCheckIn, input),
  search: (input: SearchRegistrationsInput) =>
    callFunction<SearchRegistrationsInput, SearchRegistrationsResponse>(FUNCTION_NAMES.searchRegistrations, input),
};
