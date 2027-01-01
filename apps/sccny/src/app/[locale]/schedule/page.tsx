import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Card, CardContent } from "dark-blue";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import { Link } from "@/i18n/navigation";
import { prisma } from "@/lib/db";
import { cn } from "@/lib/utils";
import { stackServerApp } from "@/stack/server";
import { getChurchToday, getComingSunday, toDateInputValue } from "@/lib/service-date";
import type { ScheduleColumn, ServiceSchedule } from "@/lib/service-schedule";
import {
  getScheduleUrl,
  loadScheduleCached,
  type LoadedSchedule,
} from "@/lib/service-schedule-source";

export const dynamic = "force-dynamic";

// Active members only: the roster lists volunteers' names. Crawlers are
// redirected to sign-in; noindex covers anything that still reaches the page.
export const metadata: Metadata = { robots: { index: false, follow: false } };

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ year?: string | string[] }>;
}

async function loadYears(years: number[]): Promise<(LoadedSchedule | null)[] | "error"> {
  try {
    const url = await getScheduleUrl();
    if (!url) return years.map(() => null);
    return await Promise.all(years.map((year) => loadScheduleCached(url, year)));
  } catch (error) {
    console.error("Error loading service schedule:", error);
    return "error";
  }
}

export default async function SchedulePage({ params, searchParams }: PageProps) {
  const { locale } = await params;
  const { year: yearParam } = await searchParams;

  const user = await stackServerApp.getUser();
  if (!user) {
    redirect(`/handler/sign-in?after_auth_return_to=/${locale}/schedule`);
  }
  const member = await prisma.member.findUnique({
    where: { userId: user.id },
    select: { status: true },
  });
  if (member?.status !== "ACTIVE") {
    redirect(`/${locale}/my-account`);
  }

  const t = await getTranslations("Schedule");

  // The sheet reuses some English headers ("Worship leader" is both 司会 and
  // 儿童敬拜); later ones show the Chinese name so the two stay distinct.
  const label = (c: ScheduleColumn, columns: ScheduleColumn[]) =>
    locale === "en" && c.en && columns.find((other) => other.en === c.en) === c ? c.en : c.key;
  const formatDate = (date: string) =>
    new Intl.DateTimeFormat(locale === "en" ? "en-US" : "zh-CN", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${date}T00:00:00Z`));

  const thisSunday = getComingSunday(getChurchToday());
  const nextSunday = new Date(thisSunday);
  nextSunday.setDate(nextSunday.getDate() + 7);
  const thisDate = toDateInputValue(thisSunday);

  const year = thisSunday.getFullYear();
  const years = [year, year + 1];
  const loaded = await loadYears(years);

  const schedules = new Map<number, ServiceSchedule>();
  if (loaded !== "error") {
    loaded.forEach((l, i) => l && schedules.set(years[i], l.schedule));
  }
  const selectedYear = schedules.has(Number(yearParam)) ? Number(yearParam) : year;
  const schedule = schedules.get(selectedYear);

  const highlights = [
    { title: t("thisSunday"), sunday: thisSunday },
    { title: t("nextSunday"), sunday: nextSunday },
  ].map(({ title, sunday }) => {
    const date = toDateInputValue(sunday);
    const source = schedules.get(sunday.getFullYear());
    const row = source?.rows.find((r) => r.date === date);
    const roles = (source?.columns ?? [])
      .map((c, i, all) => ({ key: c.key, label: label(c, all), value: row?.values[i] ?? "" }))
      .filter((r) => r.value);
    return { title, date, roles };
  });

  return (
    <>
      <Navigation />
      <main className="min-h-screen bg-background">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
          <div>
            <h1 className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl mb-4">
              {t("title")}
            </h1>
            <p className="text-lg text-muted-foreground max-w-3xl">{t("description")}</p>
          </div>

          {schedules.size === 0 ? (
            <p className="text-muted-foreground">
              {loaded === "error" ? t("loadError") : t("unavailable")}
            </p>
          ) : (
            <>
              <div className="grid gap-6 md:grid-cols-2">
                {highlights.map(({ title, date, roles }) => (
                  <Card key={date}>
                    <CardContent className="pt-6">
                      <h2 className="text-xl font-semibold text-foreground mb-4">
                        {title} · {formatDate(date)}
                      </h2>
                      {roles.length === 0 ? (
                        <p className="text-sm text-muted-foreground">{t("notScheduled")}</p>
                      ) : (
                        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                          {roles.map((r) => (
                            <div key={r.key} className="contents">
                              <dt className="text-muted-foreground">{r.label}</dt>
                              <dd className="font-medium text-foreground">{r.value}</dd>
                            </div>
                          ))}
                        </dl>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>

              <section className="space-y-4">
                <div className="flex flex-wrap items-center gap-4">
                  <h2 className="text-2xl font-bold text-foreground">
                    {t("fullYear", { year: String(selectedYear) })}
                  </h2>
                  {schedules.size > 1 &&
                    [...schedules.keys()]
                      .filter((y) => y !== selectedYear)
                      .map((y) => (
                        <Link
                          key={y}
                          href={`/schedule?year=${y}`}
                          className="text-primary underline"
                        >
                          {y}
                        </Link>
                      ))}
                </div>

                {schedule ? (
                  <div
                    className="overflow-x-auto rounded-lg border border-border"
                    tabIndex={0}
                    role="region"
                    aria-label={t("fullYear", { year: String(selectedYear) })}
                  >
                    <table className="min-w-full bg-card text-sm">
                      <thead>
                        <tr className="bg-muted">
                          <th
                            scope="col"
                            className="sticky left-0 bg-muted px-4 py-3 text-left font-semibold text-foreground whitespace-nowrap"
                          >
                            {t("date")}
                          </th>
                          {schedule.columns.map((c) => (
                            <th
                              key={c.key}
                              scope="col"
                              className="px-4 py-3 text-left font-semibold text-foreground whitespace-nowrap"
                            >
                              {label(c, schedule.columns)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {schedule.rows.map((row) => {
                          const isThis = row.date === thisDate;
                          return (
                            <tr
                              key={row.date}
                              aria-current={isThis ? "date" : undefined}
                              className={cn(
                                isThis && "font-semibold",
                                row.date < thisDate ? "text-muted-foreground" : "text-foreground"
                              )}
                            >
                              <th
                                scope="row"
                                className={cn(
                                  "sticky left-0 px-4 py-3 text-left whitespace-nowrap",
                                  isThis ? "bg-primary text-primary-foreground" : "bg-card font-medium"
                                )}
                              >
                                {formatDate(row.date)}
                              </th>
                              {row.values.map((value, i) => (
                                <td
                                  key={schedule.columns[i].key}
                                  className={cn("px-4 py-3 whitespace-nowrap", isThis && "bg-muted")}
                                >
                                  {value}
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-muted-foreground">{t("unavailable")}</p>
                )}
              </section>
            </>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
