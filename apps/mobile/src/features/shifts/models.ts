export interface ShiftModel {
  id: string;
  teamId: string;
  title: string;
  locationText: string | null;
  startAt: string;
  endAt: string;
  assigneeIds: string[];
  status: 'scheduled' | 'cancelled';
  notes: string | null;
}

export interface AttendanceModel {
  id: string;
  shiftId: string;
  userId: string;
  status: 'checked_in' | 'checked_out' | 'absent';
  checkInAt: string | null;
  checkOutAt: string | null;
  method: 'self' | 'staff';
}
