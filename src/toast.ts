/** Short messages that confirm what just happened, optionally with one action (such as Undo). */
const host = document.createElement('div');
host.id = 'toasts';
host.setAttribute('role', 'status');
host.setAttribute('aria-live', 'polite');
document.body.append(host);

export function toast(message: string, opts: { error?: boolean; action?: { label: string; run(): void } } = {}): void {
  // The same message again replaces the old one rather than stacking up.
  for (const old of [...host.children]) if (old.firstChild?.textContent === message) old.remove();
  while (host.children.length > 2) host.firstElementChild!.remove();
  const t = document.createElement('div');
  t.className = opts.error ? 'toast error' : 'toast';
  t.append(Object.assign(document.createElement('span'), { textContent: message }));
  const close = () => t.remove();
  const button = (label: string, run: () => void) => {
    const b = Object.assign(document.createElement('button'), { textContent: label });
    b.onclick = () => { close(); run(); };
    t.append(b);
    return b;
  };
  if (opts.action) button(opts.action.label, opts.action.run);
  if (opts.error) button('✕', () => {}).setAttribute('aria-label', 'Dismiss');
  host.append(t);
  if (!opts.error) setTimeout(close, opts.action ? 8000 : 5000); // errors stay until dismissed
}
