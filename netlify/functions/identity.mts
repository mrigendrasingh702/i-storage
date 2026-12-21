import type { UserLoginEvent, UserSignupEvent } from "@netlify/functions";

// The only account allowed to be an admin.
const ADMIN_EMAIL = "mrigendrasingh702@gmail.com";

// Give the admin role to the owner email and strip it from everyone else,
// so the role can't be granted to any other account.
function withRoles(event: UserSignupEvent | UserLoginEvent) {
  const user = event.user;
  const isOwner = (user.email ?? "").trim().toLowerCase() === ADMIN_EMAIL;
  const current = ((user.appMetadata?.roles as string[] | undefined) ?? []).filter((r) => r !== "admin");
  const roles = isOwner ? [...current, "admin"] : current;
  return { user: { ...user, appMetadata: { ...user.appMetadata, roles } } };
}

export default {
  userSignup: withRoles,
  userLogin: withRoles,
};
