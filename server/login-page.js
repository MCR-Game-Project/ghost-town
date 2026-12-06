// The sign-in page HTML for admin.ustadt.com (plain English, Ghost Town colours).
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function loginPage({ next = "/admin/", message = "", email = "" } = {}) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="robots" content="noindex" />
<title>Sign in · Our Town admin</title>
<style>
:root { color-scheme: light; --ink: #24180f; --paper: #f6eddc; --line: #6d4b32; --brick: #7c342c; --cream: #fbf5ea; }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; background: #2a1d13; font-family: Georgia, "Iowan Old Style", Palatino, "Palatino Linotype", serif; color: var(--ink); -webkit-text-size-adjust: 100%; display: grid; place-items: center; padding: 16px; }
main { width: 100%; max-width: 420px; background: var(--paper); border: 1px solid var(--line); box-shadow: 0 10px 30px rgba(0, 0, 0, 0.3); padding: 22px 22px 24px; }
.eyebrow { margin: 0; color: var(--brick); font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; }
h1 { margin: 4px 0 8px; font-size: 28px; }
p { line-height: 1.45; margin: 0 0 12px; }
label { display: block; margin: 12px 0 0; font-size: 14px; font-weight: bold; }
input { display: block; width: 100%; margin-top: 4px; padding: 10px; font: 16px Georgia, serif; color: var(--ink); background: #fffdf8; border: 1px solid var(--line); border-radius: 4px; }
button { margin-top: 18px; width: 100%; padding: 12px 18px; font: bold 16px Georgia, serif; color: var(--cream); background: var(--brick); border: 1px solid #4d1d17; border-radius: 4px; cursor: pointer; }
button:focus-visible, input:focus-visible { outline: 3px solid #e2b04a; outline-offset: 2px; }
.notice { background: #f3dcc8; border: 1px solid var(--line); padding: 10px 12px; font-weight: bold; margin: 12px 0 0; }
.hint { font-size: 14px; color: #4b3726; margin-top: 16px; }
</style>
</head>
<body>
<main>
  <p class="eyebrow">Our Town · Administrator</p>
  <h1>Sign in</h1>
  <p>Enter your email and password to review photo submissions and renderings.</p>
  ${message ? `<p class="notice" role="alert">${esc(message)}</p>` : ""}
  <form method="post" action="/admin/login">
    <input type="hidden" name="next" value="${esc(next)}" />
    <label>Email
      <input type="email" name="email" value="${esc(email)}" autocomplete="username" autocapitalize="off" spellcheck="false" required ${email ? "" : "autofocus"} />
    </label>
    <label>Password
      <input type="password" name="password" autocomplete="current-password" required ${email ? "autofocus" : ""} />
    </label>
    <button type="submit">Sign in</button>
  </form>
  <p class="hint">You stay signed in on this device for 30 days unless you choose Sign out.</p>
</main>
</body>
</html>`;
}

