import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db";
import { upcomingEventsWhere } from "@/lib/upcoming-events";

// Cached so home page traffic costs at most one pair of queries per 10 minutes.
// Dates are returned as ISO strings because the cache stores JSON.
const CACHE = { revalidate: 600 };

const loadLatestSermon = unstable_cache(
  async () => {
    const sermon = await prisma.sermon.findFirst({
      where: { type: "SERMON" },
      orderBy: { date: "desc" },
      select: { id: true, title: true, speaker: true, date: true, audioUrl: true },
    });
    if (!sermon) return null;
    // Synced titles end with the speaker ("Title – Speaker"), shown separately here.
    const suffix = sermon.title.match(/^(.+?)\s*[–—-]\s*([^–—-]+)$/);
    const title = suffix?.[2].trim() === sermon.speaker.trim() ? suffix[1] : sermon.title;
    return { ...sermon, title, date: sermon.date.toISOString() };
  },
  ["home-latest-sermon"],
  CACHE
);

const loadUpcomingEvents = unstable_cache(
  async () => {
    const events = await prisma.event.findMany({
      where: upcomingEventsWhere(),
      orderBy: { startDate: "asc" },
      take: 3,
      select: {
        id: true,
        titleEn: true,
        titleZh: true,
        startDate: true,
        location: true,
        registrationUrl: true,
      },
    });
    return events.map((e) => ({ ...e, startDate: e.startDate.toISOString() }));
  },
  ["home-upcoming-events"],
  CACHE
);

/** Latest sermon and next events. A failed query falls back to the empty state. */
export async function getHomeContent() {
  const [sermon, events] = await Promise.allSettled([loadLatestSermon(), loadUpcomingEvents()]);
  for (const result of [sermon, events]) {
    if (result.status === "rejected") console.error("Error loading home content:", result.reason);
  }
  return {
    sermon: sermon.status === "fulfilled" ? sermon.value : null,
    events: events.status === "fulfilled" ? events.value : [],
  };
}
