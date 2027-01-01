import { getTranslations } from "next-intl/server";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import Carousel from "@/components/Carousel";
import NewsList from "@/components/news/NewsList";
import Image from "next/image";
import Link from "next/link";
import { Link as LocaleLink } from "@/i18n/navigation";
import { getHomeContent } from "@/lib/home-content";
import { Card, CardContent, CardTitle, CardFooter, Button } from "dark-blue";

export const dynamic = "force-dynamic";

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations("Home");
  const { sermon, events } = await getHomeContent();

  // Both dates are stored as plain calendar/clock values in UTC.
  const dateLocale = locale === "en" ? "en-US" : "zh-CN";
  const formatDate = (iso: string) =>
    new Intl.DateTimeFormat(dateLocale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(iso));
  const formatDateTime = (iso: string) =>
    new Intl.DateTimeFormat(dateLocale, {
      dateStyle: "full",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(new Date(iso));

  return (
    <>
      <Navigation />

      {/* Header Section with Church Info */}
      <header className="bg-card border-b border-border">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="text-center">
            <h1 className="text-2xl md:text-3xl font-bold text-foreground mb-2">
              {t("churchName")}
            </h1>
            <p className="text-sm md:text-base text-muted-foreground mb-2">
              {t("churchBibleVerse")}
            </p>
            <div className="text-sm text-muted-foreground">
              <a
                href="https://www.google.com/maps/place/18+Moriches+Rd,+Lake+Grove,+NY+11755"
                className="hover:text-primary"
                target="_blank"
                rel="noopener noreferrer"
              >
                18 Moriches Rd, Lake Grove, NY 11755
              </a>
              <span className="mx-2">|</span>
              <span>{t("sundayWorship")}: 10:00 am - 12:30 pm</span>
            </div>
          </div>
        </div>
      </header>

      <main className="min-h-screen">
        <Carousel />
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid md:grid-cols-3 gap-8">
            <Card className="shadow-xl overflow-hidden">
              <figure>
                <Image
                  src="https://www.scc-ny.org/wp-content/uploads/2012/04/sermonpic.jpg"
                  alt="Weekly Golden Verse"
                  width={300}
                  height={140}
                  unoptimized
                />
              </figure>
              <CardContent className="pt-4">
                <CardTitle>{t("weeklyGoldenVerse")}</CardTitle>
              </CardContent>
              <CardFooter className="justify-end">
                <Button asChild>
                  <Link href="/golden-verse">{t("learnMore")}</Link>
                </Button>
              </CardFooter>
            </Card>
            <Card className="shadow-xl overflow-hidden">
              <figure>
                <Image
                  src="https://www.scc-ny.org/wp-content/uploads/2015/08/CampusFellowship.jpg"
                  alt="Campus Fellowship"
                  width={300}
                  height={140}
                  unoptimized
                />
              </figure>
              <CardContent className="pt-4">
                <CardTitle>{t("campusFellowship")}</CardTitle>
              </CardContent>
              <CardFooter className="justify-end">
                <Button asChild>
                  <Link href="/ministries/campus-fellowship">
                    {t("learnMore")}
                  </Link>
                </Button>
              </CardFooter>
            </Card>
            <Card className="shadow-xl overflow-hidden">
              <figure>
                <Image
                  src="https://www.scc-ny.org/wp-content/uploads/2012/09/seekingtruth.jpg"
                  alt="Seeking Truth"
                  width={300}
                  height={140}
                  unoptimized
                />
              </figure>
              <CardContent className="pt-4">
                <CardTitle>{t("seekingTruth")}</CardTitle>
              </CardContent>
              <CardFooter className="justify-end">
                <Button asChild>
                  <Link href="/lordsday-worship">{t("learnMore")}</Link>
                </Button>
              </CardFooter>
            </Card>
          </div>

          {/* Latest Sermon Section */}
          <div className="mt-16 bg-muted p-8 rounded-lg">
            <h2 className="text-2xl font-bold text-foreground mb-4">
              {t("latestSermon")}
            </h2>
            {sermon ? (
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h3 className="text-lg font-semibold text-foreground">
                    <LocaleLink
                      href={`/messages/sermon-recordings/${sermon.id}`}
                      className="hover:text-primary"
                    >
                      {sermon.title}
                    </LocaleLink>
                  </h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {sermon.speaker} · {formatDate(sermon.date)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  {sermon.audioUrl && (
                    <Button asChild>
                      <a href={sermon.audioUrl} target="_blank" rel="noopener noreferrer">
                        {t("listenToSermon")}
                      </a>
                    </Button>
                  )}
                  <Button variant="outline" asChild>
                    <LocaleLink href="/messages/sermon-recordings">{t("allSermons")}</LocaleLink>
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-muted-foreground">{t("noSermon")}</p>
            )}
          </div>

          {/* News and Events Section */}
          <div className="mt-16 grid grid-cols-1 md:grid-cols-2 gap-8">
            {/* Upcoming Events */}
            <div>
              <h2 className="text-2xl font-bold text-foreground mb-6">{t("upcomingEvents")}</h2>
              {events.length === 0 ? (
                <p className="text-muted-foreground">{t("noEvents")}</p>
              ) : (
                <ul className="space-y-6">
                  {events.map((event) => (
                    <li key={event.id} className="border-b border-border pb-4">
                      <h3 className="text-lg font-semibold text-foreground mb-2">
                        {locale === "en" ? event.titleEn : event.titleZh}
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        {formatDateTime(event.startDate)}
                      </p>
                      {event.location && (
                        <p className="text-sm text-muted-foreground">{event.location}</p>
                      )}
                      {event.registrationUrl && (
                        <a
                          href={event.registrationUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 inline-block text-sm font-medium text-primary hover:text-primary/80"
                        >
                          {t("register")}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* News & Announcements */}
            <div>
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-2xl font-bold text-foreground">
                  {t("newsAndAnnouncements")}
                </h2>
                <LocaleLink href="/news" className="text-primary hover:text-primary/80">
                  {t("readAll")}
                </LocaleLink>
              </div>
              <NewsList limit={3} />
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
