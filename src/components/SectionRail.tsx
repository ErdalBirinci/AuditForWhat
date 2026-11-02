import { useEffect, useState } from "react";

/**
 * The contents list for a long report.
 *
 * It used to float in the left margin, visible only on the widest screens,
 * because the report's 1180px measure could not spare the width. Splitting the
 * screen into a fixed navigation pane and a reading pane removes that trade:
 * the list now has a home that does not compete with the measure, and it is
 * reachable at every viewport instead of only at 2xl.
 *
 * Sections own their ids, so this reads the document instead of being handed a
 * list. A second source of truth for the section list is a thing that drifts
 * the first time someone reorders a report.
 */
export function SectionRail({ ready }: { ready: boolean }) {
  const [items, setItems] = useState<{ id: string; label: string }[]>([]);
  const [active, setActive] = useState("");

  useEffect(() => {
    // Gated on the report being on screen rather than on mount: the sections
    // do not exist when this component first mounts, because the report is
    // fetched or restored from a link.
    if (!ready) {
      // Leaving the report. The items are stale the moment the sections are
      // gone, and a rail of links to sections that no longer exist is worse
      // than no rail — it is a table of contents for a book that closed.
      setItems([]);
      return;
    }

    const collect = () =>
      setItems((current) => {
        const next = Array.from(
          document.querySelectorAll<HTMLElement>("main section[id]"),
        )
          .map((section) => ({
            id: section.id,
            label: section.querySelector("h2")?.textContent?.trim() ?? "",
          }))
          .filter((item) => item.label);
        // Identity-equal bail out. The observer hears our own re-render, so
        // replacing the array unconditionally would loop forever.
        const same =
          current.length === next.length &&
          current.every((item, index) => {
            const other = next[index];
            return (
              other !== undefined &&
              item.id === other.id &&
              item.label === other.label
            );
          });
        if (same) return current;
        return next;
      });

    // One read is not enough. The comparison section only mounts once its
    // baseline has been fetched, which happens after the report does, so a
    // single pass at `ready` silently drops it from the rail.
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(collect);
    };

    const main = document.querySelector("main");
    collect();
    if (!main) return;
    const observer = new MutationObserver(schedule);
    observer.observe(main, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [ready]);

  useEffect(() => {
    if (items.length === 0) return;
    const known = new Set(items.map((item) => item.id));
    const observer = new IntersectionObserver(
      (entries) => {
        // The topmost visible section is the one being read, which is not the
        // same as the tallest-intersecting one once sections differ in height.
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .map((entry) => entry.target as HTMLElement)
          .filter((section) => known.has(section.id))
          .sort(
            (a, b) =>
              a.getBoundingClientRect().top - b.getBoundingClientRect().top,
          );
        if (visible[0]) setActive(visible[0].id);
      },
      // A section counts as read once its heading is genuinely under the
      // reader's eye rather than merely on screen. The top inset is smaller
      // than it used to be: nothing is pinned across the top of the document
      // any more, so there is no chrome for a section to hide behind.
      { rootMargin: "-88px 0px -65% 0px", threshold: 0 },
    );
    for (const section of document.querySelectorAll<HTMLElement>(
      "main section[id]",
    )) {
      observer.observe(section);
    }
    return () => observer.disconnect();
  }, [items]);

  if (items.length < 4) return null;

  // The surrounding <nav> and its accessible name belong to the pane that
  // hosts this list — a nav wrapped around a nav would name itself twice.
  return (
    <ul className="space-y-0.5">
      {items.map((item) => (
        <li key={item.id}>
          <a
            href={`#${item.id}`}
            aria-current={active === item.id ? "true" : undefined}
            className="nav-link truncate"
          >
            {item.label}
          </a>
        </li>
      ))}
    </ul>
  );
}
