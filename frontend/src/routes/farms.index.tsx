import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, MapPin, Plus, Sprout } from "lucide-react";
import { useState } from "react";

import { FarmForm } from "@/components/farm/FarmForm";
import { Empty, InlineError, Loading } from "@/components/QueryState";
import { RequireAuth } from "@/components/RequireAuth";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/LanguageContext";
import { api } from "@/lib/backend";

export const Route = createFileRoute("/farms/")({
  head: () => ({ meta: [{ title: "My farms — Otenga AI" }] }),
  component: () => (
    <RequireAuth>
      <FarmsPage />
    </RequireAuth>
  ),
});

function FarmsPage() {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const farms = useQuery({ queryKey: ["farms"], queryFn: api.farms });
  const [adding, setAdding] = useState(false);
  const create = useMutation({
    mutationFn: api.createFarm,
    onSuccess: async (farm) => {
      await queryClient.invalidateQueries({ queryKey: ["farms"] });
      await navigate({ to: "/farms/$farmId", params: { farmId: farm.id } });
    },
  });

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-8 sm:py-12">
      <h1 className="text-4xl font-bold sm:text-5xl">{t("farms.title")}</h1>
      <p className="text-lg text-muted-foreground">{t("farms.intro")}</p>

      {farms.isPending ? <Loading /> : null}
      {farms.isError ? (
        <InlineError error={farms.error} onRetry={() => void farms.refetch()} />
      ) : null}
      {farms.data?.length === 0 && !adding ? <Empty>{t("farms.none")}</Empty> : null}

      <ul className="space-y-3">
        {farms.data?.map((farm) => (
          <li key={farm.id}>
            <Link
              to="/farms/$farmId"
              params={{ farmId: farm.id }}
              className="card-soft flex items-center gap-4 p-4 transition-shadow hover:shadow-lift focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden sm:p-5"
            >
              <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-secondary">
                <Sprout className="size-6 text-primary" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xl font-semibold">{farm.name}</span>
                <span className="flex items-center gap-1 text-base text-muted-foreground">
                  <MapPin className="size-4" aria-hidden="true" />
                  {farm.location_name ??
                    `${farm.latitude.toFixed(3)}, ${farm.longitude.toFixed(3)}`}
                  {farm.area_ha ? ` · ${farm.area_ha} ha` : ""}
                </span>
              </span>
              <ChevronRight className="size-6 text-muted-foreground" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>

      {adding ? (
        <section className="card-soft p-4 sm:p-6">
          <h2 className="mb-4 text-2xl font-semibold">{t("farm.new")}</h2>
          <FarmForm onSubmit={(input) => create.mutateAsync(input)} />
        </section>
      ) : (
        <Button type="button" size="xl" className="w-full" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" />
          {t("farm.add")}
        </Button>
      )}
    </div>
  );
}
