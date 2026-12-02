"use client";

import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Info, Loader2, Rocket } from "@multica/ui/icons";
import { toast } from "sonner";
import type { CloudRuntimeAccount } from "@multica/core/runtimes";
import { useCreateCloudRuntimeNode } from "@multica/core/runtimes";
import { useWorkspaceId } from "@multica/core/hooks";
import { Button } from "@multica/ui/components/ui/button";
import { Checkbox } from "@multica/ui/components/ui/checkbox";
import { useT } from "../../i18n";
import {
  cloudRuntimeDraftError,
  DEFAULT_DISK_SIZE_GB,
  type CloudRuntimeDraft,
} from "./cloud-runtime-configure";

// CloudRuntimeConfirmPanel is the "确认开通" step: it repeats the billable
// facts and requires an explicit acknowledgement before the first cloud API
// call is made.
export function CloudRuntimeConfirmPanel({
  provider,
  account,
  draft,
  onBack,
  onOpened,
}: {
  provider: string;
  account: CloudRuntimeAccount;
  draft: CloudRuntimeDraft;
  onBack: () => void;
  onOpened: () => void;
}) {
  const { t } = useT("runtimes");
  const wsId = useWorkspaceId();
  const createNode = useCreateCloudRuntimeNode(wsId);
  const [confirmed, setConfirmed] = useState(false);

  const providerLabel =
    provider === "aliyun"
      ? t(($) => $.cloud_runtime.provider.aliyun)
      : t(($) => $.cloud_runtime.provider.aws);
  const disk = draft.diskSizeGB.trim()
    ? Number(draft.diskSizeGB.trim())
    : DEFAULT_DISK_SIZE_GB;
  const region = draft.region.trim() || account.region || t(($) => $.cloud_runtime.confirm.default_region);
  const network = draft.subnetId.trim() || t(($) => $.cloud_runtime.confirm.default_network);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const error = cloudRuntimeDraftError(draft);
    if (error === "name") {
      toast.error(t(($) => $.cloud_runtime.validation.name_required));
      return;
    }
    if (error === "disk") {
      toast.error(t(($) => $.cloud_runtime.validation.disk_size_invalid));
      return;
    }
    try {
      await createNode.mutateAsync({
        provider,
        account_id: account.id,
        name: draft.name.trim(),
        instance_type: draft.instanceType,
        disk_size_gb: disk,
        region: draft.region.trim() || undefined,
        subnet_id: draft.subnetId.trim() || undefined,
      });
      toast.success(t(($) => $.cloud_runtime.toast_created));
      onOpened();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : t(($) => $.cloud_runtime.toast_create_failed),
      );
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <h3 className="text-body font-medium">
          {t(($) => $.cloud_runtime.confirm.title)}
        </h3>
      </div>

      <dl className="divide-y rounded-md border">
        <ConfirmFact label={t(($) => $.cloud_runtime.confirm.billing_account)}>
          <span className="block truncate">{providerLabel}</span>
          {account.label && (
            <span className="block truncate">{account.label}</span>
          )}
          <span className="block truncate font-mono text-micro text-muted-foreground">
            {account.role_arn}
          </span>
        </ConfirmFact>
        <ConfirmFact label={t(($) => $.cloud_runtime.confirm.instance)}>
          <span className="font-mono">{draft.instanceType}</span>
        </ConfirmFact>
        <ConfirmFact label={t(($) => $.cloud_runtime.confirm.disk)}>
          <span className="font-mono">
            {t(($) => $.cloud_runtime.confirm.disk_value, { size: disk })}
          </span>
        </ConfirmFact>
        <ConfirmFact label={t(($) => $.cloud_runtime.confirm.region)}>
          <span className="font-mono">{region}</span>
        </ConfirmFact>
        <ConfirmFact label={t(($) => $.cloud_runtime.confirm.network)}>
          <span className="font-mono">{network}</span>
        </ConfirmFact>
      </dl>

      <div className="flex items-start gap-2 rounded-md border bg-muted/30 px-3 py-2.5 text-caption text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <p>{t(($) => $.cloud_runtime.confirm.billing_notice)}</p>
      </div>

      <div className="flex items-start gap-2">
        <Checkbox
          id="cloud-runtime-confirm-cost"
          aria-labelledby="cloud-runtime-confirm-cost-label"
          checked={confirmed}
          onCheckedChange={(checked) => setConfirmed(checked === true)}
          className="mt-0.5"
        />
        <label
          id="cloud-runtime-confirm-cost-label"
          htmlFor="cloud-runtime-confirm-cost"
          className="cursor-pointer text-caption"
        >
          {t(($) => $.cloud_runtime.confirm.acknowledge)}
        </label>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <Button type="button" variant="outline" size="sm" onClick={onBack}>
          {t(($) => $.cloud_runtime.back)}
        </Button>
        <Button type="submit" size="sm" disabled={!confirmed || createNode.isPending}>
          {createNode.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Rocket className="h-3.5 w-3.5" />
          )}
          {createNode.isPending
            ? t(($) => $.cloud_runtime.confirm.submitting)
            : t(($) => $.cloud_runtime.confirm.submit)}
        </Button>
      </div>
    </form>
  );
}

function ConfirmFact({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 px-3 py-2.5">
      <dt className="shrink-0 text-caption text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right text-caption">{children}</dd>
    </div>
  );
}
