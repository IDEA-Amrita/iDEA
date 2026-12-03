import { Fragment, useState } from "react";
import Accordion from "../../../components/Accordion";
import { teamGroups, type TeamGroupId } from "../../../data/team";
import type { TeamMember } from "../../../types/content";
import MemberGrid from "./MemberGrid";
import styles from "./TeamSection.module.css";

export default function TeamAccordion() {
  const [activeGroupId, setActiveGroupId] = useState<TeamGroupId | null>(null);
  return (
    <div className={styles.directory} data-animate="team-directory">
      <ul className={styles.accordionList}>
        {teamGroups.map((group) => {
          const names = group.members
            .filter((member: TeamMember) => member.status === "filled")
            .map((member) => member.name);

          return (
            <li key={group.id} data-animate="team-group">
              <Accordion
                id={`team-${group.id}`}
                title={
                  <span className={styles.groupHeading}>
                    <span>{group.label}</span>
                    {names.length > 0 && " "}
                    {names.length > 0 && (
                      <span className={styles.groupNames}>
                        {names.map((name, index) => (
                          <Fragment key={name}>
                            {index > 0 && (
                              <>
                                {" "}
                                <span
                                  className={styles.nameSeparator}
                                  aria-hidden="true"
                                >
                                  |
                                </span>{" "}
                              </>
                            )}
                            <span>{name}</span>
                          </Fragment>
                        ))}
                      </span>
                    )}
                  </span>
                }
                open={activeGroupId === group.id}
                onToggle={() => {
                  setActiveGroupId((current) =>
                    current === group.id ? null : group.id,
                  );
                }}
              >
                <MemberGrid members={group.members} columns={group.columns} />
              </Accordion>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
