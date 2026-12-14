export const RECAPTCHA_SITE_KEY = "6Ldax0YuAAAAACNjEbV7YYySzlyBq5OEOhVj7Aa9";

/**
 * Runs Google reCAPTCHA Enterprise with a 1.5s timeout so slow/blocked
 * third-party scripts never delay login or query submission.
 */
export async function executeRecaptcha(action = "LOGIN") {
  try {
    const gc = window.grecaptcha?.enterprise;
    if (!gc) return null;
    const execPromise = new Promise((resolve) => {
      gc.ready(async () => {
        try {
          const token = await gc.execute(RECAPTCHA_SITE_KEY, { action });
          resolve(token || null);
        } catch {
          resolve(null);
        }
      });
    });
    const timeoutPromise = new Promise((resolve) =>
      setTimeout(() => resolve(null), 1500)
    );
    return await Promise.race([execPromise, timeoutPromise]);
  } catch {
    return null;
  }
}