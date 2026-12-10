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
