/* Hollow Mountain chat widget
 * Embed: <script src="https://YOUR-SITE.netlify.app/widget.js" defer></script>
 * Optional attributes on the script tag:
 *   data-endpoint="https://YOUR-SITE.netlify.app/api/chat"  (defaults to same origin as this script)
 *   data-open="true"  open on load
 */
(function () {
  if (window.__hmChatLoaded) return;
  window.__hmChatLoaded = true;

  var script = document.currentScript;
  var base = '';
  try { base = new URL(script.src).origin; } catch (e) { base = ''; }
  var ENDPOINT = (script && script.getAttribute('data-endpoint')) || (base + '/api/chat');
  var AUTO_OPEN = script && script.getAttribute('data-open') === 'true';
  var STORE_KEY = 'hm_chat_v1';

  var GREETING = "Hi, I'm Hollow Mountain's assistant. Ask me anything about our marketing services or AI agents, or tell me what's eating your week and I'll point you the right way.";
  var STARTERS = [
    'What can an AI agent take off us?',
    'How does pricing work?',
    'What happens on the first call?'
  ];

  // ---------- styles ----------
  var css = [
    ':root{--hm-azure:#005FFF;--hm-summit:#367BF6;--hm-ridge:#2559C1;--hm-midnight:#0D285D;--hm-mdark:#05142B;--hm-rasp:#D91C59;--hm-ink:#0D285D;--hm-bg:#fff;--hm-soft:#F3F6FC;--hm-line:#DCE4F5}',
    '.hm-chat *{box-sizing:border-box;margin:0;padding:0}',
    '.hm-chat{position:fixed;right:20px;bottom:20px;z-index:2147483000;font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:var(--hm-ink);font-size:15px;line-height:1.45}',
    '.hm-launch{display:flex;align-items:center;gap:10px;height:56px;padding:0 20px 0 16px;border:0;border-radius:999px;background:linear-gradient(135deg,var(--hm-azure),var(--hm-ridge));color:#fff;font:600 15px/1 Montserrat,Inter,sans-serif;cursor:pointer;box-shadow:0 10px 30px rgba(13,40,93,.28);transition:transform .15s ease,box-shadow .15s ease}',
    '.hm-launch:hover{transform:translateY(-1px);box-shadow:0 14px 34px rgba(13,40,93,.34)}',
    '.hm-launch svg{width:22px;height:22px;flex:none}',
    '.hm-launch .hm-dot{position:absolute;top:-2px;right:-2px;width:12px;height:12px;border-radius:50%;background:var(--hm-rasp);border:2px solid #fff}',
    '.hm-launch{position:relative}',
    '.hm-panel{position:absolute;right:0;bottom:0;width:380px;max-width:calc(100vw - 24px);height:600px;max-height:calc(100vh - 40px);display:none;flex-direction:column;background:var(--hm-bg);border-radius:18px;overflow:hidden;box-shadow:0 24px 60px rgba(5,20,43,.32);transform-origin:bottom right;animation:hmPop .18s ease-out}',
    '.hm-chat.open .hm-panel{display:flex}.hm-chat.open .hm-launch{display:none}',
    '@keyframes hmPop{from{opacity:0;transform:scale(.96) translateY(8px)}to{opacity:1;transform:none}}',
    '.hm-head{display:flex;align-items:center;gap:12px;padding:16px 16px 14px;background:linear-gradient(135deg,var(--hm-midnight),var(--hm-ridge) 70%,var(--hm-azure));color:#fff}',
    '.hm-mark{width:40px;height:40px;flex:none;border-radius:12px;background:rgba(255,255,255,.12);display:grid;place-items:center}',
    '.hm-mark svg{width:26px;height:26px}',
    '.hm-title{font:800 15px/1.2 Montserrat,Inter,sans-serif;letter-spacing:.01em}',
    '.hm-sub{font-size:12px;opacity:.82;margin-top:3px}',
    '.hm-close{margin-left:auto;width:34px;height:34px;border:0;border-radius:10px;background:rgba(255,255,255,.12);color:#fff;font-size:20px;line-height:1;cursor:pointer}',
    '.hm-close:hover{background:rgba(255,255,255,.22)}',
    '.hm-log{flex:1;overflow-y:auto;padding:16px 14px 8px;background:var(--hm-soft);scroll-behavior:smooth}',
    '.hm-msg{max-width:86%;padding:10px 13px;border-radius:14px;margin-bottom:10px;word-wrap:break-word;white-space:pre-wrap}',
    '.hm-msg.bot{background:#fff;border:1px solid var(--hm-line);border-bottom-left-radius:4px}',
    '.hm-msg.user{background:var(--hm-azure);color:#fff;margin-left:auto;border-bottom-right-radius:4px}',
    '.hm-msg a{color:var(--hm-azure);text-decoration:underline}.hm-msg.user a{color:#fff}',
    '.hm-msg.err{background:#FDECF1;border:1px solid #F5C0D0;color:#8A1038}',
    '.hm-starters{display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 12px}',
    '.hm-starters button{border:1px solid var(--hm-ridge);background:#fff;color:var(--hm-ridge);border-radius:999px;padding:6px 12px;font:500 13px Inter,sans-serif;cursor:pointer}',
    '.hm-starters button:hover{background:var(--hm-ridge);color:#fff}',
    '.hm-typing{display:inline-flex;gap:4px;padding:12px 14px}',
    '.hm-typing i{width:7px;height:7px;border-radius:50%;background:var(--hm-summit);opacity:.5;animation:hmBlink 1.2s infinite}',
    '.hm-typing i:nth-child(2){animation-delay:.2s}.hm-typing i:nth-child(3){animation-delay:.4s}',
    '@keyframes hmBlink{0%,80%,100%{opacity:.3;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}',
    '.hm-form{display:flex;align-items:flex-end;gap:8px;padding:10px 12px;border-top:1px solid var(--hm-line);background:#fff}',
    '.hm-form textarea{flex:1;resize:none;border:1px solid var(--hm-line);border-radius:12px;padding:10px 12px;font:15px/1.4 Inter,sans-serif;color:var(--hm-ink);max-height:120px;outline:none}',
    '.hm-form textarea:focus{border-color:var(--hm-azure);box-shadow:0 0 0 3px rgba(0,95,255,.15)}',
    '.hm-send{width:42px;height:42px;flex:none;border:0;border-radius:12px;background:var(--hm-azure);color:#fff;cursor:pointer;display:grid;place-items:center}',
    '.hm-send:disabled{background:#AFC3EC;cursor:default}.hm-send svg{width:18px;height:18px}',
    '.hm-foot{padding:6px 12px 9px;font-size:11px;color:#5A6B8C;background:#fff;text-align:center}',
    '.hm-foot a{color:inherit;text-decoration:underline}',
    '@media (max-width:480px){.hm-chat{right:12px;bottom:12px}.hm-panel{width:calc(100vw - 24px);height:calc(100vh - 24px);max-height:none;border-radius:16px}}',
    '@media (prefers-reduced-motion:reduce){.hm-panel,.hm-typing i{animation:none}}'
  ].join('');

  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  // ---------- markup ----------
  var iconChat = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>';
  var iconMark = '<svg viewBox="0 0 32 32" fill="none"><path d="M3 26 L13 8 L18 16 L21 12 L29 26 Z" fill="#fff"/><circle cx="16" cy="19" r="4" fill="#2559C1"/></svg>';
  var iconSend = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13"/><path d="M22 2 15 22 11 13 2 9z"/></svg>';

  var root = document.createElement('div');
  root.className = 'hm-chat';
  root.innerHTML =
    '<button class="hm-launch" type="button" aria-label="Chat with Hollow Mountain">' + iconChat + '<span>Ask us anything</span><span class="hm-dot" aria-hidden="true"></span></button>' +
    '<div class="hm-panel" role="dialog" aria-label="Hollow Mountain chat">' +
      '<div class="hm-head"><div class="hm-mark">' + iconMark + '</div><div><div class="hm-title">Hollow Mountain</div><div class="hm-sub">AI assistant. Replies in seconds, a person within a day.</div></div><button class="hm-close" type="button" aria-label="Close chat">&times;</button></div>' +
      '<div class="hm-log" aria-live="polite"></div>' +
      '<form class="hm-form"><textarea rows="1" placeholder="Type your question…" aria-label="Your message"></textarea><button class="hm-send" type="submit" aria-label="Send">' + iconSend + '</button></form>' +
      '<div class="hm-foot">Answers are generated by AI and may be imperfect. <a href="https://hollowmountain.co.uk/privacy-policy/" target="_blank" rel="noopener">Privacy</a></div>' +
    '</div>';
  document.body.appendChild(root);

  var launch = root.querySelector('.hm-launch');
  var closeBtn = root.querySelector('.hm-close');
  var log = root.querySelector('.hm-log');
  var form = root.querySelector('.hm-form');
  var input = form.querySelector('textarea');
  var sendBtn = form.querySelector('.hm-send');

  // ---------- state ----------
  var history = [];
  var busy = false;
  try {
    var saved = JSON.parse(sessionStorage.getItem(STORE_KEY) || 'null');
    if (saved && Array.isArray(saved.history)) history = saved.history.slice(-24);
  } catch (e) { history = []; }

  function persist() {
    try { sessionStorage.setItem(STORE_KEY, JSON.stringify({ history: history })); } catch (e) { /* ignore */ }
  }

  // ---------- rendering ----------
  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function render(text) {
    var h = escapeHtml(text);
    h = h.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    h = h.replace(/(^|[^"'>])(https?:\/\/[^\s<]+[^\s<.,;:)])/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
    h = h.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    h = h.replace(/^\s*[-•]\s+/gm, '• ');
    return h;
  }
  function addMsg(role, text, cls) {
    var div = document.createElement('div');
    div.className = 'hm-msg ' + (role === 'user' ? 'user' : 'bot') + (cls ? ' ' + cls : '');
    div.innerHTML = role === 'user' ? escapeHtml(text) : render(text);
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
    return div;
  }
  function addStarters() {
    var wrap = document.createElement('div');
    wrap.className = 'hm-starters';
    STARTERS.forEach(function (s) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = s;
      b.addEventListener('click', function () { wrap.remove(); send(s); });
      wrap.appendChild(b);
    });
    log.appendChild(wrap);
  }
  function showTyping() {
    var t = document.createElement('div');
    t.className = 'hm-msg bot hm-typing';
    t.innerHTML = '<i></i><i></i><i></i>';
    log.appendChild(t);
    log.scrollTop = log.scrollHeight;
    return t;
  }

  function paintHistory() {
    log.innerHTML = '';
    addMsg('assistant', GREETING);
    if (!history.length) addStarters();
    history.forEach(function (m) { addMsg(m.role, m.content); });
  }

  // ---------- send ----------
  function send(text) {
    text = (text || '').trim();
    if (!text || busy) return;
    busy = true; sendBtn.disabled = true;
    var starters = log.querySelector('.hm-starters'); if (starters) starters.remove();
    addMsg('user', text);
    history.push({ role: 'user', content: text });
    persist();
    input.value = ''; autosize();
    var typing = showTyping();

    fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: history, page: location.href })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        typing.remove();
        if (!res.ok || !res.j || !res.j.reply) throw new Error((res.j && res.j.error) || 'Something went wrong.');
        addMsg('assistant', res.j.reply);
        history.push({ role: 'assistant', content: res.j.reply });
        persist();
      })
      .catch(function (e) {
        typing.remove();
        addMsg('assistant', (e && e.message ? e.message : 'Something went wrong.') + ' You can always email sales@hollowmountain.co.uk.', 'err');
        history.pop(); persist();
      })
      .then(function () { busy = false; sendBtn.disabled = false; input.focus(); });
  }

  function autosize() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 120) + 'px';
  }

  // ---------- events ----------
  function open() {
    root.classList.add('open');
    paintHistory();
    setTimeout(function () { input.focus(); log.scrollTop = log.scrollHeight; }, 50);
  }
  function close() { root.classList.remove('open'); launch.focus(); }

  launch.addEventListener('click', open);
  closeBtn.addEventListener('click', close);
  form.addEventListener('submit', function (e) { e.preventDefault(); send(input.value); });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input.value); }
  });
  input.addEventListener('input', autosize);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && root.classList.contains('open')) close(); });

  // Let the site open the chat from any link: <a href="#chat">
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href="#chat"],[data-hm-chat]');
    if (a) { e.preventDefault(); open(); }
  });
  window.HollowMountainChat = { open: open, close: close };

  if (AUTO_OPEN || location.hash === '#chat') open();
})();
