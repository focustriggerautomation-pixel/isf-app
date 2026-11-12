import { ContentScreen } from '@/features/admin';

/** Content approvers (R-08): FAQs and AI Help Desk answers of the current event. */
export default function HelpdeskContent() {
  return <ContentScreen only={['faqs', 'helpdesk']} />;
}
