"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { useGenerateApiKey, useVendorsList } from "@/hooks/use-foodgo";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  onKeyGenerated: (key: string) => void;
};

export function GenerateKeyModal({ isOpen, onClose, onKeyGenerated }: Props) {
  const t = useTranslations("admin.apiKeys.generateModal");
  const [vendorId, setVendorId] = useState("");
  const [environment, setEnvironment] = useState("sandbox");
  const [password, setPassword] = useState("");
  const [step, setStep] = useState<"details" | "password">("details");

  const { data: vendorsData } = useVendorsList();
  const generateMutation = useGenerateApiKey();

  const handleGenerate = () => {
    if (!vendorId || !password) return;

    generateMutation.mutate(
      { vendorId, environment, adminPassword: password },
      {
        onSuccess: (data) => {
          setPassword("");
          setVendorId("");
          setStep("details");
          onKeyGenerated(data.key);
        },
        onError: (err: any) => {
          toast.error(err?.response?.data?.message || "Failed to generate key");
        },
      }
    );
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          setStep("details");
          setPassword("");
        }
        onClose();
      }}
    >
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          {step === "details" ? (
            <>
              <div className="grid gap-2">
                <Label htmlFor="vendor">{t("vendorLabel")}</Label>
                <Select value={vendorId} onValueChange={setVendorId}>
                  <SelectTrigger id="vendor">
                    <SelectValue placeholder={t("vendorPlaceholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {vendorsData?.items?.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="environment">{t("environmentLabel")}</Label>
                <Select value={environment} onValueChange={setEnvironment}>
                  <SelectTrigger id="environment">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="live">{t("envLive")}</SelectItem>
                    <SelectItem value="sandbox">{t("envTest")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </>
          ) : (
            <div className="grid gap-2">
              <Label htmlFor="password">{t("passwordLabel")}</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("passwordPlaceholder")}
                autoFocus
              />
            </div>
          )}
        </div>
        <DialogFooter>
          {step === "details" ? (
            <>
              <Button variant="outline" onClick={onClose}>
                {t("cancel")}
              </Button>
              <Button onClick={() => setStep("password")} disabled={!vendorId}>
                {t("submit")}
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                onClick={() => setStep("details")}
                disabled={generateMutation.isPending}
              >
                Back
              </Button>
              <Button onClick={handleGenerate} disabled={!password || generateMutation.isPending}>
                {generateMutation.isPending ? t("submitting") : "Confirm"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
