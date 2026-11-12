export interface TeamModel {
  id: string;
  name: string;
  description: string;
  status: 'active' | 'inactive';
  leadUserIds: string[];
  facultyCoordinatorIds: string[];
  memberUserIds: string[];
  leadsCanApproveTasks: boolean;
}

export interface StaffMemberModel {
  uid: string;
  displayName: string;
  role: string;
  teamIds: string[];
  contactPhone: string | null;
  accountStatus: string;
}
