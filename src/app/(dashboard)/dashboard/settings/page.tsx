import Link from "next/link";
import prisma from "@/lib/prisma";
import { SettingsForm } from "@/components/dashboard/settings/settings-form";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DatabaseBackup, ArrowRight } from "lucide-react";

async function getSettings() {
  const settings = await prisma.setting.findMany();
  const settingsMap: Record<string, string> = {};
  settings.forEach((s) => {
    settingsMap[s.key] = s.value;
  });
  return settingsMap;
}

export default async function SettingsPage() {
  const settings = await getSettings();

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
        <p className="text-muted-foreground">
          Configure your store settings
        </p>
      </div>

      <Card>
        <CardContent className="flex items-center justify-between py-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <DatabaseBackup className="h-5 w-5 text-primary" />
            </div>
            <div>
              <p className="font-medium">Backups</p>
              <p className="text-sm text-muted-foreground">
                Automatic 24-hour backups, history, and restore
              </p>
            </div>
          </div>
          <Button variant="outline" asChild>
            <Link href="/dashboard/settings/backups">
              Manage Backups
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        </CardContent>
      </Card>

      <SettingsForm initialSettings={settings} />
    </div>
  );
}
