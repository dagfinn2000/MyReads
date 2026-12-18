import { mailEnabled } from "@/lib/mail";
import { ForgotPasswordForm } from "@/components/password-reset-forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Forgot your password? · MyReads" };

/** "Forgot your password?" from the sign-in page (lib/password-reset.ts).
 *  On a server that can't send email, it says who can help instead. */
export default function ForgotPasswordPage() {
  return <ForgotPasswordForm canEmail={mailEnabled()} />;
}
