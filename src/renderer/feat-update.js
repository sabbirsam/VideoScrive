// Feature: updates from the team's own folder or https address (Help menu, and a quiet check after start-up).
export function register(kit) {
  kit.def('check_updates', 'See whether a newer VideoScrive has been released on GitHub (sabbirsam/VideoScrive), comparing version numbers.', {}, [], async () => host.call('update:check'), { reads: true });
}

export function actions(app, ui, A, x) {
  const { h, modal } = x;
  // Downloads the checked installer, then asks before closing VideoScrive to install it.
  const install = async (r) => {
    await app.busy(`Downloading VideoScrive ${r.latest}`, async () => host.call('update:download'));
    const m2 = modal('Install the update', [h('p', {}, `VideoScrive ${r.latest} is downloaded and checked. Save your project first: VideoScrive closes while the installer runs, and your projects and settings stay.`), h('div', { class: 'row' }, h('button', { class: 'btn hot', onclick: () => app.attempt(async () => { await host.call('update:install'); m2.close(); }) }, 'Install now'), h('button', { class: 'btn', onclick: () => m2.close() }, 'Later'))]);
  };
  const notes = (r) => (r.notes ? h('pre', { class: 'upnotes' }, r.notes.replace(/\r/g, '').trim().slice(0, 1200)) : null);
  // Help, Check for updates (also on the start screen): looks at GitHub at once, no address to type.
  const dialog = async () => {
    const st = await host.call('update:get'), msg = h('p', {}, 'Looking for a newer version on GitHub…'), more = h('div', { class: 'col' }), auto = h('input', { type: 'checkbox', checked: st.auto, onchange: (e) => host.call('update:set', { auto: e.target.checked }) });
    const page = h('button', { class: 'btn', onclick: () => app.attempt(() => host.call('update:page')) }, 'See it on GitHub');
    const m = modal('Check for updates', [h('p', { class: 'dim' }, `You have VideoScrive ${st.version}. New versions come from github.com/${st.repo}.`), msg, more, h('label', { class: 'row' }, auto, 'Check after start-up and tell me once'), h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => app.attempt(check) }, 'Check again'), page)]);
    const check = async () => {
      msg.textContent = 'Looking for a newer version on GitHub…'; more.replaceChildren();
      try {
        const r = await host.call('update:check'); app.update = r.status === 'available' ? r : null; app.emit?.('update');
        if (r.status === 'available') { msg.textContent = `VideoScrive ${r.latest} is out. You have ${r.version}.`; more.replaceChildren(notes(r), h('div', { class: 'row' }, h('button', { class: 'btn hot', onclick: () => app.attempt(async () => { m.close(); await install(r); }) }, `Download and install ${r.latest}`))); }
        else if (r.status === 'no_installer') msg.textContent = `VideoScrive ${r.latest} is out, but its release has no Windows installer yet. See it on GitHub.`;
        else if (r.status === 'none') msg.textContent = 'No version has been released on GitHub yet.';
        else msg.textContent = `You have the newest version (${r.version}).`;
      } catch (e) { msg.textContent = 'Could not reach GitHub: ' + e.message; }
    };
    check();
  };
  // After start-up: one notice per run. Closing it (or Later) hides it until VideoScrive is started again;
  // the start screen and Help, Check for updates still offer the update.
  const notice = (r) => {
    document.querySelector('.upnotice')?.remove();
    const close = () => card.remove(), card = h('div', { class: 'upnotice', role: 'status' },
      h('div', { class: 'row' }, h('b', { class: 'grow' }, `VideoScrive ${r.latest} is available`), h('button', { class: 'tx', title: 'Close', 'aria-label': 'Close', onclick: close }, '✕')),
      h('p', { class: 'dim' }, `You have ${r.version}. ${r.notes ? r.notes.replace(/\s+/g, ' ').slice(0, 140) + (r.notes.length > 140 ? '…' : '') : ''}`),
      h('div', { class: 'row' }, h('button', { class: 'btn hot', onclick: () => { close(); app.attempt(() => install(r)); } }, 'Update now'), h('button', { class: 'btn', onclick: close }, 'Later')));
    document.body.append(card);
  };
  if (!new URLSearchParams(location.search).has('selftest')) setTimeout(async () => { try { const st = await host.call('update:get'); if (!st.auto) return; const r = await host.call('update:check'); if (r.status !== 'available') return; app.update = r; app.emit?.('update'); const b = [...document.querySelectorAll('.home2 .hnav')].find((q) => /Check for updates/.test(q.textContent)); if (b) { b.lastChild.textContent = `Update to ${r.latest}`; b.classList.add('on'); } if (await host.call('update:notice')) notice(r); } catch {} }, 6000);
  app.checkUpdates = () => app.attempt(dialog);
  return { updates: A('Check for updates', '', () => app.attempt(dialog)) };
}
export const menus = { Help: ['updates'] };

export async function selftests({ test, ok }) {
  await test('updates from a team folder are checked before install', async () => {
    const was = await host.call('update:get'), body = 'pretend installer', hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body)))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const exe = await host.call('test:write', { name: 'VideoScrive-Setup-99.0.0.exe', text: body }), dir = exe.replace(/[\\/][^\\/]+$/, '');
    try {
      ok((await host.call('update:set', { feed: 'not a path' }).catch((e) => e.message)).includes('full path'), 'a bad feed was accepted');
      await host.call('test:write', { name: 'latest.json', text: JSON.stringify({ version: '99.0.0', file: 'VideoScrive-Setup-99.0.0.exe', sha256: hash, notes: 'Test' }) }); await host.call('update:set', { feed: dir });
      const r = await host.call('update:check'); ok(r.status === 'available' && r.latest === '99.0.0', JSON.stringify(r));
      const d = await host.call('update:download'); ok(/99\.0\.0\.exe$/.test(d.file), 'download ' + JSON.stringify(d));
      await host.call('test:write', { name: 'latest.json', text: JSON.stringify({ version: '99.0.0', file: 'VideoScrive-Setup-99.0.0.exe', sha256: '0'.repeat(64) }) });
      ok((await host.call('update:download').catch((e) => e.message)).includes('checksum'), 'a wrong checksum was accepted');
      await host.call('test:write', { name: 'latest.json', text: JSON.stringify({ version: '0.0.1', file: 'VideoScrive-Setup-99.0.0.exe', sha256: hash }) }); ok((await host.call('update:check')).status === 'current', 'older version offered');
      // The start-up notice shows once per run: the first ask is yes, later asks are no until VideoScrive starts again.
      const n1 = await host.call('update:notice'), n2 = await host.call('update:notice'); ok(n2 === false && typeof n1 === 'boolean', `notice ${n1} then ${n2}`);
      // The window checks at once and has no address to type.
      app.checkUpdates(); let m; for (let i = 0; i < 40 && !(m = [...document.querySelectorAll('.modal')].find((q) => /Check for updates/.test(q.textContent) && /newest version/.test(q.textContent))); i++) await new Promise((r) => setTimeout(r, 100));
      ok(m && !m.querySelector('input:not([type=checkbox])') && /You have VideoScrive/.test(m.textContent), 'update window: ' + (m?.textContent || 'did not open').slice(0, 200)); m.querySelector('.x, [aria-label=Close], button[title=Close]')?.click();
    } finally { await host.call('update:set', { feed: was.feed || '' }); }
  });
}
