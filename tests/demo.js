// Simulated router for previewing the interface. Never installed on the router.
(() => {
  window.UMBRA_DEMO = true;
  const opt = new URLSearchParams(location.search);
  const s = { ok: true, configured: !opt.has('setup'), uplink: 'none', uplink_ssid: '', join: '', ssid: 'Our travel Wi-Fi', country: 'US', vpn_imported: false, vpn_on: false, vpn_up: false, vpn_age: -1, vpn_server: '', portal_left: 0, radios: [{ name: 'radio0', band: '2g' }, { name: 'radio1', band: '5g' }] };
  const wpa2 = { enabled: true, wpa: [2], authentication: ['psk'] };
  const nets = [['Hotel Guest', -48, { enabled: false }], ['Mudi 7', -55, { enabled: true, wpa: [2, 3], authentication: ['psk', 'sae'] }], ['Lobby Cafe', -70, wpa2], ['Staff', -74, { enabled: true, wpa: [2], authentication: ['802.1x'] }], ['<img src=x onerror=alert(1)>', -80, wpa2]];
  const api = {
    status: () => ({ ...s }), check: () => ({ ok: true, state: s.uplink === 'none' ? 'offline' : 'online' }),
    devices: () => ({ ok: true, devices: [{ name: 'Phone', ip: '192.168.77.101' }, { name: 'Laptop', ip: '192.168.77.102' }] }),
    setup: a => { s.configured = true; s.ssid = a.ssid; }, wifi_set: a => { s.ssid = a.ssid; }, country_set: a => { s.country = a.country; },
    join: a => { s.join = 'joining'; s.uplink_ssid = a.ssid; setTimeout(() => { s.join = 'joined'; s.uplink = 'wifi'; if (s.vpn_on) s.vpn_up = true; }, 2500); },
    leave: () => { s.uplink = 'none'; s.uplink_ssid = ''; s.join = ''; s.vpn_up = false; },
    vpn_import: a => { const m = /Endpoint\s*=\s*([^:\s]+)/i.exec(a.config); if (!m) return { ok: false, error: 'The VPN server address is missing or not supported.' }; s.vpn_imported = true; s.vpn_server = m[1]; },
    vpn_remove: () => { s.vpn_imported = false; }, vpn_set: a => { s.vpn_on = a.enabled; s.vpn_up = false; if (a.enabled && s.uplink !== 'none') setTimeout(() => { s.vpn_up = true; }, 3000); },
    portal_start: () => { s.portal_left = 300; s.vpn_up = false; }, portal_stop: () => { s.portal_left = 0; if (s.vpn_on) s.vpn_up = true; },
  };
  window.fetch = async (url, init) => {
    if (url !== '/ubus') return { text: async () => '192.168.77.101' };
    const [, obj, method, args] = JSON.parse(init.body).params;
    let data;
    if (obj === 'session') data = { ubus_rpc_session: 'demo' };
    else if (obj === 'iwinfo') { await new Promise(r => setTimeout(r, 300)); data = { results: nets.map(([ssid, signal, encryption]) => ({ ssid, signal: signal - (args.device === 'radio0' ? 4 : 0), encryption })) }; }
    else data = api[method](args) || { ok: true };
    return { json: async () => ({ result: [0, data] }) };
  };
})();
