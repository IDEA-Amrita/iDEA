import { lazy, Suspense } from "react";
import { ButtonLink } from "../../../components/Button";
import { PageShell, SectionShell } from "../../../components/Layout";
import SectionTitle from "../../../components/SectionTitle";
import styles from "./EventsSection.module.css";

const EventListings = lazy(() => import("../../events/EventListings"));

export default function EventsSection() {
  return (
    <PageShell id="events-preview" aria-labelledby="events-preview-title">
      <SectionShell className={styles.section}>
        <SectionTitle sectionId="events-preview" id="events-preview-title">
          Events
        </SectionTitle>
        <ButtonLink href="/events">View All Events</ButtonLink>
        <Suspense fallback={null}>
          <EventListings preview />
        </Suspense>
      </SectionShell>
    </PageShell>
  );
}
