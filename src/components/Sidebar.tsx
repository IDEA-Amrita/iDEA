import { useEffect, useRef, type CSSProperties } from "react";
import isModifiedClick from "../utils/isModifiedClick";
import { sections, type SectionId } from "../config/sections";
import classNames from "../utils/classNames";
import styles from "./Navigation.module.css";

interface SidebarProps {
  activeSection: SectionId;
  visible?: boolean;
  label?: string;
  onNavigate: (section: SectionId) => void;
}

export default function Sidebar({
  activeSection,
  visible = true,
  label = "Section navigation",
  onNavigate,
}: SidebarProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const activeDotRef = useRef<HTMLSpanElement>(null);
  const currentIndex = sections.findIndex(({ id }) => id === activeSection);

  useEffect(() => {
    const list = listRef.current;
    const dot = activeDotRef.current;
    if (!list || !dot) return;
    const update = () => {
      const listRect = list.getBoundingClientRect();
      const dotRect = dot.getBoundingClientRect();
      const x = dotRect.left - listRect.left + dotRect.width / 2;
      const y = dotRect.top - listRect.top + dotRect.height / 2;
      const s = list.style;
      s.setProperty("--orb-x", String(x) + "px");
      s.setProperty("--orb-y", String(y) + "px");
      if (!list.dataset.ready) {
        requestAnimationFrame(() => {
          list.dataset.ready = "1";
        });
      }
    };
    update();
    let resizeFrame = 0;
    const onResize = () => {
      if (resizeFrame) return;
      resizeFrame = window.requestAnimationFrame(() => {
        resizeFrame = 0;
        update();
      });
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.cancelAnimationFrame(resizeFrame);
      window.removeEventListener("resize", onResize);
    };
  }, [activeSection, visible]);

  return (
    <nav
      className={classNames(styles.rail, styles.chrome)}
      aria-label={label}
      data-visible={visible}
      aria-hidden={!visible}
      inert={!visible}
    >
      <p className={styles.progress}>
        {currentIndex + 1} of {sections.length}
      </p>
      <ul className={styles.railList} ref={listRef}>
        <li className={styles.activeOrb} aria-hidden="true" />
        {sections.map(({ id, label }, index) => {
          const active = id === activeSection;
          const completed = index < currentIndex;
          return (
            <li
              className={classNames(
                styles.railItem,
                completed && styles.completedItem,
                active && styles.currentItem,
              )}
              key={id}
              style={{ "--rail-index": index } as CSSProperties}
            >
              <a
                className={styles.railLink}
                href={`#${id}`}
                aria-current={active ? "location" : undefined}
                onClick={(event) => {
                  if (isModifiedClick(event)) return;
                  event.preventDefault();
                  onNavigate(id);
                }}
              >
                <span
                  className={styles.dot}
                  ref={active ? activeDotRef : undefined}
                  aria-hidden="true"
                />
                <span className={styles.railLabel}>{label}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
