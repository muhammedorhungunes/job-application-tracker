import type { Metadata } from "next";
import Link from "next/link";
import { PasswordResetTokenSchema } from "@job-tracker/types";
import { ResetPasswordForm } from "@/components/reset-password-form";
import { RESET_LINK_INVALID } from "@/lib/password-reset";
import { resetPassword } from "../actions";

// The token is in this page's URL: don't pass it on to anything the page loads.
export const metadata: Metadata = { referrer: "no-referrer" };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const token = PasswordResetTokenSchema.safeParse((await searchParams).token);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
      <h1 className="text-2xl font-semibold">Choose a new password</h1>
      {token.success ? (
        <ResetPasswordForm token={token.data} action={resetPassword} />
      ) : (
        // Expiry is only known to the API; this catches a missing or mangled link.
        <p className="max-w-sm text-center text-sm text-red-600">
          {RESET_LINK_INVALID}{" "}
          <Link href="/forgot-password" className="underline">
            Request a new link
          </Link>
        </p>
      )}
    </main>
  );
}
