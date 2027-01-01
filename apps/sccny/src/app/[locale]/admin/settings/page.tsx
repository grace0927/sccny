import { useTranslations } from "next-intl";
import PermissionGate from "@/components/admin/PermissionGate";
import ScheduleSettings from "@/components/admin/settings/ScheduleSettings";

export default function AdminSettingsPage() {
  const t = useTranslations("AdminSettings");

  return (
    <PermissionGate permission="settings.manage" fallback={<p>{t("noPermission")}</p>}>
      <div className="space-y-6 max-w-3xl">
        <h1 className="text-2xl font-bold text-foreground">{t("title")}</h1>
        <ScheduleSettings />
      </div>
    </PermissionGate>
  );
}
