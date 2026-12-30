// Feature: About VideoScrive (Help menu and the start screen): version, author and where to contribute.
export const AUTHOR = { name: 'sabbirsam', profile: 'https://github.com/sabbirsam', repo: 'https://github.com/sabbirsam/VideoScrive' };

export function actions(app, ui, A, x) {
  const { h, modal } = x;
  const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener', class: 'about-link' }, text);
  const dialog = async () => {
    let version = '', built = null;
    try { ({ version, built } = await host.call('app:info')); } catch {}
    modal('About VideoScrive', [
      h('div', { class: 'about' },
        h('img', { class: 'about-logo', src: 'logo.svg', alt: '' }),
        h('h2', {}, 'VideoScrive'),
        h('p', { class: 'dim' }, version ? `Version ${version}${built ? `, built ${new Date(built).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : ''}` : ''),
        h('p', {}, 'A video editor you can drive by hand, by voice, or with any AI over MCP.'),
        h('p', { class: 'about-love' }, 'Made with ', h('span', { class: 'heart', 'aria-label': 'love' }, '♥'), ' by ', link(AUTHOR.profile, AUTHOR.name)),
        h('div', { class: 'about-links' },
          link(AUTHOR.profile, 'GitHub profile: github.com/sabbirsam'),
          link(AUTHOR.repo, 'Source and contributions: github.com/sabbirsam/VideoScrive')),
        h('p', { class: 'dim' }, 'Ideas, bug reports and pull requests are welcome on the repository.')),
    ]);
  };
  return { about: A('About VideoScrive', '', () => app.attempt(dialog)) };
}
export const menus = { Help: ['about'] };

export async function selftests({ test, ok }) {
  await test('About window shows the author and contribute links', async () => {
    app.actions.about.run();
    let box;
    for (let i = 0; i < 40 && !box; i++) { await new Promise((r) => setTimeout(r, 50)); box = [...document.querySelectorAll('.shade')].pop()?.querySelector('.about'); }
    ok(box, 'About window did not open');
    const hrefs = [...box.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    ok(hrefs.includes(AUTHOR.profile) && hrefs.includes(AUTHOR.repo), 'links ' + hrefs.join(' '));
    ok(/Made with ♥ by sabbirsam/.test(box.textContent.replace(/\s+/g, ' ')), 'love line missing');
    const sh = [...document.querySelectorAll('.shade')].pop(); sh?.querySelector('header button')?.click(); sh?.remove();
  });
}
