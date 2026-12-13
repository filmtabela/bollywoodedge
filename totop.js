/* Floating "back to top" button. Appears after scrolling down; sits above the phone browser bar. */
(function () {
  if (document.getElementById('be-totop')) return;
  var b = document.createElement('button');
  b.id = 'be-totop';
  b.type = 'button';
  b.setAttribute('aria-label', 'Back to top');
  b.innerHTML = '&uarr;';
  b.setAttribute('style', 'position:fixed;right:16px;bottom:88px;width:46px;height:46px;border-radius:50%;border:0;background:#E91E8C;color:#fff;font-size:22px;font-weight:700;box-shadow:0 6px 18px rgba(0,0,0,.28);cursor:pointer;z-index:9999;display:none;line-height:1');
  b.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
  document.body.appendChild(b);
  window.addEventListener('scroll', function () { b.style.display = window.scrollY > 600 ? 'block' : 'none'; }, { passive: true });
})();

/* ---- App layer (added 13 Dec 2026): back button, installable web app, install option in the Menu. ---- */
(function () {
  var head = document.head;
  function addLink(rel, href, extra) {
    if (document.querySelector('link[rel="' + rel + '"]')) return;
    var l = document.createElement('link'); l.rel = rel; l.href = href;
    if (extra) for (var k in extra) l.setAttribute(k, extra[k]);
    head.appendChild(l);
  }
  function addMeta(name, content) {
    if (document.querySelector('meta[name="' + name + '"]')) return;
    var m = document.createElement('meta'); m.name = name; m.content = content; head.appendChild(m);
  }
  addLink('manifest', '/manifest.webmanifest');
  addLink('apple-touch-icon', '/apple-touch-icon.png');
  addMeta('theme-color', '#111111');
  addMeta('mobile-web-app-capable', 'yes');
  addMeta('apple-mobile-web-app-capable', 'yes');
  addMeta('apple-mobile-web-app-title', 'BollywoodEdge');
  addMeta('apple-mobile-web-app-status-bar-style', 'default');

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function () {}); });
  }

  var path = location.pathname.replace(/\/index\.html$/, '/');
  var isHome = path === '/' || path === '';

  /* Back button (not on the homepage) */
  if (!isHome && !document.getElementById('be-back')) {
    var back = document.createElement('button');
    back.id = 'be-back'; back.type = 'button'; back.setAttribute('aria-label', 'Go back'); back.innerHTML = '&larr;';
    back.setAttribute('style', 'width:38px;height:38px;flex:0 0 38px;border-radius:50%;border:1px solid #D9D3C9;background:#fff;color:#111;font-size:20px;line-height:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:0');
    back.addEventListener('click', function () {
      var sameSite = false;
      try { sameSite = document.referrer && new URL(document.referrer).origin === location.origin; } catch (e) {}
      if (sameSite && history.length > 1) history.back();
      else location.href = path.indexOf('/articles/') === 0 ? '/articles.html' : '/';
    });
    var logo = document.querySelector('header .logo');
    if (logo && logo.parentNode) {
      var wrap = document.createElement('div');
      wrap.setAttribute('style', 'display:flex;align-items:center;gap:12px;min-width:0');
      logo.parentNode.insertBefore(wrap, logo);
      wrap.appendChild(back); wrap.appendChild(logo);
      var st = document.createElement('style'); st.textContent = '@media(max-width:600px){header .tagline{display:none!important}header .header-badge{white-space:nowrap}}'; head.appendChild(st);
    } else {
      back.setAttribute('style', back.getAttribute('style') + ';position:fixed;top:12px;left:12px;z-index:9999;box-shadow:0 4px 14px rgba(0,0,0,.15)');
      document.body.appendChild(back);
    }
  }

  /* Install option in the Menu (hidden once the app is installed) */
  var standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (standalone) return;
  var deferred = null;
  var ua = navigator.userAgent || '';
  var isIOS = /iPhone|iPad|iPod/.test(ua);
  var isMobile = isIOS || /Android/.test(ua);
  function addInstallItem() {
    var nav = document.querySelector('.menu nav');
    if (!nav || document.getElementById('be-install')) return;
    var a = document.createElement('a'); a.id = 'be-install'; a.href = '#'; a.textContent = 'Install app';
    a.style.fontWeight = '700';
    a.addEventListener('click', function (e) {
      e.preventDefault();
      if (deferred) { deferred.prompt(); deferred.userChoice.finally(function () { deferred = null; a.remove(); }); }
      else if (isIOS) alert('To install: tap the Share button in your browser, then "Add to Home Screen".');
      else alert('To install: open your browser menu and choose "Install app" or "Add to Home screen".');
    });
    nav.appendChild(a);
  }
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; addInstallItem(); });
  window.addEventListener('appinstalled', function () { var i = document.getElementById('be-install'); if (i) i.remove(); });
  if (isMobile) document.addEventListener('DOMContentLoaded', addInstallItem); 
  if (document.readyState !== 'loading' && isMobile) addInstallItem();
})();
