"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { CheckCircle2, XCircle } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alertDialog/alert-dialog";
import { Button } from "@/components/ui/button/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  useSendWebhookTest,
  useUpdateApiKeyWebhook,
  type ApiKeyItem,
  type WebhookTestResult,
} from "@/hooks/use-foodgo";
import { serverErrorCode, serverErrorMessage } from "@/lib/axios/server-error";
import {
  WEBHOOK_EVENT_TYPES,
  webhookSettingsSchema,
  type WebhookSettingsValues,
} from "@/validations/api-key-webhook";
import { WebhookHealthSummary } from "./webhook-health-summary";

interface WebhookSettingsSheetProps {
  apiKey: ApiKeyItem | null;
  vendorName: string;
  onClose: () => void;
}

export function WebhookSettingsSheet({ apiKey, vendorName, onClose }: WebhookSettingsSheetProps) {
  const t = useTranslations("admin.apiKeys.webhook");
  const tKeys = useTranslations("admin.apiKeys");
  const update = useUpdateApiKeyWebhook();
  const sendTest = useSendWebhookTest();
  const [testResult, setTestResult] = useState<WebhookTestResult | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const form = useForm<WebhookSettingsValues>({
    resolver: zodResolver(webhookSettingsSchema) as Resolver<WebhookSettingsValues>,
    defaultValues: { callbackUrl: "", subscribedEvents: [], webhookPaused: false },
  });

  // Re-seed whenever a different key opens the sheet; the previous row's
  // dirty edits must never bleed into the next vendor's form.
  useEffect(() => {
    if (!apiKey) return;
    form.reset({
      callbackUrl: apiKey.callbackUrl ?? "",
      subscribedEvents: apiKey.subscribedEvents ?? [],
      webhookPaused: !!apiKey.webhook.pausedAt,
    });
    setTestResult(null);
  }, [apiKey, form]);

  const callbackUrl = form.watch("callbackUrl");
  const subscribed = form.watch("subscribedEvents");
  const allEvents = subscribed.length === 0;

  const requestClose = () => {
    if (form.formState.isDirty) setConfirmDiscard(true);
    else onClose();
  };

  const onSubmit = (values: WebhookSettingsValues) => {
    if (!apiKey) return;
    const dirty = form.formState.dirtyFields;
    // Only the keys that moved: the PATCH body is `minProperties: 1` and the
    // server audits each field it receives.
    const patch: Parameters<typeof update.mutate>[0] = { clientId: apiKey.clientId };
    if (dirty.callbackUrl)
      patch.callbackUrl = values.callbackUrl === "" ? null : values.callbackUrl;
    if (dirty.subscribedEvents) patch.subscribedEvents = values.subscribedEvents;
    if (dirty.webhookPaused) patch.webhookPaused = values.webhookPaused;
    if (Object.keys(patch).length === 1) {
      onClose();
      return;
    }
    update.mutate(patch, {
      onSuccess: () => {
        toast.success(t("saved"));
        onClose();
      },
      onError: (err: unknown) => {
        const message = serverErrorMessage(err) ?? t("testFail", { error: "?" });
        // The SSRF guard's reason belongs under the field, not in a toast.
        if (serverErrorCode(err) === "callback_url_rejected") {
          form.setError("callbackUrl", { type: "server", message });
        } else {
          toast.error(message);
        }
      },
    });
  };

  const onSendTest = () => {
    if (!apiKey) return;
    const url = callbackUrl.trim();
    if (!/^https:\/\/\S+$/i.test(url)) {
      form.setError("callbackUrl", { type: "manual", message: t("testNeedsUrl") });
      return;
    }
    setTestResult(null);
    sendTest.mutate(
      // Always pass the URL as typed, so ops can test before saving.
      { clientId: apiKey.clientId, callbackUrl: url },
      {
        onSuccess: setTestResult,
        onError: (err: unknown) => {
          const message = serverErrorMessage(err) ?? "";
          if (serverErrorCode(err) === "callback_url_rejected") {
            form.setError("callbackUrl", { type: "server", message });
          } else {
            toast.error(message);
          }
        },
      }
    );
  };

  const envLabel = apiKey?.environment === "live" ? tKeys("envLive") : tKeys("envTest");

  return (
    <>
      <Sheet open={!!apiKey} onOpenChange={(open) => !open && requestClose()}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
          <SheetHeader>
            <SheetTitle>
              {t("sheetTitle", { vendor: vendorName, environment: envLabel })}
              {apiKey?.keyHint ? (
                <span className="ms-2 font-mono text-xs text-muted-foreground" dir="ltr">
                  {apiKey.keyHint}
                </span>
              ) : null}
            </SheetTitle>
            <SheetDescription>{t("sheetDescription")}</SheetDescription>
          </SheetHeader>

          {apiKey ? (
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 px-4 pb-4">
                <WebhookHealthSummary health={apiKey.webhook} />

                <FormField
                  control={form.control}
                  name="callbackUrl"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("urlLabel")}</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          dir="ltr"
                          inputMode="url"
                          autoComplete="off"
                          placeholder={t("urlPlaceholder")}
                          className="font-mono text-sm"
                        />
                      </FormControl>
                      <FormDescription>{t("urlHelp")}</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="subscribedEvents"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("eventsLabel")}</FormLabel>
                      <div className="space-y-2 rounded-[var(--radius)] border border-border p-3">
                        <label className="flex items-center gap-2 text-sm">
                          <Checkbox
                            checked={allEvents}
                            onCheckedChange={(checked) => {
                              if (checked) field.onChange([]);
                            }}
                            aria-label={t("allEvents")}
                          />
                          <span>{t("allEvents")}</span>
                        </label>
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {WEBHOOK_EVENT_TYPES.map((type) => {
                            const checked = allEvents || field.value.includes(type);
                            return (
                              <label key={type} className="flex items-center gap-2 text-sm">
                                <Checkbox
                                  checked={checked}
                                  onCheckedChange={(next) => {
                                    // Ticking one from "all" narrows to just that one;
                                    // unticking the last one is "all" again.
                                    const base = allEvents ? [...WEBHOOK_EVENT_TYPES] : field.value;
                                    const nextList = next
                                      ? [...new Set([...base, type])]
                                      : base.filter((x) => x !== type);
                                    field.onChange(
                                      nextList.length === WEBHOOK_EVENT_TYPES.length ? [] : nextList
                                    );
                                  }}
                                  aria-label={type}
                                />
                                <code className="font-mono text-xs" dir="ltr">
                                  {type}
                                </code>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                      <FormDescription>{t("eventsHelp")}</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="webhookPaused"
                  render={({ field }) => (
                    <FormItem className="flex items-center justify-between gap-4 rounded-[var(--radius)] border border-border p-3">
                      <div className="space-y-0.5">
                        <FormLabel>{t("pausedLabel")}</FormLabel>
                        <FormDescription>{t("pausedHelp")}</FormDescription>
                        {apiKey.webhook.pauseReason === "auto_failing" ? (
                          <p className="text-xs text-warning">{t("autoPaused")}</p>
                        ) : null}
                      </div>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                          aria-label={t("pausedLabel")}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />

                <div className="space-y-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onSendTest}
                    disabled={sendTest.isPending}
                    className="rounded-[var(--radius-pill)]"
                  >
                    {sendTest.isPending ? t("sending") : t("sendTest")}
                  </Button>
                  {testResult ? (
                    <p
                      role="status"
                      className={`flex items-center gap-2 text-sm ${
                        testResult.ok ? "text-success" : "text-destructive"
                      }`}
                    >
                      {testResult.ok ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
                      ) : (
                        <XCircle className="h-4 w-4 shrink-0" aria-hidden />
                      )}
                      <span>
                        {testResult.ok
                          ? t("testOk", {
                              code: testResult.statusCode ?? 0,
                              ms: testResult.durationMs,
                            })
                          : t("testFail", {
                              error:
                                testResult.error ??
                                (testResult.statusCode ? `HTTP ${testResult.statusCode}` : "?"),
                            })}
                      </span>
                    </p>
                  ) : null}
                  {testResult && !testResult.ok && testResult.responseSnippet ? (
                    // What the far end actually said. A tunnel landing page, a
                    // WAF challenge and a framework "missing header" error are
                    // all "HTTP 400" without this line.
                    <p className="text-xs text-muted-foreground">
                      <span className="me-1">{t("testResponse")}:</span>
                      <code
                        className="break-all font-mono text-xs text-foreground"
                        dir="ltr"
                        title={testResult.responseSnippet}
                      >
                        {testResult.responseSnippet.slice(0, 160)}
                        {testResult.responseSnippet.length > 160 ? "…" : ""}
                      </code>
                    </p>
                  ) : null}
                </div>

                <SheetFooter className="px-0">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={requestClose}
                    disabled={update.isPending}
                  >
                    {t("cancel")}
                  </Button>
                  <Button type="submit" disabled={update.isPending || !form.formState.isDirty}>
                    {update.isPending ? t("saving") : t("save")}
                  </Button>
                </SheetFooter>
              </form>
            </Form>
          ) : null}
        </SheetContent>
      </Sheet>

      <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("discardTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("discardBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("keepEditing")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmDiscard(false);
                onClose();
              }}
            >
              {t("discardConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
