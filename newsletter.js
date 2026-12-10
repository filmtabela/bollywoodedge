/* BollywoodEdge weekly digest signup box.
   Injects a signup form above the footer on any page that has one.
   Subscribers are stored by Buttondown (free tier). Change BD_USER if the account name differs. */
(function () {
  var BD_USER = 'bollywoodedge';
  var footer = document.querySelector('footer');
  if (!footer || document.getElementById('be-newsletter')) return;
  var box = document.createElement('section');
  box.id = 'be-newsletter';
  box.setAttribute('style', 'max-width:760px;margin:36px auto 0;padding:24px 20px;background:#FFF0F7;border:1px solid #F0D0E8;border-radius:16px;text-align:center;font-family:inherit');
  box.innerHTML =
    '<h2 style="font-family:\'Playfair Display\',serif;font-size:24px;color:#1A0010;margin:0 0 6px">The BollywoodEdge Weekly</h2>' +
    '<p style="color:#2D0020;font-size:15px;line-height:1.5;margin:0 0 14px">Every Friday: the week in Bollywood, Hollywood and world cinema, new releases and box office, plus our latest style guides. Free. One email a week.</p>' +
    '<form action="https://buttondown.com/api/emails/embed-subscribe/' + BD_USER + '" method="post" target="popupwindow" ' +
    'onsubmit="window.open(\'https://buttondown.com/' + BD_USER + '\',\'popupwindow\')" style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">' +
    '<input type="email" name="email" required placeholder="Your email" aria-label="Email address" style="flex:1 1 220px;max-width:320px;padding:12px 14px;border:1.5px solid #E91E8C;border-radius:24px;font-size:15px">' +
    '<input type="hidden" value="1" name="embed">' +
    '<button type="submit" style="padding:12px 22px;background:#E91E8C;color:#fff;border:0;border-radius:24px;font-weight:700;font-size:15px;cursor:pointer">Subscribe</button>' +
    '</form>' +
    '<p style="font-size:12px;color:#6b4a5e;margin:10px 0 0">No spam. Unsubscribe any time. <a href="/privacy.html" style="color:inherit">Privacy</a></p>';
  footer.parentNode.insertBefore(box, footer);
})();
