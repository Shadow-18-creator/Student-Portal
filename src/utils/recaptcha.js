export const RECAPTCHA_SITE_KEY = "6Ldax0YuAAAAACNjEbV7YYySzlyBq5OEOhVj7Aa9";

/**
 * Runs Google reCAPTCHA Enterprise for the given action ("LOGIN", "SUBMIT_QUERY", etc.)
 * and returns the verification token, or null if unavailable.
 */
export async function executeRecaptcha(action = "LOGIN") {
  try {
    const gc = window.grecaptcha?.enterprise;
    if (!gc) return null;
    return await new Promise((resolve) => {
      gc.ready(async () => {
        try {
          const token = await gc.execute(RECAPTCHA_SITE_KEY, { action });
          resolve(token || null);
        } catch {
          resolve(null);
        }
      });
    });
  } catch {
    return null;
  }
}