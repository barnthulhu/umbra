'use strict';
// No libraries. Names of nearby networks and devices are attacker-controlled,
// so everything is rendered as text, never as HTML.
(() => {
  if (window.top !== window.self && !window.UMBRA_DEMO) { document.body.textContent = ''; return; }

  const $ = id => document.getElementById(id);
  const view = $('view');
  const NO_SESSION = '0'.repeat(32);
  let sid = load('sid') || NO_SESSION;
  let page = 'home', status = null, net = null, poll = null, scanned = null, picked = null;

  function load(k) { try { return sessionStorage.getItem('um_' + k); } catch { return null; } }
  function save(k, v) { try { v ? sessionStorage.setItem('um_' + k, v) : sessionStorage.removeItem('um_' + k); } catch { /* private window */ } }

  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k in el) el[k] = v;
      else el.setAttribute(k, v);
    }
    el.append(...kids.flat().filter(x => x != null && x !== false));
    return el;
  }

  const ICONS = {
    home: 'M4 11l8-7 8 7v9h-5.5v-6h-5v6H4z',
    wifi: 'M3 9.5a13 13 0 0 1 18 0M6.5 13a8 8 0 0 1 11 0M10 16.5a3 3 0 0 1 4 0M12 19.5v.01',
    vpn: 'M12 3l7.5 3v5.5c0 4.5-3 7.7-7.5 9.5-4.500-1.800-7.500-5-7.500-9.500V6z',
    settings: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.500v5M8 14.500v5',
  };
  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('d', ICONS[name]);
    svg.append(path);
    return svg;
  }
  const showTabs = on => { $('side').hidden = !on; document.body.classList.toggle('tabs', on); };

  class Expired extends Error {}

  async function ubus(object, method, args = {}) {
    const res = await fetch('/ubus', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'call', params: [sid, object, method, args] }),
    });
    const out = await res.json();
    if (out.error) { if (out.error.code === -32002) throw new Expired(); throw new Error('The router could not do that.'); }
    const [code, data] = out.result;
    if (code === 6) throw new Expired();
    if (code !== 0) throw new Error('The router could not do that.');
    return data || {};
  }

  async function wf(method, args) {
    const r = await ubus('umbra', method, args);
    if (!r.ok) throw new Error(r.error || 'The router could not do that.');
    return r;
  }

  async function login(password) {
    sid = NO_SESSION;
    try {
      const r = await ubus('session', 'login', { username: 'root', password });
      sid = r.ubus_rpc_session;
      save('sid', sid);
      return true;
    } catch (e) { if (e instanceof Expired) return false; throw e; }
  }

  function sign(state, headline, detail = '') {
    $('sign').dataset.state = state;
    if ($('headline').textContent !== headline) $('headline').textContent = headline;
    $('detail').textContent = detail;
  }

  let toastTimer;
  function toast(text) {
    $('toast').textContent = text; $('toast').hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 5000);
  }

  function showError(message) {
    view.querySelector('.error')?.remove();
    view.prepend(h('p', { class: 'error', role: 'alert' }, message));
    view.querySelector('.error').scrollIntoView({ block: 'nearest' });
  }

  // Runs an action with its button disabled, and shows any failure.
  async function act(button, fn) {
    view.querySelector('.error')?.remove();
    if (button) button.disabled = true;
    try { await fn(); }
    catch (e) {
      if (e instanceof Expired) return signIn();
      showError(e instanceof TypeError ? 'The router did not answer. Check that you are still connected to it.' : e.message);
    } finally { if (button) button.disabled = false; }
  }

  function form(fields, label, submit) {
    const f = h('form', { onsubmit: e => {
      e.preventDefault();
      act(f.querySelector('button'), () => submit(Object.fromEntries([...f.elements].filter(x => x.name).map(x => [x.name, x.type === 'checkbox' ? x.checked : x.value]))));
    } }, fields, h('button', {}, label));
    return f;
  }
  const field = (label, name, props = {}, help) => h('label', {}, label, help && h('small', {}, help), h('input', { name, required: true, autocapitalize: 'off', spellcheck: false, ...props }));

  /* Signing in and first setup */

  function signIn() {
    stop(); save('sid', null); showTabs(false);
    sign('idle', 'Sign in to your router');
    view.replaceChildren(form([field('Admin password', 'password', { type: 'password', autocomplete: 'current-password' })], 'Sign in', async v => {
      if (!await login(v.password)) throw new Error('That password is not right.');
      await start();
    }));
    view.querySelector('input').focus();
  }

  function setup() {
    stop(); showTabs(false);
    sign('idle', 'Set up your router', 'Stay on the cable until this is done.');
    view.replaceChildren(form([
      field('Admin password', 'password', { type: 'password', minLength: 10, autocomplete: 'new-password' }, 'At least 10 characters. You use it to change settings here.'),
      field('Your Wi-Fi name', 'ssid', { maxLength: 32 }),
      field('Your Wi-Fi password', 'key', { type: 'password', minLength: 8, maxLength: 63, autocomplete: 'new-password' }, '8 to 63 characters. You share it with your devices.'),
    ], 'Save and start Wi-Fi', async v => {
      await wf('setup', v);
      sign('idle', 'Wi-Fi is starting', `Join “${v.ssid}” on your devices in about a minute.`);
      view.replaceChildren(h('p', {}, 'You can unplug the cable from this device once it has joined.'), h('div', { class: 'actions' }, h('button', { onclick: start }, 'Continue')));
    }));
  }

  /* Status */

  const uplinkName = () => ({ cable: 'Network cable', usb: 'USB connection', wifi: status.uplink_ssid || 'Wi-Fi' })[status.uplink];

  function drawSign() {
    const s = status;
    if (s.portal_left > 0) return sign('idle', 'Sign-in window open', `It closes by itself in ${Math.ceil(s.portal_left / 60)} min. ${s.vpn_on ? 'The device that opened it is outside the VPN until then.' : ''}`);
    if (s.uplink === 'none') return sign('idle', 'Not connected', s.vpn_on ? 'Choose a Wi-Fi network or plug in a cable. The VPN starts once you are connected.' : 'Choose a Wi-Fi network or plug in a cable.');
    if (s.vpn_on && s.vpn_up) return sign('safe', 'Protected by VPN', `${uplinkName()} sees only encrypted traffic.`);
    if (s.vpn_on) return sign('stop', 'Internet blocked', 'The VPN has not connected, so nothing is allowed out. If this network has a sign-in page, open it below.');
    if (net === 'portal') return sign('idle', 'This network needs a sign-in');
    if (net === 'offline') return sign('stop', 'No internet here', `${uplinkName()} is connected but does not reach the internet.`);
    sign('idle', 'Online without VPN', `${uplinkName()} can see which sites you visit.`);
  }

  async function refresh() {
    try {
      status = await wf('status');
      if (!status.configured) return setup();
      drawSign();
      if (page === 'home') drawHome();
      if (page === 'wifi' && !picked) drawJoin();
    } catch (e) {
      if (e instanceof Expired) return signIn();
      sign('idle', 'Waiting for the router', 'It may be applying a change. Check that this device is still on its Wi-Fi.');
    }
  }

  async function check() { try { net = (await wf('check')).state; if (status) drawSign(); } catch { net = null; } }

  function stop() { clearInterval(poll); poll = null; }

  async function start() {
    stop();
    await refresh();
    if (!status || !status.configured || sid === NO_SESSION) return;
    $('nav').replaceChildren(...[['home', 'Home'], ['wifi', 'Wi-Fi'], ['vpn', 'VPN'], ['settings', 'Settings']].map(([id, label]) => h('button', { id: 'nav-' + id, onclick: () => go(id) }, icon(id), h('span', {}, label))));
    showTabs(true);
    go('home');
    check();
    let n = 0;
    poll = setInterval(() => { if (document.hidden) return; refresh(); if (++n % 6 === 0) check(); }, 5000);
  }

  function go(id) {
    page = id; picked = null;
    for (const b of $('nav').children) b.id === 'nav-' + id ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
    ({ home: homePage, wifi: wifiPage, vpn: vpnPage, settings: settingsPage })[id]();
    window.scrollTo(0, 0);
  }

  /* Home */

  function homePage() {
    view.replaceChildren(h('div', { class: 'split' },
      h('section', {}, h('h2', {}, 'Where your traffic goes'), h('ol', { class: 'route', id: 'route' }), h('div', { class: 'actions', id: 'home-actions' })),
      h('section', {}, h('h2', {}, 'Devices'), h('ul', { class: 'list', id: 'devices' }))));
    drawHome();
    wf('devices').then(r => {
      const list = $('devices'); if (!list) return;
      list.replaceChildren(...(r.devices.length ? r.devices.map(d => h('li', { class: 'row' }, h('span', {}, d.name && d.name !== '*' ? d.name : 'Unnamed device', h('small', {}, d.ip)))) : [h('li', { class: 'soft' }, 'Devices appear here after they join your Wi-Fi.')]));
    }).catch(() => {});
  }

  let homeKey;
  function drawHome() {
    const route = $('route'); if (!route) return;
    const s = status, up = s.uplink !== 'none', portal = s.portal_left > 0, key = JSON.stringify([s.uplink, s.uplink_ssid, s.vpn_on, s.vpn_up, portal, s.ssid]);
    if (key === homeKey && route.children.length) return; // keeps focus steady
    homeKey = key;
    const stop = (name, note, cls = '') => h('li', { class: cls }, h('strong', {}, name), h('span', {}, note));
    const tunnel = s.vpn_on && s.vpn_up && up && !portal;
    const blocked = !up || (s.vpn_on && !s.vpn_up && !portal);
    route.replaceChildren(...[
      stop('Your devices', `On ${s.ssid || 'your Wi-Fi'}`),
      stop('This router', blocked ? 'Holding traffic here' : tunnel ? 'Encrypts everything' : 'Passes traffic on', tunnel ? 'tunnel' : blocked ? 'blocked' : ''),
      up && stop(uplinkName(), 'The network you are using', tunnel ? 'tunnel' : blocked ? 'blocked' : ''),
      ...(tunnel ? [stop('VPN server', s.vpn_server)] : []),
      stop('Internet', tunnel ? 'Sites see the VPN server’s address' : blocked ? 'Not reachable' : 'Sites see this network’s address'),
    ].filter(Boolean));
    $('home-actions').replaceChildren(...(portal
      ? [h('a', { class: 'button', href: 'http://neverssl.com/', target: '_blank', rel: 'noreferrer' }, 'Open sign-in page'), h('button', { class: 'plain', onclick: e => act(e.target, async () => { await wf('portal_stop'); toast('Sign-in window closed.'); net = null; await refresh(); }) }, 'I’m signed in')]
      : up ? [h('button', { class: 'plain', onclick: e => act(e.target, openPortal) }, 'Sign in to this network')]
        : [h('button', { onclick: () => go('wifi') }, 'Choose Wi-Fi')]));
  }

  async function openPortal() {
    const ip = (await (await fetch('/cgi-bin/umbra-ip')).text()).trim();
    await wf('portal_start', { ip });
    toast('Wait a few seconds, then open the sign-in page.');
    await refresh();
  }

  /* Wi-Fi */

  function security(e) {
    if (!e || !e.enabled) return 'none';
    const a = e.authentication || [], v = e.wpa || [];
    if (a.includes('owe')) return 'owe';
    if (a.includes('802.1x')) return 'company';
    if (a.includes('sae')) return a.includes('psk') ? 'sae-mixed' : 'sae';
    if (a.includes('psk') && v.some(x => x >= 2)) return 'psk2';
    return 'old';
  }

  function wifiPage() {
    view.replaceChildren(h('h2', {}, 'Join a Wi-Fi network'), h('div', { id: 'join' }), h('div', { class: 'actions' }, h('button', { id: 'scan', onclick: e => act(e.target, scan) }, 'Look for networks')), h('ul', { class: 'list', id: 'nets' }));
    drawJoin();
    if (scanned) drawNets(); else act($('scan'), scan);
  }

  function drawJoin() {
    const el = $('join'); if (!el) return;
    const name = status.uplink_ssid, text = { joining: `Joining ${name}. This can take 45 seconds, and your Wi-Fi may drop briefly.`, failed: `Could not join ${name}. Check the password and try again.` }[status.join] || (status.uplink === 'wifi' ? `Connected to ${name}.` : '');
    if (el.dataset.text === text + name) return;
    el.dataset.text = text + name;
    el.replaceChildren(h('p', { class: status.join === 'failed' ? 'error' : '' }, text || 'Pick the network to connect the router to.'),
      name ? h('div', { class: 'actions' }, h('button', { class: 'plain', onclick: e => act(e.target, async () => { await wf('leave'); toast(`Forgot ${name}.`); await refresh(); }) }, `Forget ${name}`)) : '');
  }

  async function scan() {
    const best = new Map();
    let failed = 0;
    $('nets').replaceChildren(h('li', { class: 'soft' }, 'Looking for networks'));
    for (const r of status.radios) {
      let results;
      try { results = (await ubus('iwinfo', 'scan', { device: r.name })).results || []; }
      catch (e) { if (e instanceof Expired) throw e; failed++; continue; }
      for (const n of results) {
        if (!n.ssid || n.ssid === status.ssid) continue;
        const item = { ssid: n.ssid, signal: n.signal, enc: security(n.encryption), radio: r.name, band: r.band }, key = n.ssid + '\n' + item.enc, old = best.get(key);
        if (!old || item.signal > old.signal) best.set(key, item);
      }
    }
    if (failed === status.radios.length) { $('nets')?.replaceChildren(); throw new Error('The router could not scan for networks. Wait a moment and try again.'); }
    scanned = [...best.values()].sort((a, b) => b.signal - a.signal);
    drawNets();
  }

  function drawNets() {
    const list = $('nets'); if (!list) return;
    const note = n => ({ none: 'Open, no password', owe: 'Enhanced Open, not supported yet', company: 'Needs a username, not supported yet', old: 'Outdated security, not supported' })[n.enc] || 'Password needed';
    const strength = s => s > -60 ? 'Strong' : s > -72 ? 'Fair' : 'Weak';
    list.replaceChildren(...(scanned.length ? scanned.map(n => h('li', {}, h('button', { class: 'row', disabled: ['company', 'old', 'owe'].includes(n.enc), onclick: () => joinForm(n) }, h('span', {}, n.ssid, h('small', {}, note(n))), h('small', {}, `${strength(n.signal)}, ${n.band === '5g' ? '5' : '2.4'} GHz`)))) : [h('li', { class: 'soft' }, 'No networks found. Move the router closer to a window or hallway and look again.')]));
  }

  function joinForm(n) {
    picked = n;
    const open = n.enc === 'none';
    view.replaceChildren(h('h2', {}, `Join ${n.ssid}`),
      n.enc === 'none' ? h('p', {}, 'This network has no encryption. Turn on the VPN to keep people nearby from seeing your traffic.') : '',
      form([
        !open && field('Wi-Fi password', 'key', { type: 'password', minLength: 8, maxLength: 63, autocomplete: 'off' }),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'private_mac', checked: true }), h('span', {}, 'Use a private address', h('small', {}, 'Hides the router’s real hardware address. Turn this off if joining fails.'))),
      ], `Join ${n.ssid}`, async v => {
        await wf('join', { radio: n.radio, ssid: n.ssid, encryption: n.enc, key: v.key || '', private_mac: v.private_mac });
        status.join = 'joining'; status.uplink_ssid = n.ssid; net = null;
        go('wifi');
      }),
      h('div', { class: 'actions' }, h('button', { class: 'plain', onclick: () => go('wifi') }, 'Back to networks')));
    view.querySelector('input').focus();
  }

  /* VPN */

  function vpnPage() {
    const s = status;
    const on = s.vpn_on;
    view.replaceChildren(h('h2', {}, 'VPN'),
      h('p', {}, s.vpn_imported ? `Server: ${s.vpn_server}` : 'Add a WireGuard file from your VPN provider or your home server.'),
      h('p', { class: 'soft' }, 'While the VPN is on, your devices can only reach the internet through it. If it drops, traffic stops.'),
      s.vpn_imported ? h('div', { class: 'actions' },
        h('button', { onclick: e => act(e.target, async () => { await wf('vpn_set', { enabled: !on }); toast(on ? 'VPN turned off.' : 'VPN turning on.'); await refresh(); vpnPage(); }) }, on ? 'Turn VPN off' : 'Turn VPN on'),
        !on && h('button', { class: 'plain', onclick: e => act(e.target, async () => { await wf('vpn_remove'); toast('VPN removed.'); await refresh(); vpnPage(); }) }, 'Remove VPN')) : '');
    if (on) return;
    const text = h('textarea', { name: 'config', required: true, spellcheck: false, autocapitalize: 'off' });
    view.append(h('h2', {}, s.vpn_imported ? 'Replace the VPN file' : 'Add a VPN file'),
      form([
        h('label', {}, 'Choose a .conf file', h('input', { type: 'file', accept: '.conf,text/plain', onchange: async e => { if (e.target.files[0]) text.value = await e.target.files[0].text(); } })),
        h('label', {}, 'Or paste its contents', text),
      ], 'Save VPN file', async v => { await wf('vpn_import', { config: v.config }); toast('VPN file saved.'); await refresh(); vpnPage(); }));
  }

  /* Settings */

  function settingsPage() {
    view.replaceChildren(h('h2', {}, 'Your Wi-Fi'),
      form([field('Name', 'ssid', { maxLength: 32, value: status.ssid }), field('New password', 'key', { type: 'password', minLength: 8, maxLength: 63, autocomplete: 'new-password' })], 'Save Wi-Fi', async v => { await wf('wifi_set', v); toast('Wi-Fi saved. Rejoin it on your devices.'); }),
      h('h2', {}, 'Country'),
      h('p', { class: 'soft' }, 'Set this to the country you are in. It controls which Wi-Fi channels and power levels are legal there.'),
      form([field('Two-letter code', 'country', { minLength: 2, maxLength: 2, pattern: '[A-Za-z]{2}', value: status.country })], 'Save country', async v => { await wf('country_set', { country: v.country.toUpperCase() }); toast('Country saved.'); }),
      h('h2', {}, 'More'),
      h('p', {}, 'Every other setting is in OpenWrt’s own interface. Firewall and DNS changes there can weaken the VPN protection.'),
      h('div', { class: 'actions' }, h('a', { class: 'button', href: '/cgi-bin/luci/' }, 'Open advanced settings'), h('button', { class: 'plain', onclick: async () => { try { await ubus('session', 'destroy'); } catch { /* already gone */ } sid = NO_SESSION; signIn(); } }, 'Sign out')));
  }

  (async () => {
    try {
      if (sid !== NO_SESSION) return await start();
      // A new router has no password yet, so an empty one works only then.
      if (await login('')) return await start();
      signIn();
    } catch { sign('stop', 'Router not found', 'Check that this device is connected to the router, then reload.'); }
  })();
})();
