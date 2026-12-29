import { useId, useState } from "react";
import { FaThumbtack, FaBullhorn } from "react-icons/fa6";
import Accordion from "../../components/Accordion";
import { mockAnnouncements } from "./mockAnnouncements";
import type { Announcement } from "./types";
import styles from "./AnnouncementBanner.module.css";

interface AnnouncementBannerProps {
  announcements?: Announcement[];
}

export default function AnnouncementBanner({
  announcements = mockAnnouncements,
}: AnnouncementBannerProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const headingId = useId();

  const sortedAnnouncements = [...announcements].sort(
    (a, b) =>
      b.priority - a.priority ||
      Date.parse(b.created_at) - Date.parse(a.created_at),
  );

  if (sortedAnnouncements.length === 0) {
    return null;
  }

  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <div className={styles.container}>
        <p className={styles.eyebrow}>STAY IN THE LOOP</p>

        <h2 id={headingId} className={styles.heading}>
          Announcements
        </h2>

        <div className={styles.board}>
          <div className={styles.boardHeader}>
            <FaBullhorn aria-hidden="true" />
            <span>LATEST NEWS & ANNOUNCEMENTS</span>
          </div>

          <div className={styles.list} data-lenis-prevent>
            {sortedAnnouncements.map((announcement) => {
              const isPinned = announcement.priority > 0;
              const isOpen = openId === announcement.id;

              return (
                <Accordion
                  key={announcement.id}
                  id={`${headingId}-${announcement.id}`}
                  open={isOpen}
                  onToggle={() => {
                    setOpenId((previous) =>
                      previous === announcement.id ? null : announcement.id,
                    );
                  }}
                  triggerClassName={styles.trigger ?? ""}
                  title={
                    <span className={styles.titleContent}>
                      {isPinned && (
                        <span className={styles.pinned}>
                          <FaThumbtack aria-hidden="true" />
                          <span>Pinned</span>
                        </span>
                      )}

                      <span className={styles.title}>{announcement.title}</span>
                    </span>
                  }
                >
                  <div className={styles.details}>
                    <p className={styles.message}>{announcement.message}</p>

                    {announcement.link && announcement.cta_label && (
                      <a className={styles.cta} href={announcement.link}>
                        {announcement.cta_label} ↗
                      </a>
                    )}
                  </div>
                </Accordion>
              );
            })}
          </div>
        </div>

        <p className={styles.count}>
          {String(sortedAnnouncements.length).padStart(2, "0")}{" "}
          {sortedAnnouncements.length === 1 ? "UPDATE" : "UPDATES"}
        </p>
      </div>
    </section>
  );
}
