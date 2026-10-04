// Sign a test account in without the Email provider (it's disabled in production, QA-42): the admin
// API mints a one-time login link and we redeem its token, which sets the same session cookies a
// browser would get. Test accounts only; nothing is ever emailed.
export async function signInTestUser(admin, ssr, email) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  const { error: e2 } = await ssr.auth.verifyOtp({ type: "magiclink", token_hash: data.properties.hashed_token });
  if (e2) throw e2;
}
