interface EventDetails {
  id: string;
  slug: string;
  title: string;
  description: string;
  date: string; // Campus calendar date, YYYY-MM-DD
  venue: string;
  category: string;
  poster?: string;
  overview?: string;
  illustration?: { src: string; alt: string; caption: string };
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
    overview:
      "Work in pairs. Let your partner try the prototype without explaining the controls, then switch roles. Bring a sketch or a clickable demo and leave with one observation you can turn into a design change.",
    illustration: {
      src: "/events/prototype-night.webp",
      alt: "A study-room booking sketch beside a tester’s note asking about room capacity.",
      caption:
        "A question from a tester can reveal what a working prototype leaves out.",
    },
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
    overview:
      "Start with an everyday campus problem and choose one task your team could make easier. Sketch a solution, build the smallest version someone can try, then hand it to another team for a short test. A route finder between campus buildings is one possible project.",
    illustration: {
      src: "/events/campus-build-day.webp",
      alt: "An illustrative campus map with a route between the library and a workshop.",
      caption:
        "A route finder is one way to turn a campus problem into a one-day build.",
    },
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
    overview:
      "This sample talk follows a notes app through its first round of testing. After testers struggled to create their first note, the team replaced a plus icon with a button labeled “New note.” The discussion explores which changes belonged in the first release and which could wait.",
    illustration: {
      src: "/events/inside-a-student-built-app.webp",
      alt: "Two notes-app screens comparing a small plus icon with a button labeled New note.",
      caption: "The “New note” label makes the first action easier to find.",
    },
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
    overview:
      "The exercise starts with a short series of temperature readings. Plot the raw values, then average neighboring samples and compare the curves. Look for the trade-off: a smoother line is easier to read, but it can hide a sudden change.",
    illustration: {
      src: "/events/sensor-lab.webp",
      alt: "A jagged temperature trace and a smoother moving average plotted over the same interval.",
      caption:
        "The moving average smooths out short spikes in the sample readings.",
    },
    title: "Sensor lab",
    description:
      "Students use a temperature sensor to collect measurements, plot the readings, and spot noise in the signal.",
    date: "2026-10-17",
    venue: "Coimbatore campus",
    status: "past",
    category: "Workshop",
    isSample: true,
  },
];
