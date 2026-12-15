import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, MapPin, Settings, Trash2 } from "lucide-react";
import { useState } from "react";

import { AnalysisTab } from "@/components/farm/AnalysisTab";
import { CropsSoilTab } from "@/components/farm/CropsSoilTab";
import { FarmForm } from "@/components/farm/FarmForm";
import { OutlookTab } from "@/components/farm/OutlookTab";
import { OverviewTab } from "@/components/farm/OverviewTab";
import { RecordsTab } from "@/components/farm/RecordsTab";
import { InlineError, Loading } from "@/components/QueryState";
import { RequireAuth } from "@/components/RequireAuth";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLanguage } from "@/i18n/LanguageContext";
import type { TranslationKey } from "@/i18n/translate";
import { api } from "@/lib/backend";

const TABS = ["overview", "analysis", "crops", "records", "outlook"] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute("/farms/$farmId")({
  validateSearch: (search: Record<string, unknown>): { tab?: Tab } =>
    TABS.includes(search["tab"] as Tab) ? { tab: search["tab"] as Tab } : {},
  head: () => ({ meta: [{ title: "My farm — Otenga AI" }] }),
  component: () => (
    <RequireAuth>
      <FarmPage />
    </RequireAuth>
  ),
});

function FarmPage() {
  const { t } = useLanguage();
  const { farmId } = Route.useParams();
  const { tab = "overview" } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const farm = useQuery({ queryKey: ["farm", farmId], queryFn: () => api.farm(farmId) });
  const [settings, setSettings] = useState(false);

  if (farm.isPending)
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <Loading />
      </div>
    );
  if (farm.isError)
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <InlineError error={farm.error} onRetry={() => void farm.refetch()} />
      </div>
    );
  const f = farm.data;

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:py-10">
      <Link
        to="/farms"
        className="inline-flex items-center gap-1 text-base font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t("farms.title")}
      </Link>
      <div className="mt-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-4xl font-bold break-words sm:text-5xl">{f.name}</h1>
          <p className="mt-1 flex items-center gap-1 text-lg text-muted-foreground">
            <MapPin className="size-5" aria-hidden="true" />
            {f.location_name ?? `${f.latitude.toFixed(3)}, ${f.longitude.toFixed(3)}`}
            {f.area_ha ? ` · ${f.area_ha} ha` : ""}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 shrink-0 rounded-xl"
          aria-label={t("farm.settings")}
          onClick={() => setSettings((s) => !s)}
        >
          <Settings className="size-5" aria-hidden="true" />
        </Button>
      </div>

      {settings ? <FarmSettings farmId={farmId} onClose={() => setSettings(false)} /> : null}

      <Tabs
        value={tab}
        onValueChange={(value) => void navigate({ search: { tab: value as Tab }, replace: true })}
        className="mt-5"
      >
        <TabsList className="flex h-auto w-full justify-start gap-1 overflow-x-auto rounded-2xl bg-muted p-1">
          {TABS.map((key) => (
            <TabsTrigger
              key={key}
              value={key}
              className="min-h-11 shrink-0 rounded-xl px-4 text-base font-semibold"
            >
              {t(`farmTab.${key}` as TranslationKey)}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="overview" className="mt-4">
          <OverviewTab farm={f} />
        </TabsContent>
        <TabsContent value="analysis" className="mt-4">
          <AnalysisTab farm={f} />
        </TabsContent>
        <TabsContent value="crops" className="mt-4">
          <CropsSoilTab farm={f} />
        </TabsContent>
        <TabsContent value="records" className="mt-4">
          <RecordsTab farm={f} />
        </TabsContent>
        <TabsContent value="outlook" className="mt-4">
          <OutlookTab farm={f} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function FarmSettings({ farmId, onClose }: { farmId: string; onClose: () => void }) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const farm = useQuery({ queryKey: ["farm", farmId], queryFn: () => api.farm(farmId) });
  const [confirm, setConfirm] = useState(false);
  const remove = useMutation({
    mutationFn: () => api.deleteFarm(farmId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["farms"] });
      await navigate({ to: "/farms" });
    },
  });
  if (!farm.data) return null;
  return (
    <section className="card-soft mt-4 space-y-4 p-4 sm:p-6">
      <h2 className="text-2xl font-semibold">{t("farm.settings")}</h2>
      <FarmForm
        farm={farm.data}
        onSubmit={async (input) => {
          const updated = await api.updateFarm(farmId, input);
          queryClient.setQueryData(["farm", farmId], updated);
          await queryClient.invalidateQueries({ queryKey: ["farms"] });
          onClose();
        }}
      />
      <div className="border-t border-border pt-4">
        {confirm ? (
          <div className="space-y-3">
            <p className="text-base font-semibold text-status-problem">{t("farm.deleteConfirm")}</p>
            {remove.isError ? <InlineError error={remove.error} /> : null}
            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                type="button"
                variant="destructive"
                size="xl"
                disabled={remove.isPending}
                onClick={() => remove.mutate()}
              >
                <Trash2 aria-hidden="true" />
                {t("farm.deleteYes")}
              </Button>
              <Button type="button" variant="outline" size="xl" onClick={() => setConfirm(false)}>
                {t("common.cancel")}
              </Button>
            </div>
          </div>
        ) : (
          <Button
            type="button"
            variant="ghost"
            className="text-status-problem"
            onClick={() => setConfirm(true)}
          >
            <Trash2 aria-hidden="true" />
            {t("farm.delete")}
          </Button>
        )}
      </div>
    </section>
  );
}
