/* Zuri public/authenticated website switcher.
   Public pages stay accessible; the account controls reflect the verified server session. */
(() => {
  if (window.__zuriAccountSwitcherLoaded) return;
  window.__zuriAccountSwitcherLoaded = true;

  const oldTools = document.getElementById('zuri-session-tools');
  if (oldTools) oldTools.remove();

  ['zuriAccountLink', 'zuriDashboardLink', 'zuriSignOut'].forEach((id) => {
    const old = document.getElementById(id);
    if (old) { old.hidden = true; old.style.setProperty('display', 'none', 'important'); }
  });

  const style = document.createElement('style');
  style.textContent = `
    #zuri-account-switcher{position:fixed;top:12px;right:14px;z-index:100000;display:flex;align-items:center;gap:7px;padding:7px 9px;background:#061d34;border:1px solid rgba(255,255,255,.24);border-radius:999px;box-shadow:0 5px 20px rgba(0,0,0,.2);font:600 12px/1.2 Inter,Arial,sans-serif}
    #zuri-account-switcher a,#zuri-account-switcher button{display:inline-flex;align-items:center;gap:6px;padding:8px 11px;border:0;border-radius:999px;background:transparent;color:#fff;text-decoration:none;font:inherit;cursor:pointer;white-space:nowrap}
    #zuri-account-switcher a:hover,#zuri-account-switcher button:hover{background:rgba(255,255,255,.14)}
    #zuri-account-switcher .zuri-account-primary{background:#ffbd19;color:#061d34}
    #zuri-account-switcher .zuri-account-signout{background:#b93636;color:#fff}
    #zuri-account-switcher [hidden]{display:none!important}
    #zuri-account-switcher .zuri-account-name{max-width:180px;overflow:hidden;text-overflow:ellipsis;color:#dce8f3;padding:0 5px}
    @media(max-width:640px){#zuri-account-switcher{top:7px;right:7px;gap:2px;padding:5px}#zuri-account-switcher a,#zuri-account-switcher button{padding:7px 9px;font-size:11px}#zuri-account-switcher .zuri-account-name{display:none}}
  `;
  document.head.appendChild(style);

  const nav = document.createElement('nav');
  nav.id = 'zuri-account-switcher';
  nav.setAttribute('aria-label', 'Zuri account navigation');
  nav.innerHTML = `
    <span class="zuri-account-name" id="zuri-account-name" hidden></span>
    <a class="zuri-account-primary" id="zuri-account-signin" href="/account.html">Client Login / Register</a>
    <a class="zuri-account-primary" id="zuri-account-dashboard" href="/dashboard.html" hidden>Dashboard</a>
    <button class="zuri-account-signout" id="zuri-account-signout" type="button" hidden>Sign out</button>
  `;
  document.body.appendChild(nav);

  const signin = nav.querySelector('#zuri-account-signin');
  const dashboard = nav.querySelector('#zuri-account-dashboard');
  const signout = nav.querySelector('#zuri-account-signout');
  const name = nav.querySelector('#zuri-account-name');

  fetch('/api/auth/me', {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json' }
  })
    .then(async (response) => {
      const type = response.headers.get('content-type') || '';
      if (!response.ok || !type.toLowerCase().includes('application/json')) return null;
      const data = await response.json();
      return data && data.ok && data.user ? data.user : null;
    })
    .then((user) => {
      if (!user) {
        document.documentElement.dataset.zuriView = 'public';
        return;
      }
      document.documentElement.dataset.zuriView = 'authenticated';
      if (window.location.pathname === '/account.html' && !new URLSearchParams(window.location.search).has('google_error')) {
        window.location.replace(user.is_admin ? '/admin.html' : (user.dashboard_url || (user.account_type === 'transporter' ? '/public/transporter-documents.html' : '/dashboard.html')));
        return;
      }
      signin.hidden = true;
      // Hide every public login/register link after the server confirms an active session.
      document.querySelectorAll('a[href]').forEach((link) => {
        try {
          const target = new URL(link.getAttribute('href'), window.location.origin);
          if (target.origin === window.location.origin && target.pathname.replace(/\\/+$/, '') === '/account.html') {
            link.hidden = true;
            link.setAttribute('aria-hidden', 'true');
            link.style.setProperty('display', 'none', 'important');
          }
        } catch (_) { /* Ignore malformed or non-navigation links. */ }
      });
      dashboard.hidden = false;
      signout.hidden = false;
      dashboard.href = user.is_admin ? '/admin.html' : (user.dashboard_url || (user.account_type === 'transporter' ? '/public/transporter-documents.html' : '/dashboard.html'));
      dashboard.textContent = user.is_admin ? 'Admin Dashboard' : (user.account_type === 'transporter' ? 'Transporter Portal' : 'Client Dashboard');
      name.hidden = false;
      name.textContent = user.name || user.email || 'Signed in';
      name.title = user.email || '';
    })
    .catch(() => {
      document.documentElement.dataset.zuriView = 'public';
    });

  signout.addEventListener('click', async () => {
    signout.disabled = true;
    signout.textContent = 'Signing out…';
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' }
      });
      if (!response.ok) throw new Error('The server could not end this session.');
      window.location.reload();
    } catch (error) {
      signout.disabled = false;
      signout.textContent = 'Sign out';
      window.alert(error.message || 'Unable to sign out. Please try again.');
    }
  });
})();
