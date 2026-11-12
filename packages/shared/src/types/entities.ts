/** Teams a user belongs to, leads, or supervises. Maintained by the trusted backend. */
export interface UserScope {
  memberTeamIds: string[];
  leadTeamIds: string[];
  facultyTeamIds: string[];
}

export const EMPTY_SCOPE: UserScope = { memberTeamIds: [], leadTeamIds: [], facultyTeamIds: [] };

export interface UserPreferences {
  notifications: boolean;
  shareContactWithVisitors: boolean;
}
