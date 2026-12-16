# HillBoards

Film previsualisation in the browser: build a set, place a cast, frame shots. Everything runs on the
visitor's own device; there is no server code, account or analytics.

Works with a mouse and keyboard, and has a touch layout for phones and tablets.

## Develop

```bash
npm install
npm run dev      # http://localhost:5173
npm test
npm run build    # output in dist/
npm run preview  # serve dist/ (offline support only exists in the built app)
```

## Publish

`dist/` is a static site. Upload it to any HTTPS host (HTTPS is required for install and offline use).

- **Cloudflare Pages / Netlify**: build command `npm run build`, publish directory `dist`.
  `public/_headers` is applied automatically.
- **GitHub Pages**: publish the contents of `dist/`. Paths are relative, so a subfolder works.

Each release: raise `version` in `package.json`, run `npm test` and `npm run build`, upload `dist/`.
Visitors get the new version after closing all HillBoards windows.

## Release checklist

- [ ] Check that the name "HillBoards" is free to use (trademark and domain search).
- [ ] Add a contact address for bug reports and privacy questions (Help → Privacy, `src/help.ts`).
- [ ] Check the privacy text against the chosen host's logging.
- [ ] Try it in Safari, Chrome, Firefox and Edge, on Mac and Windows, and on an iPad.

## Mac app

```bash
npm run app   # release/HillBoards.dmg
```

Attach the DMG to a GitHub release named `HillBoards.dmg`; Help → Mac app links to the latest one.
It is signed only locally, so macOS asks users to approve it once (System Settings → Privacy & Security).

## Licence

MIT, see [LICENSE](LICENSE). Bundled people, furniture and libraries keep their own licences.

## Notes

- Browser storage keys and databases are still named `previs…`, so earlier work is found. Don't rename them.
- The extra-people list is pinned to one Rocketbox revision (`src/people.ts`, `src/rocketbox.ts`).
- Third-party credits and licences are shown in Help → Credits.
