export interface Announcement {
  id: string;
  title: string;
  message: string;
  cta_label: string | null;
  link: string | null;
  starts_at: string;
  expires_at: string | null;
  scope: string[];
  priority: number;
  enabled: boolean;
  dismissible: boolean;
  created_at: string;
  updated_at: string;
}
