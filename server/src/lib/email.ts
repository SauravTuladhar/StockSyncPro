// Thin wrapper over the transactional email provider provisioned through Vercel's
// Marketplace ("messaging" category) - see the vercel:marketplace skill. Deliberately not
// wired to a specific SDK yet: `vercel integration add` hasn't finished provisioning a real
// provider/API key for this project. The interface below is what server/src/modules/email
// calls; swap the body for the provider's real send call (reading its API key from the env
// var `vercel env pull` lands) once that's done - nothing else in the app needs to change.
export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export async function sendEmail(_input: SendEmailInput): Promise<void> {
  throw new Error(
    "Email provider not yet configured - run `vercel integration add <messaging provider>` and wire its SDK into server/src/lib/email.ts"
  );
}
