interface EventDetails {
  id: string;
  slug: string;
  title: string;
  description: string;
  date: string; // Campus calendar date, YYYY-MM-DD
  venue: string;
  category: string;
  poster?: string;
  isSample?: boolean;
}

export type ClubEvent = EventDetails &
  (
    | { status: "upcoming"; registrationUrl?: string }
    | { status: "past"; recapUrl?: string; slidesUrl?: string }
  );

export const eventsData: readonly ClubEvent[] = [
  {
    id: "sample-prototype-night",
    slug: "prototype-night",
    title: "Prototype night",
    description:
      "Bring a rough prototype. Swap demos with another student team and pick one change to try before your next build.",
    date: "2026-12-12",
    venue: "Online",
    status: "upcoming",
    category: "Workshop",
    isSample: true,
  },
  {
    id: "sample-campus-build",
    slug: "campus-build-day",
    title: "Campus build day",
    description:
      "Choose a problem from campus life and spend the afternoon building a small working solution with your team.",
    date: "2026-12-19",
    venue: "Coimbatore campus",
    status: "upcoming",
    category: "Hackathon",
    isSample: true,
  },
  {
    id: "sample-first-release",
    slug: "inside-a-student-built-app",
    title: "Inside a student-built app",
    description:
      "A student team walks through its first release, from a paper sketch to the changes it made after classmates tried the app.",
    date: "2026-11-14",
    venue: "Coimbatore campus",
    status: "past",
    category: "Talk",
    isSample: true,
  },
  {
    id: "sample-sensor-lab",
    slug: "sensor-lab",
    title: "Sensor lab",
    description:
      "A hands-on introduction to reading a temperature sensor, plotting the measurements and spotting a noisy signal.",
    date: "2026-10-17",
    venue: "Coimbatore campus",
    status: "past",
    category: "Workshop",
    isSample: true,
  },
];
