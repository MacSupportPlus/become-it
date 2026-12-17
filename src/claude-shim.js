// Lets the installed (Home Screen) Become It use Claude with Jason's own API key.
// Inside claude.ai the app already has window.claude, so this does nothing there.
// The key is kept only in this phone's storage and sent only to api.anthropic.com.
import Anthropic from '@anthropic-ai/sdk';

const KEY_STORE = 'becomeit.apikey';
const MODEL = 'claude-opus-5-5';
const getKey = () => { try { return localStorage.getItem(KEY_STORE) || ''; } catch (e) { return ''; } };

function client() {
  // The key is the user's own and lives only on their own device, so browser use is intended here.
  return new Anthropic({ apiKey: getKey(), dangerouslyAllowBrowser: true });
}

function fail(code, message) { const e = new Error(message); e.code = code; return e; }

function mapError(err) {
  if (err && err.code) return err;
  if (err instanceof Anthropic.AuthenticationError) return fail('bad_key', 'Your Claude API key was not accepted.');
  if (err instanceof Anthropic.PermissionDeniedError) return fail('bad_key', 'Your Claude API key is not allowed to do this.');
  if (err instanceof Anthropic.RateLimitError) return fail('rate_limited', 'Too many requests for now.');
  if (err instanceof Anthropic.APIConnectionError) return fail('offline', 'Could not reach Claude.');
  if (err instanceof Anthropic.APIError) return fail('api_error', err.message);
  return fail('error', String(err && err.message || err));
}

const fileToBlock = f => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => {
    const data = String(r.result).split(',')[1];
    const media_type = /^image\/(png|jpeg|gif|webp)$/.test(f.type) ? f.type : 'image/jpeg';
    res({ type: 'image', source: { type: 'base64', media_type, data } });
  };
  r.onerror = () => rej(fail('error', 'Could not read that image.'));
  r.readAsDataURL(f);
});

async function request(prompt, opts = {}) {
  const content = [];
  for (const f of opts.images || []) content.push(await fileToBlock(f));
  content.push({ type: 'text', text: prompt });
  return {
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: opts.modelTier === 'quick' ? 'low' : 'medium' },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    messages: [{ role: 'user', content }],
  };
}

const textOf = msg => msg.content.filter(b => b.type === 'text').map(b => b.text).join('');
function check(msg) {
  if (msg.stop_reason === 'refusal') throw fail('refused', 'Claude declined this one.');
  return msg;
}

async function sample(prompt, opts = {}) {
  try {
    const params = await request(prompt, opts);
    if (typeof opts.onText === 'function') {
      const stream = client().beta.messages.stream(params);
      let text = '';
      stream.on('text', delta => { text += delta; opts.onText({ text }); });
      return textOf(check(await stream.finalMessage()));
    }
    return textOf(check(await client().beta.messages.create(params)));
  } catch (err) { throw mapError(err); }
}

sample.json = async (prompt, opts = {}) => {
  const text = await sample(prompt, { ...opts, onText: undefined });
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b < a) throw fail('bad_json', 'Claude did not return the expected format.');
  try { return JSON.parse(text.slice(a, b + 1)); } catch (e) { throw fail('bad_json', 'Claude did not return the expected format.'); }
};
sample.limits = async () => ({ images: true });

/* ---------- settings panel ---------- */
function panel() {
  if (document.getElementById('bi-key')) return document.getElementById('bi-key');
  const d = document.createElement('dialog');
  d.id = 'bi-key';
  d.innerHTML = `
<style>
#bi-key{background:#112321;color:#eef6f4;border:1px solid #25504b;border-radius:16px;padding:20px;max-width:420px;width:calc(100% - 32px)}
#bi-key::backdrop{background:rgba(0,0,0,.6)}
#bi-key h3{font-size:28px;margin:0 0 8px}
#bi-key p{margin:0 0 10px;color:#9cb8b3;font-size:15px}
#bi-key a{color:#ffc928}
#bi-key input{width:100%;min-height:44px;border-radius:10px;border:1px solid #25504b;background:#0a1514;color:#eef6f4;padding:0 12px;margin:4px 0 12px}
#bi-key .r{display:flex;gap:8px;flex-wrap:wrap}
#bi-key .m{min-height:1.5em;margin-top:10px;color:#eef6f4}
</style>
<h3>Claude in this app</h3>
<p>Paste your own Claude API key to turn on lessons, smart add, calendar screenshot reading and the anxiety helper here. Strava, the mic and account sync still need the Claude version.</p>
<p>Get a key at <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener">console.anthropic.com</a>. It's paid per use. Your key stays on this phone and goes only to Claude.</p>
<label for="bi-key-in">API key</label>
<input id="bi-key-in" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-...">
<div class="r">
  <button type="button" class="go" id="bi-key-save">Save and test</button>
  <button type="button" id="bi-key-del">Remove key</button>
  <button type="button" id="bi-key-close">Close</button>
</div>
<div class="m" id="bi-key-msg" role="status"></div>`;
  document.body.appendChild(d);
  const msg = d.querySelector('#bi-key-msg'), inp = d.querySelector('#bi-key-in');
  d.querySelector('#bi-key-close').onclick = () => d.close();
  d.querySelector('#bi-key-del').onclick = () => {
    try { localStorage.removeItem(KEY_STORE); } catch (e) {}
    inp.value = ''; msg.textContent = 'Key removed from this phone.'; refreshButton();
  };
  d.querySelector('#bi-key-save').onclick = async () => {
    const k = inp.value.trim();
    if (!k) { msg.textContent = 'Paste your key first.'; return; }
    try { localStorage.setItem(KEY_STORE, k); } catch (e) { msg.textContent = 'This phone would not save the key.'; return; }
    refreshButton();
    if (!navigator.onLine) { msg.textContent = 'Saved. Testing needs internet.'; return; }
    msg.textContent = 'Testing…';
    try { await sample('Reply with the single word: ready', { modelTier: 'quick' }); msg.textContent = 'Works! Claude is on in this app.'; }
    catch (e) { msg.textContent = 'Saved, but the test failed: ' + e.message; }
  };
  return d;
}

let btn;
function refreshButton() {
  if (!btn) return;
  const on = !!getKey();
  btn.textContent = on ? '✦ Claude on' : '✦ Add Claude';
  btn.setAttribute('aria-label', on ? 'Claude settings: on' : 'Add your Claude key');
}
function addButton() {
  btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'bi-key-btn';
  btn.style.cssText = 'position:fixed;top:calc(8px + env(safe-area-inset-top));right:8px;z-index:50;min-height:36px;padding:0 12px;border-radius:18px;background:#173431;color:#ffc928;border:1px solid #25504b;font-weight:800;font-size:14px;opacity:.9';
  btn.onclick = () => { const d = panel(); d.querySelector('#bi-key-in').value = getKey(); d.querySelector('#bi-key-msg').textContent = ''; d.showModal(); };
  document.body.appendChild(btn);
  refreshButton();
}

if (!window.claude) {
  window.claude = { use: async name => (name === 'sample' && getKey() ? sample : null) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton);
  else addButton();
}
