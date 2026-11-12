export interface AnnouncementModel {
  id: string;
  title: string;
  body: string;
  priority: 'normal' | 'important';
  /** ISO-8601 UTC */
  publishedAt: string;
}
