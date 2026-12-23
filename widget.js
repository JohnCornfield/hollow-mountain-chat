(function() {
  const style = document.createElement('style');
  style.textContent = `
    #hm-chat-btn {
      position: fixed; bottom: 24px; right: 24px; z-index: 9999;
      width: 60px; height: 60px; border-radius: 50%; background: #005FFF;
      color: white; border: none; font-size: 24px; cursor: pointer;
      box-shadow: 0 4px 12px rgba(0,0,0,0.2);
    }
    #hm-chat-box {
      position: fixed; bottom: 100px; right: 24px; width: 360px; max-width: 90vw;
      height: 480px; background: white; border-radius: 12px; box-shadow: 0 8px 24px rgba(0,0,0,0.15);
      display: none; flex-direction: column; z-index: 9999; overflow: hidden;
      font-family: system-ui, sans-serif;
    }
    #hm-chat-header {
      background: #005FFF; color: white; padding: 16px; font-weight: 600;
    }
    #hm-chat-messages {
      flex: 1; overflow-y: auto; padding: 16px; background: #f8f9fa;
    }
    .hm-msg { margin-bottom: 12px; max-width: 85%; padding: 10px 14px; border-radius: 16px; line-height: 1.4; }
    .hm-msg.user { background: #005FFF; color: white; margin-left: auto; }
    .hm-msg.bot { background: white; border: 1px solid #e5e7eb; }
    #hm-chat-input {
      display: flex; border-top: 1px solid #e5e7eb;
    }
    #hm-chat-input input {
      flex: 1; border: none; padding: 14px; outline: none;
    }
    #hm-chat-input button {
      background: #005FFF; color: white; border: none; padding: 0 16px; cursor: pointer;
    }
  `;
  document.head.appendChild(style);

  const btn = document.createElement('button');
  btn.id = 'hm-chat-btn';
  btn.innerHTML = '💬';
  btn.onclick = () => {
    const box = document.getElementById('hm-chat-box');
    box.style.display = box.style.display === 'flex' ? 'none' : 'flex';
  };
  document.body.appendChild(btn);

  const box = document.createElement('div');
  box.id = 'hm-chat-box';
  box.innerHTML = `
    <div id="hm-chat-header">Hollow Mountain</div>
    <div id="hm-chat-messages"></div>
    <div id="hm-chat-input">
      <input type="text" placeholder="Ask about marketing or AI agents..." />
      <button>Send</button>
    </div>
  `;
  document.body.appendChild(box);

  const messagesEl = box.querySelector('#hm-chat-messages');
  const input = box.querySelector('input');
  const sendBtn = box.querySelector('button');

  let history = [];

  function addMsg(text, who) {
    const div = document.createElement('div');
    div.className = 'hm-msg ' + who;
    div.textContent = text;
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  async function send() {
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    addMsg(text, 'user');
    history.push({ role: 'user', content: text });

    addMsg('Thinking...', 'bot');
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history })
      });
      const data = await res.json();
      messagesEl.lastChild.remove();
      const reply = data.reply || 'Sorry, something went wrong.';
      addMsg(reply, 'bot');
      history.push({ role: 'assistant', content: reply });
    } catch (e) {
      messagesEl.lastChild.remove();
      addMsg('Could not reach the agent. Please try again or email us.', 'bot');
    }
  }

  sendBtn.onclick = send;
  input.onkeydown = (e) => { if (e.key === 'Enter') send(); };

  // Greeting
  addMsg('Hi, I\'m the Hollow Mountain agent. Ask me about our marketing services or AI agents for small businesses.', 'bot');
})();
