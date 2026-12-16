/** The Help window: how to use the app, backup, privacy and credits. */
import own from '../LICENSE?raw';
import three from '../node_modules/three/LICENSE?raw';
import zustand from '../node_modules/zustand/LICENSE?raw';
import rocketbox from '../public/cast/LICENSE-Rocketbox-MIT.txt?raw';

const SEEN = 'previs.seenHelp';
/** True inside the Mac app, which serves the same files from its own address. */
export const DESKTOP = location.protocol === 'app:';
const DMG = 'https://github.com/Headstone-Hills/hillboards/releases/latest/download/HillBoards.dmg';

const FFLATE = `MIT License

Copyright (c) 2023 Arjun Barrett

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const licence = (name: string, text: string) => `<details><summary>${name}</summary><pre>${esc(text)}</pre></details>`;

// All of this is fixed text written here; nothing from a project or file is ever put in it.
const PAGES: Record<string, string> = {
  'Start here': `
    <p>Plan shots before the shoot, in three steps.</p>
    <ol>
      <li><b>Build</b> the set: type a width and depth and press <b>Add room</b>, or draw walls. Add doors, windows and furniture, or import a room scan. In the scan panel, <b>Remove objects, keep walls</b> clears out its furniture, or <b>Make a blank room this size</b> gives you clean walls instead.</li>
      <li><b>Cast</b> it: add people, drag them into place and choose poses.</li>
      <li><b>Camera</b>: pick your sensor and lens, frame the view, and save shots. Export pictures and a shot list.</li>
    </ol>
    <p><b>Simple</b> hides the specialist controls; <b>Advanced</b> shows everything. Work saves itself in this browser.</p>
    <p class="muted">On a phone or tablet: tap to place, drag to move or turn the view, and pinch to zoom.</p>`,
  Controls: `
    <p><b>Touch</b></p>
    <table>
      <tr><td>Tap</td><td>Choose, or place with a tool</td></tr>
      <tr><td>Drag</td><td>Move an item; on empty space, turn the view</td></tr>
      <tr><td>Two fingers</td><td>Zoom and pan; on the camera picture, change the lens</td></tr>
      <tr><td>Done · Rotate · Delete</td><td>Buttons that appear over the view</td></tr>
      <tr><td>Options</td><td>Opens settings on a phone</td></tr>
    </table>
    <p><b>Mouse and keyboard</b></p>
    <table>
      <tr><td>1 · 2 · 3</td><td>Build · Cast · Camera</td></tr>
      <tr><td>Drag empty space</td><td>Turn the view (with Select or in Cast)</td></tr>
      <tr><td>Right-drag or Shift-drag</td><td>Pan</td></tr>
      <tr><td>Alt-drag</td><td>Turn the view with any tool</td></tr>
      <tr><td>Wheel or pinch</td><td>Zoom</td></tr>
      <tr><td>R</td><td>Rotate the selection</td></tr>
      <tr><td>Arrow keys</td><td>Nudge the selected item or person (Shift: a whole foot)</td></tr>
      <tr><td>Delete</td><td>Remove the selection</td></tr>
      <tr><td>Esc</td><td>Stop drawing or clear the selection</td></tr>
      <tr><td>V · W · D · N · P · L</td><td>Select · Wall · Door · Window · Prop · Light</td></tr>
      <tr><td>Ready-made rooms</td><td>In Build, opens a furnished room with doors and windows; your current room is saved to Rooms first</td></tr>
      <tr><td>Camera details</td><td>In Advanced, beside Export: print the camera setup on each image, in a text file, or both, and choose what goes in</td></tr>
      <tr><td>Camera preview</td><td>In Build and Cast, shows the shot in the corner; click the picture to open Camera mode</td></tr>
      <tr><td>Camera mode</td><td>Drag the camera or its yellow aim dot in the top view; [ and ] turn the corner view; double-click resets it</td></tr>
      <tr><td>G</td><td>Snap to grid on or off</td></tr>
      <tr><td>C</td><td>Fade near walls on or off</td></tr>
      <tr><td>⌘/Ctrl Z, ⇧⌘Z</td><td>Undo, redo</td></tr>
    </table>`,
  'Your data': `
    <p>Your rooms, shots, imported files and downloaded people are stored <b>in this browser, on this device</b>. They are not uploaded and do not follow you to another browser or computer. Clearing this site's data deletes them.</p>
    <p><b>Back up everything</b> saves one file with the open project, all saved rooms and downloaded people. To restore it, here or elsewhere, press <b>Open file</b> and choose that file. (<b>Save file</b> keeps only the open project.)</p>
    <p><button data-act="backup">Back up everything</button></p>`,
  Privacy: `
    <p>HillBoards has no accounts, advertising, analytics or cookies. Your projects and imported files are processed on your device and are never sent to us or anyone else.</p>
    <p>Two things use the internet:</p>
    <ul>
      <li>Loading the app from the website that hosts it. That host may keep ordinary server logs, such as IP addresses.</li>
      <li>Opening <b>More people…</b> and downloading someone. Pictures and files come straight from GitHub (raw.githubusercontent.com), which sees your IP address under GitHub's own privacy policy.</li>
    </ul>
    <p>Once loaded, the app keeps a copy on your device so it can open without a connection.</p>`,
  Credits: `
    <p>HillBoards ${__APP_VERSION__} · © 2026 HillBoards contributors · open source under the MIT licence.</p>
    <ul>
      <li>People: Microsoft Rocketbox avatar library, © Microsoft, MIT licence. Textures resized.</li>
      <li>Furniture: Kenney's Furniture Kit (kenney.nl), CC0 public domain.</li>
      <li>3D engine: three.js, MIT. State: zustand, MIT. Compression: fflate, MIT.</li>
    </ul>
    <p>HillBoards is not made or endorsed by any of these authors. It is a planning tool: check measurements on set, and don't rely on it for rigging, structural or safety decisions.</p>
    ${licence('HillBoards licence', own)}${licence('Microsoft Rocketbox licence', rocketbox)}${licence('three.js licence', three)}${licence('zustand licence', zustand)}${licence('fflate licence', FFLATE)}`,
};

if (!DESKTOP) {
  PAGES['Mac app'] = `
    <p>Run HillBoards as its own app, outside the browser. It works without a connection (only <b>More people…</b> needs one). For macOS 14 or later, Apple silicon and Intel.</p>
    <p><a class="download" href="${DMG}">Download HillBoards.dmg</a></p>
    <ol>
      <li>Open the file and drag <b>HillBoards</b> onto <b>Applications</b>.</li>
      <li>Open it. The app isn't registered with Apple, so the first time macOS will block it.</li>
      <li>Go to <b>System Settings → Privacy &amp; Security</b>, scroll down and press <b>Open Anyway</b>.</li>
    </ol>
    <p>The app keeps its own saved work. To bring yours over, choose <b>Your data → Back up everything</b> here, then <b>Open file</b> in the app.</p>`;
}

export function buildHelp(actions: { backup(): void }): { open(page?: string): void; openOnFirstVisit(): void } {
  const box = document.createElement('dialog');
  box.id = 'help-box';
  box.innerHTML = `<header><b>HillBoards</b><nav>${Object.keys(PAGES).map((p) => `<button data-page="${p}">${p}</button>`).join('')}</nav><button data-act="close" aria-label="Close">✕</button></header><section></section>`;
  document.body.append(box);
  const body = box.querySelector('section')!;
  const show = (page: string) => {
    body.innerHTML = PAGES[page];
    body.scrollTop = 0;
    box.querySelectorAll<HTMLElement>('[data-page]').forEach((b) => b.classList.toggle('active', b.dataset.page === page));
  };
  box.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-page], [data-act]');
    if (t?.dataset.page) show(t.dataset.page);
    else if (t?.dataset.act === 'close' || e.target === box) box.close();
    else if (t?.dataset.act === 'backup') actions.backup();
  });
  box.addEventListener('keydown', (e) => e.stopPropagation()); // app shortcuts stay off while reading
  const open = (page = 'Start here') => { show(page); if (!box.open) box.showModal(); };
  return {
    open,
    openOnFirstVisit() {
      try {
        if (localStorage.getItem(SEEN)) return;
        localStorage.setItem(SEEN, '1');
      } catch { return; }
      open();
    },
  };
}
