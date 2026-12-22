// public/js/gate.js
//
// Logic for the closed-beta gate screen (views/gate.ejs): the "Log out"
// link, plus the invite-code redemption form when the requireInviteCode
// site setting is on (Admin Panel -> Site tab / server/routes/site-settings.js).
// This used to live in an inline <script> tag inside gate.ejs, but the
// app runs under a strict Content-Security-Policy with script-src:
// 'self', which blocks inline scripts outright - so, same as
// 00-session.js, it has to live in its own file and be loaded via a
// <script src="..."> tag instead.
(function () {
  const logoutBtn = document.getElementById('gate-logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      await fetch('/api/auth/logout', { method: 'POST' });
      window.location.reload();
    });
  }

  // Only present when requireInviteCode is on (see gate.ejs) - when
  // it's off, this screen shows the "access revoked, contact Tachykir"
  // dead end instead and there's no form to wire up.
  const redeemForm = document.getElementById('redeem-form');
  if (redeemForm) {
    redeemForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('redeem-code-input');
      const errorEl = document.getElementById('redeem-error');
      errorEl.style.display = 'none';

      const code = input.value.trim();
      if (!code) return;

      try {
        const res = await fetch('/api/access/redeem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code })
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          errorEl.textContent = body.error || 'Could not redeem that code.';
          errorEl.style.display = 'block';
          return;
        }
        window.location.reload();
      } catch (err) {
        errorEl.textContent = 'Could not reach the server - try again.';
        errorEl.style.display = 'block';
      }
    });
  }
})();
