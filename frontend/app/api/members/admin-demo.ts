export function adminDemoCredentials() {
  if (process.env.PHARMACY_ORDER_DEBUG === "1") return null;
  const demoLoginEnabled = process.env.DEMO_LOGIN_ENABLED === "true";
  if (!demoLoginEnabled && process.env.NODE_ENV !== "development") return null;

  const backendOrigin = process.env.API_ORIGIN || "http://127.0.0.1:4100";
  if (!demoLoginEnabled && !/^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/?$/.test(backendOrigin)) return null;

  const email = process.env.ADMIN_TEST_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_TEST_PASSWORD;
  if (!email?.endsWith("@example.test") || !password) return null;

  return { email, password, accountType: "admin" as const };
}
