import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/db";
import { getAdminUser, unauthorizedResponse, forbiddenResponse } from "@/lib/admin-auth";
import { requirePermission, PermissionError } from "@/lib/permissions";
import { ScheduleSettingsSchema } from "@/lib/admin-validations";
import { logAction } from "@/lib/audit";
import { missingSlideRoles, SCHEDULE_URL_KEY } from "@/lib/service-schedule";
import { getScheduleUrl, loadSchedule, SCHEDULE_CACHE_TAG } from "@/lib/service-schedule-source";
import { getChurchToday } from "@/lib/service-date";

/** What the sheet at `url` gives us for the current year. */
async function checkSchedule(url: string) {
  const year = getChurchToday().getFullYear();
  try {
    const loaded = await loadSchedule(url, year);
    if (!loaded) return { ok: false as const, year, error: "noTab" as const };
    const { tab, schedule } = loaded;
    if (schedule.rows.length === 0) {
      return { ok: false as const, year, error: "noDates" as const };
    }
    return {
      ok: true as const,
      year,
      tab: tab.title,
      sundays: schedule.rows.length,
      missingRoles: missingSlideRoles(schedule),
    };
  } catch (error) {
    console.error("Error reading schedule sheet:", error);
    return { ok: false as const, year, error: "unreadable" as const };
  }
}

export type ScheduleCheck = Awaited<ReturnType<typeof checkSchedule>>;

export async function GET() {
  try {
    const user = await getAdminUser();
    if (!user) return unauthorizedResponse();
    await requirePermission(user.id, "settings.manage");

    const url = await getScheduleUrl();
    return NextResponse.json({ url, check: url ? await checkSchedule(url) : null });
  } catch (error) {
    if (error instanceof PermissionError) return forbiddenResponse();
    console.error("Error loading schedule settings:", error);
    return NextResponse.json({ error: "Failed to load settings" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const user = await getAdminUser();
    if (!user) return unauthorizedResponse();
    await requirePermission(user.id, "settings.manage");

    const { url } = ScheduleSettingsSchema.parse(await request.json());

    // Never save a sheet we can't read: PPT generation would go on with blank roles.
    const check = await checkSchedule(url);
    if (!check.ok) return NextResponse.json({ error: check.error, check }, { status: 422 });

    const previous = await getScheduleUrl();
    await prisma.systemConfig.upsert({
      where: { key: SCHEDULE_URL_KEY },
      update: { value: url },
      create: { key: SCHEDULE_URL_KEY, value: url },
    });
    revalidateTag(SCHEDULE_CACHE_TAG, { expire: 0 });

    await logAction({
      userId: user.id,
      userName: user.displayName ?? user.primaryEmail ?? "Unknown",
      action: "UPDATE",
      resourceType: "SystemConfig",
      resourceId: SCHEDULE_URL_KEY,
      oldValues: { value: previous },
      newValues: { value: url },
    });

    return NextResponse.json({ url, check });
  } catch (error) {
    if (error instanceof PermissionError) return forbiddenResponse();
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: "invalidUrl" }, { status: 400 });
    }
    console.error("Error saving schedule settings:", error);
    return NextResponse.json({ error: "Failed to save settings" }, { status: 500 });
  }
}
