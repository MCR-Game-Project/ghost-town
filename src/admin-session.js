// Small helpers for the admin pages when signed in with the password
// (admin.ustadt.com). Google sign-in on pages.dev is untouched.
const base = import.meta.env.BASE_URL;

// Session expired or not signed in: go to the sign-in page, then come back here.
export function goToSignIn() {
  const next = encodeURIComponent(`${location.pathname}${location.search}`);
  location.href = `${base}admin/login?next=${next}`;
}

// The Sign out button is only for the password sign-in.
export async function showSignOut() {
  try {
    const response = await fetch(`${base}admin/api/me`, { cache: "no-store" });
    const me = await response.json();
    const form = document.getElementById("signout");
    if (response.ok && me.via === "password" && form) form.hidden = false;
  } catch {
    // Leave the button hidden.
  }
}
