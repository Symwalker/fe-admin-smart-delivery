"use client";

// components/shared/rider-password-card.tsx
// Resetting a rider's login password — a SEPARATE action with its own form, its
// own submit and its own toast.
//
// WHY IT IS NOT A FIELD ON THE PROFILE FORM ANY MORE. It used to be, and it was
// submitted THIRD: profile PATCH → KYC PUT → password. Any earlier failure (most
// commonly the backend's 409 one-account-per-mobile guard on the phone field)
// aborted the handler before the password call ever ran, and the shared "Rider
// updated successfully" toast fired regardless. The operator was told a reset had
// happened that had not — which is exactly the report we are answering.
//
// The trade that split introduces, and what is done about it: an operator with
// muscle memory types a password here and presses "Save Changes" over on the
// profile form. That would now save the profile and NOT the password, with a
// success toast — the same bug wearing different clothes. So this card reports
// its dirty state upward (`onDirtyChange`), the page refuses to navigate away
// while a typed password is unapplied, and the card says so inline.
//
// The value is shown once by nature: it is bcrypt-hashed on the User row, never
// echoed by the API (the 200 body carries only ids) and never written to the
// audit row. "Reset it again" is the recovery path, and the card says that too.

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useForm, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { KeyRound, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button/button";
import { PasswordInput } from "@/components/ui/password-input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { riderPasswordSchema, type RiderPasswordFormValues } from "@/validations/adminValidation";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import { useSetRiderPassword } from "@/hooks/use-foodgo";

export function RiderPasswordCard({
  riderId,
  /** False when `riders.userId` points at nothing — a reset would 409 `no_user`.
   *  Undefined when the API has not told us; the action stays available because
   *  the endpoint has always existed and reports the failure honestly. */
  hasLoginAccount,
  onDirtyChange,
}: {
  riderId: string;
  hasLoginAccount?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const t = useTranslations("admin.riderEdit");
  const tCommon = useTranslations("admin.common");
  const setPassword = useSetRiderPassword();

  const form = useForm<RiderPasswordFormValues>({
    resolver: zodResolver(riderPasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  // Watched rather than read from formState: `isDirty` alone does not re-render
  // the parent, and the parent's navigation guard has to be current.
  const typed = form.watch("password") || form.watch("confirmPassword");
  const dirty = Boolean(typed);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const noAccount = hasLoginAccount === false;

  // The reset SUCCEEDED but the session store could not be reached, so the
  // rider may still be signed in on their current device. Held in state rather
  // than left to the toast alone: the plaintext is shown once and is
  // unrecoverable by design (password.showOnceWarning), so a toast the operator
  // dismisses — or never sees — loses the one piece of information that decides
  // whether they also need to suspend the account. Cleared on the next submit.
  const [revokeFailed, setRevokeFailed] = useState<{ revoked: number } | null>(null);

  async function onSubmit(values: RiderPasswordFormValues) {
    setRevokeFailed(null);
    try {
      const res = await setPassword.mutateAsync({ id: riderId, password: values.password });
      // Cleared immediately: the plaintext should not linger in a mounted input,
      // and an empty form is what releases the parent's navigation guard.
      form.reset({ password: "", confirmPassword: "" });
      // `undefined` means an older backend that does not report revocation at
      // all — treat that as the unchanged success path, not as a failure.
      if (res?.sessionsRevocationComplete === false) {
        const revoked = res.sessionsRevoked ?? 0;
        setRevokeFailed({ revoked });
        toast.warning(t("password.successRevokeIncomplete"), {
          description: t("password.revokeIncompleteHelp", { revoked }),
        });
        return;
      }
      toast.success(t("password.success"), { description: t("password.signOutWarning") });
    } catch (err: unknown) {
      // Surface the server's reason — a bare generic message turned "409 no_user
      // — this rider has no login account" into something unactionable.
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(t("password.error"), msg ? { description: msg } : undefined);
    }
  }

  function onInvalid(errors: FieldErrors<RiderPasswordFormValues>) {
    toast.error(t("password.error"), {
      description: firstErrorMessage(errors) ?? tCommon("checkFields"),
    });
  }

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-5 py-4 border-b border-border">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-muted-foreground" />
          {t("sections.password")}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-5 space-y-4">
        {noAccount ? (
          <p className="text-xs text-muted-foreground">{t("password.noAccount")}</p>
        ) : (
          <Form {...form}>
            {/* A nested <form> is illegal HTML, so this card is rendered as a
                SIBLING of the profile form, never inside it. */}
            <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">{t("password.new")}</FormLabel>
                      <FormControl>
                        <PasswordInput
                          autoComplete="new-password"
                          placeholder={t("password.placeholderNew")}
                          className="bg-background"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="confirmPassword"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-medium">{t("password.confirm")}</FormLabel>
                      <FormControl>
                        <PasswordInput
                          autoComplete="new-password"
                          placeholder={t("password.placeholderConfirm")}
                          className="bg-background"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
              </div>

              {/* Consequences BEFORE submit, not in the success toast: the rider
                  loses their session mid-shift, and the value cannot be re-read. */}
              <div className="rounded-[var(--radius)] border border-warning/30 bg-warning/5 p-3 space-y-1">
                <p className="flex items-start gap-2 text-xs text-foreground">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
                  <span>{t("password.signOutWarning")}</span>
                </p>
                <p className="ps-[1.375rem] text-[11px] text-muted-foreground">
                  {t("password.showOnceWarning")}
                </p>
              </div>

              {dirty && (
                <p className="text-[11px] font-medium text-warning">
                  {t("password.unsavedWarning")}
                </p>
              )}

              {/* Outcome, not a hint: the password DID change, the sessions did
                  not end. Persistent because the plaintext behind it cannot be
                  shown again — see the state declaration above. */}
              {revokeFailed && (
                <div
                  role="alert"
                  className="rounded-[var(--radius)] border border-warning/50 bg-warning/10 p-3 space-y-1"
                >
                  <p className="flex items-start gap-2 text-xs font-medium text-foreground">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
                    <span>{t("password.successRevokeIncomplete")}</span>
                  </p>
                  <p className="ps-[1.375rem] text-[11px] text-muted-foreground">
                    {t("password.revokeIncompleteHelp", { revoked: revokeFailed.revoked })}
                  </p>
                </div>
              )}

              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="outline"
                  disabled={setPassword.isPending}
                  className="rounded-[var(--radius-pill)] px-6 border-primary text-primary hover:bg-primary/10"
                >
                  {setPassword.isPending ? t("password.submitting") : t("password.submit")}
                </Button>
              </div>
            </form>
          </Form>
        )}
      </CardContent>
    </Card>
  );
}
