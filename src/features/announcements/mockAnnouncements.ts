import type { Announcement } from "./types";

const now = new Date().toISOString();

const defaults = {
  enabled: true,
  dismissible: false,
  scope: ["all"],
  starts_at: now,
  expires_at: null,
  created_at: now,
  updated_at: now,
  cta_label: null,
  link: null,
};

export const mockAnnouncements: Announcement[] = [
  {
    ...defaults,
    id: "1",
    title: "Recruitment applications are open",
    message: "Join our community of curious builders and innovators.",
    priority: 10,
  },
  {
    ...defaults,
    id: "2",
    title: "AI & ML Workshop",
    message: "Explore machine learning through a hands-on workshop.",
    priority: 5,
  },
  {
    ...defaults,
    id: "3",
    title: "Project submissions are open",
    message: "Share your project ideas and collaborate with fellow students.",
    priority: 0,
  },
  {
    ...defaults,
    id: "4",
    title: "New projects published",
    message: "Discover the latest projects developed by our members.",
    priority: 0,
  },
];
