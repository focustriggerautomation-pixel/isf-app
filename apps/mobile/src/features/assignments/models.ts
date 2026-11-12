export interface AssignmentModel {
  id: string;
  registrationId: string;
  visitorName: string;
  visitorContactPhone: string | null;
  volunteerUserId: string;
  volunteerName: string;
  volunteerContactPhone: string | null;
  status: 'active' | 'ended';
  assignedAt: string | null;
}

export interface StaffOption {
  uid: string;
  displayName: string;
  role: string;
  teamIds: string[];
}
