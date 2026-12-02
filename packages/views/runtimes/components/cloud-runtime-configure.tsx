"use client";

import type { FormEvent } from "react";
import { ArrowRight } from "@multica/ui/icons";
import { toast } from "sonner";
import type { CloudRuntimeAccount } from "@multica/core/runtimes";
import { Button } from "@multica/ui/components/ui/button";
import { Input } from "@multica/ui/components/ui/input";
import { Label } from "@multica/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@multica/ui/components/ui/select";
import { useT } from "../../i18n";

const AWS_INSTANCE_TYPES = ["t4g.medium", "t4g.large", "t3.micro"] as const;
const ALIYUN_INSTANCE_TYPES = [
  "ecs.t6-c1m1.large",
  "ecs.t6-c1m2.large",
] as const;
export const DEFAULT_DISK_SIZE_GB = 20;

export interface CloudRuntimeDraft {
  name: string;
  instanceType: string;
  region: string;
  subnetId: string;
  diskSizeGB: string;
}

export function defaultCloudRuntimeDraft(
  provider: string,
  account: CloudRuntimeAccount | null,
): CloudRuntimeDraft {
  return {
    name: "",
    instanceType:
      provider === "aliyun" ? ALIYUN_INSTANCE_TYPES[0] : AWS_INSTANCE_TYPES[0],
    region: account?.region ?? "",
    subnetId: "",
    diskSizeGB: String(DEFAULT_DISK_SIZE_GB),
  };
}

export function cloudRuntimeDraftError(
  draft: CloudRuntimeDraft,
): "name" | "disk" | null {
  if (!draft.name.trim()) return "name";
  const disk = draft.diskSizeGB.trim()
    ? Number(draft.diskSizeGB.trim())
    : DEFAULT_DISK_SIZE_GB;
  if (!Number.isInteger(disk) || disk <= 0) return "disk";
  return null;
}

// CloudRuntimeConfigurePanel is the "运行配置" step: region, network, instance
// type and disk. Review and billing confirmation happen on the next step, so
// the first billable call is always behind an explicit acknowledgement.
export function CloudRuntimeConfigurePanel({
  provider,
  account,
  draft,
  onDraftChange,
  onBack,
  onNext,
}: {
  provider: string;
  account: CloudRuntimeAccount;
  draft: CloudRuntimeDraft;
  onDraftChange: (draft: CloudRuntimeDraft) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { t } = useT("runtimes");

  const instanceTypes =
    provider === "aliyun" ? ALIYUN_INSTANCE_TYPES : AWS_INSTANCE_TYPES;
  const update = (patch: Partial<CloudRuntimeDraft>) =>
    onDraftChange({ ...draft, ...patch });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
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
    onNext();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <h3 className="text-body font-medium">
          {t(($) => $.cloud_runtime.configure.title)}
        </h3>
        <p className="mt-1 text-caption text-muted-foreground">
          {t(($) => $.cloud_runtime.configure.subtitle)}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="cloud-runtime-name" className="text-caption text-muted-foreground">
            {t(($) => $.cloud_runtime.configure.name)}
          </Label>
          <Input
            id="cloud-runtime-name"
            value={draft.name}
            onChange={(event) => update({ name: event.target.value })}
            placeholder={t(($) => $.cloud_runtime.placeholders.name)}
            className="h-9 text-body"
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cloud-runtime-type" className="text-caption text-muted-foreground">
            {t(($) => $.cloud_runtime.configure.instance_type)}
          </Label>
          <Select
            items={instanceTypes.map((type) => ({ value: type, label: type }))}
            value={draft.instanceType}
            onValueChange={(next) => next && update({ instanceType: next })}
          >
            <SelectTrigger id="cloud-runtime-type" className="h-9 w-full text-body">
              <SelectValue>
                {() => <span className="truncate">{draft.instanceType}</span>}
              </SelectValue>
            </SelectTrigger>
            <SelectContent align="start">
              {instanceTypes.map((type) => (
                <SelectItem key={type} value={type}>
                  {type}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cloud-runtime-region" className="text-caption text-muted-foreground">
            {t(($) => $.cloud_runtime.configure.region)}
          </Label>
          <Input
            id="cloud-runtime-region"
            value={draft.region}
            onChange={(event) => update({ region: event.target.value })}
            // Region identifiers are technical values, not translatable copy.
            // eslint-disable-next-line no-restricted-syntax -- placeholder is a cloud region ID
            placeholder={account.region || "us-east-1"}
            className="h-9 text-body"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cloud-runtime-subnet" className="text-caption text-muted-foreground">
            {t(($) => $.cloud_runtime.configure.subnet)}
          </Label>
          <Input
            id="cloud-runtime-subnet"
            value={draft.subnetId}
            onChange={(event) => update({ subnetId: event.target.value })}
            className="h-9 font-mono text-body"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cloud-runtime-disk" className="text-caption text-muted-foreground">
            {t(($) => $.cloud_runtime.configure.disk_size)}
          </Label>
          <Input
            id="cloud-runtime-disk"
            type="number"
            inputMode="numeric"
            min={1}
            value={draft.diskSizeGB}
            onChange={(event) => update({ diskSizeGB: event.target.value })}
            className="h-9 text-body"
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <Button type="button" variant="outline" size="sm" onClick={onBack}>
          {t(($) => $.cloud_runtime.back)}
        </Button>
        <Button type="submit" size="sm">
          {t(($) => $.cloud_runtime.configure.next)}
          <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </form>
  );
}
