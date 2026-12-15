import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { listMyWorkspaces } from "@/lib/data/workspace";
import { getDeliveryData } from "@/lib/data/kpis";
import { PageHeader, PageBody } from "@/components/page-header";
import { WorkspaceSwitcher } from "@/components/workspace/workspace-switcher";
import { DeliveryView } from "@/components/workspace/delivery-view";

export const metadata: Metadata = { title: "Delivery" };

export default async function DeliveryPage({
  searchParams,
}: {
  searchParams: Promise<{ w?: string; range?: string }>;
}) {
  const user = await requireUser();
  const { w, range } = await searchParams;
  const mine = await listMyWorkspaces(user.id);
  if (mine.length === 0) notFound();

  const current = mine.find((m) => m.workspace.id === w) ?? mine[0];
  const data = await getDeliveryData(current.workspace.id, user.id, range);
  if (!data) notFound();

  const description =
    data.scope === "manager"
      ? "Delivery across the projects you manage."
      : data.scope === "lead"
        ? "Delivery for the teams you lead."
        : "Your own delivery numbers.";

  return (
    <>
      <PageHeader
        title="Delivery"
        description={description}
        actions={
          mine.length > 1 ? (
            <WorkspaceSwitcher
              current={current.workspace.id}
              basePath="/app/workspace/delivery"
              options={mine.map((m) => ({ id: m.workspace.id, name: m.workspace.name }))}
            />
          ) : undefined
        }
      />
      <PageBody className="max-w-5xl">
        <DeliveryView data={data} />
      </PageBody>
    </>
  );
}
