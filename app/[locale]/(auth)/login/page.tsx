"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState, useMemo } from "react";
import { GoogleLogin } from "@react-oauth/google";
import { toast } from "sonner";
import { createLoginSchema, type LoginFormValues } from "@/validations/authValidation";
import { BaseForm } from "@/components/form/base-form";
import type { FormField } from "@/components/form/types/form";
import { useAppDispatch } from "@/redux/store";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { googleLogin, loginUser, resetLoginState } from "@/redux/slices/login-slice";
import { isPortalActor } from "@/lib/auth/portal-roles";
import { removeAuthCookies } from "@/lib/cookie/cookie";

export default function LoginPage() {
  const t = useTranslations("auth.login");
  const vt = useTranslations("auth.validation");
  const router = useRouter();
  const dispatch = useAppDispatch();
  const locale = useCurrentLocale();

  const [isLoading, setIsLoading] = useState(false); // classic login
  const [isGoogleLoading, setIsGoogleLoading] = useState(false); // google login
  const loginSchema = useMemo(() => createLoginSchema(vt), [vt]);
  async function handleGoogleSuccess(credentialResponse: { credential?: string }) {
    if (!credentialResponse?.credential) return; // defensive

    setIsGoogleLoading(true);
    try {
      await dispatch(googleLogin({ idToken: credentialResponse.credential })).unwrap();

      toast.success(t("success") || "Logged in with Google");
      // Google login does not return a vendor-specific role — default to admin shell.
      // refresh() re-fetches the server component tree so the layout sees the new session.
      router.push(`/${locale}/admin`);
      router.refresh();
    } catch (err: unknown) {
      const msg =
        typeof err === "string"
          ? err
          : ((err as { message?: string })?.message ?? "Google login failed");
      toast.error("Google Login Failed", { description: msg });
    } finally {
      setIsGoogleLoading(false);
    }
  }

  function handleGoogleError() {
    setIsGoogleLoading(false);
    toast.error("Google Login Failed", {
      description: "Failed to authenticate with Google",
    });
  }

  async function onSubmit(values: LoginFormValues) {
    setIsLoading(true);
    try {
      const result = await dispatch(
        loginUser({ email: values.email, password: values.password })
      ).unwrap();

      // App-only roles (rider/customer) authenticate fine — /auth/login also
      // serves the mobile app — but have no web portal. Tear the session back
      // down and keep them on the login page with a pointer to the app.
      if (!isPortalActor(result.role, result.vendorId)) {
        removeAuthCookies();
        dispatch(resetLoginState());
        toast.error(t("mobileOnlyTitle"), { description: t("mobileOnlyDescription") });
        return;
      }

      toast.success(t("success") || "Logged in");

      // The thunk now correctly extracts role from data.role (top-level) and
      // vendorId from data.profile.vendorId — no fallback hacks needed here.
      const isVendorActor = result.role === "vendor" || !!result.vendorId;

      let destination = isVendorActor ? `/${locale}/dashboard` : `/${locale}/admin`;

      // If the user is an employee, calculate their default allowed screen
      if (result.role === "employee" && result.user?.permissions) {
        const { getDefaultEmployeeRoute } = require("@/lib/auth/portal-roles");
        destination = getDefaultEmployeeRoute(result.user.permissions, locale);
      }

      // Push first so the URL changes immediately, then call router.refresh() so
      // Next.js re-fetches the server component tree for the destination layout.
      // Without refresh(), the App Router can reuse a cached server render that
      // was produced before the auth cookie was set — the sidebar/layout see stale
      // (unauthenticated) state and the screen appears unchanged until a hard reload.
      router.push(destination);
      router.refresh();
    } catch (err: unknown) {
      const msg =
        typeof err === "string" ? err : ((err as { message?: string })?.message ?? "Login failed");
      toast.error(t("error") || "Login failed", { description: msg });
    } finally {
      setIsLoading(false);
    }
  }

  const formFields: FormField[] = [
    {
      id: "email",
      name: "email",
      label: t("emailLabel"),
      type: "email",
      placeholder: t("emailLabel"),
      required: true,
      className: "h-11 rounded-[var(--radius)] text-sm md:text-base",
    },
    {
      id: "password",
      name: "password",
      label: t("passwordLabel"),
      type: "password",
      placeholder: t("passwordLabel"),
      required: true,
      // pr-10 keeps typed text clear of the show/hide button — field.className
      // replaces InputField's own pr-10, so it has to be restated here.
      className: "h-11 pr-10 rounded-[var(--radius)] text-sm md:text-base",
    },
  ];

  return (
    <div className="rounded-[var(--radius)] border border-border bg-card text-card-foreground p-6 sm:p-8 shadow-xl shadow-foreground/5 space-y-6">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl md:text-3xl font-bold">{t("title")}</h1>
        <p className="text-muted-foreground text-sm md:text-base">{t("subtitle")}</p>
      </div>

      {/* Google sign-in is disabled for now. GoogleLogin renders Google's own
          iframe and has no `disabled` prop, so the wrapper blocks clicks and
          useOneTap is off — the One Tap prompt would otherwise still sign in. */}
      <div
        className="flex w-full justify-center pointer-events-none select-none opacity-50"
        aria-disabled="true"
        inert
      >
        <GoogleLogin
          onSuccess={handleGoogleSuccess}
          onError={handleGoogleError}
          size="large"
          shape="pill"
        />
      </div>

      <div className="flex items-center gap-3">
        <span className="h-px flex-1 bg-border" />
        <span className="text-xs uppercase tracking-wide text-muted-foreground">
          {t("orContinueWith")}
        </span>
        <span className="h-px flex-1 bg-border" />
      </div>

      <div className="space-y-4">
        <BaseForm
          fields={formFields}
          onSubmit={onSubmit}
          defaultValues={{ email: "", password: "" }}
          validationSchema={loginSchema}
          submitText={t("submitButton")}
          renderSubmitButton={({ isSubmitting }) => (
            <button
              type="submit"
              className="w-full h-11 cursor-pointer rounded-[var(--radius-pill)] bg-primary px-4 text-sm md:text-base font-semibold text-primary-foreground shadow-lg shadow-primary/30 transition-all hover:bg-primary/90 hover:shadow-primary/40 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
              disabled={isLoading || isSubmitting || isGoogleLoading} // block while any flow is active
            >
              {isLoading || isSubmitting ? (
                <div className="flex items-center justify-center gap-2">
                  <div className="animate-spin rounded-full h-4 w-4 border-2 border-primary-foreground border-t-transparent" />
                  {t("submittingButton")}
                </div>
              ) : (
                t("submitButton")
              )}
            </button>
          )}
        />

        <div className="text-end">
          <Link
            href={`/${locale}/forgot`}
            className="text-sm font-medium text-primary hover:underline cursor-pointer transition-colors"
          >
            {t("forgotLink")}
          </Link>
        </div>
      </div>

      <div className="border-t border-border pt-5 text-center text-sm md:text-base text-muted-foreground">
        <p>
          {t("noAccountText")}{" "}
          <Link
            href={`/${locale}/signup`}
            className="font-semibold text-primary hover:underline cursor-pointer transition-colors"
          >
            {t("signupLink")}
          </Link>
        </p>
      </div>
    </div>
  );
}
