export type EventStatus = "upcoming" | "past";
export type EventCategory = "Workshop" | "Hackathon" | "Talk";

export interface ClubEvent {
  id: string;
  slug: string;
  title: string;
  description: string;
  date: `${number}-${number}-${number}`;
  venue: string;
  status: EventStatus;
  category: EventCategory;
  registrationLink?: string;
  recapLink?: string;
  slidesLink?: string;
  poster?: string;
}

// Sample listings only. Replace them with confirmed club events before launch.
export const eventsData: readonly ClubEvent[] = [
  {
    id: "event-01",
    slug: "embedded-systems-workshop",
    title: "Embedded Systems Workshop",
    description:
      "Wire a sensor, read its output on a microcontroller, and turn the readings into a simple prototype.",
    date: "2027-01-23",
    venue: "Amrita Coimbatore campus",
    status: "upcoming",
    category: "Workshop",
  },
  {
    id: "event-02",
    slug: "innovation-hackathon",
    title: "Innovation Hackathon",
    description:
      "Work in teams to prototype a solution to a campus problem and demo it at the end of the day.",
    date: "2027-02-13",
    venue: "Amrita Coimbatore campus",
    status: "upcoming",
    category: "Hackathon",
  },
  {
    id: "event-03",
    slug: "building-for-accessibility",
    title: "Building for Accessibility",
    description:
      "Explore how keyboard navigation, readable layouts, and clear feedback make student projects easier to use.",
    date: "2027-03-06",
    venue: "Online",
    status: "upcoming",
    category: "Talk",
  },
  {
    id: "event-04",
    slug: "robotics-prototyping-lab",
    title: "Robotics Prototyping Lab",
    description:
      "Start with a simple robot chassis and use test runs to adjust how it follows a marked course.",
    date: "2026-11-14",
    venue: "Amrita Coimbatore campus",
    status: "past",
    category: "Workshop",
  },
  {
    id: "event-05",
    slug: "from-notebook-to-demo",
    title: "From Notebook to Demo",
    description:
      "Follow the steps from a machine learning experiment to a small demonstration that other students can try.",
    date: "2026-10-10",
    venue: "Online",
    status: "past",
    category: "Talk",
  },
  {
    id: "event-06",
    slug: "campus-tools-sprint",
    title: "Campus Tools Sprint",
    description:
      "Build a small tool for a routine campus task and share what you learned from getting the first version to work.",
    date: "2026-09-12",
    venue: "Amrita Coimbatore campus",
    status: "past",
    category: "Hackathon",
  },
];
