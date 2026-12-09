import { AuthForm } from "@/components/auth-form";
import { login } from "../actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const passwordWasReset = (await searchParams).reset === "1";

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
      <h1 className="text-2xl font-semibold">Log in</h1>
      {passwordWasReset && (
        <p className="max-w-sm text-center text-sm text-green-700" role="status">
          Your password was changed. Log in with the new one.
        </p>
      )}
      <AuthForm mode="login" action={login} />
    </main>
  );
}
