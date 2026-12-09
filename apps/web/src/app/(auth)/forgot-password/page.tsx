import { ForgotPasswordForm } from "@/components/forgot-password-form";
import { forgotPassword } from "../actions";

export default function ForgotPasswordPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
      <h1 className="text-2xl font-semibold">Forgot password</h1>
      <ForgotPasswordForm action={forgotPassword} />
    </main>
  );
}
