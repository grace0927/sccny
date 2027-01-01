"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Card, CardContent, Input, Label } from "dark-blue";
import { Link } from "@/i18n/navigation";
import type { ScheduleCheck } from "@/app/api/admin/settings/schedule/route";

const ENDPOINT = "/api/admin/settings/schedule";
const KNOWN_ERRORS = ["invalidUrl", "unreadable", "noTab", "noDates"] as const;
type KnownError = (typeof KNOWN_ERRORS)[number];

export default function ScheduleSettings() {
  const t = useTranslations("AdminSettings.schedule");
  const [url, setUrl] = useState("");
  const [check, setCheck] = useState<ScheduleCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(ENDPOINT)
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const body: { url: string | null; check: ScheduleCheck | null } = await res.json();
        if (!active) return;
        setUrl(body.url ?? "");
        setCheck(body.check);
      })
      .catch(() => active && setError(t("errors.loadFailed")))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [t]);

  function describe(code: unknown, year: number) {
    return KNOWN_ERRORS.includes(code as KnownError)
      ? t(`errors.${code as KnownError}`, { year: String(year) })
      : t("errors.saveFailed");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const res = await fetch(ENDPOINT, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(describe(body.error, body.check?.year ?? new Date().getFullYear()));
        return;
      }
      setUrl(body.url);
      setCheck(body.check);
      setSaved(true);
    } catch {
      setError(t("errors.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardContent className="pt-6 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-foreground">{t("title")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("description")}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="schedule-url">{t("urlLabel")}</Label>
            <Input
              id="schedule-url"
              type="url"
              required
              value={url}
              disabled={loading}
              readOnly={saving} // not disabled, which would drop keyboard focus
              placeholder="https://docs.google.com/spreadsheets/d/…/edit?gid=…"
              aria-describedby="schedule-url-hint"
              onChange={(e) => {
                setUrl(e.target.value);
                setSaved(false);
              }}
            />
            <p id="schedule-url-hint" className="text-xs text-muted-foreground">
              {t("urlHint")}
            </p>
          </div>
          <Button type="submit" disabled={loading || saving || !url.trim()}>
            {saving ? t("checking") : t("save")}
          </Button>
        </form>

        <div aria-live="polite" className="space-y-2 text-sm">
          {error && <p className="text-destructive">{error}</p>}
          {saved && <p className="font-medium text-foreground">{t("saved")}</p>}
          {!error && check && !check.ok && (
            <p className="text-destructive">{describe(check.error, check.year)}</p>
          )}
          {check?.ok && (
            <>
              <p className="text-muted-foreground">
                {t("inUse", { tab: check.tab, count: check.sundays })}{" "}
                <Link href="/schedule" className="text-primary underline">
                  {t("view")}
                </Link>
              </p>
              {check.missingRoles.length > 0 && (
                <p className="text-destructive">
                  {t("missingRoles", { roles: check.missingRoles.join("、") })}
                </p>
              )}
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
