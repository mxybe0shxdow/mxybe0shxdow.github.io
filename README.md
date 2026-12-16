# MD Shad Ansari — Cinematic Portfolio (enhanced build)

Deploy exactly like the original `deploy` folder: upload the contents of this zip to the web root (Netlify, Vercel static, Cloudflare Pages, any static host). No build step.

## What changed

**Fixes to the original build (these would have broken on any Linux/case-sensitive host)**
- Asset filenames had been lower-cased in the zip while the bundles import them with their original case (`Navbar-BsrtcQdE.js`, `index-BQ4t0S3b.js`, ...). All 11 files restored to their exact referenced names.
- Résumé link pointed to `MD Shad Ansari Resume.pdf`; the file was `md shad ansari resume.pdf`. Renamed.
- Contact-section social links went to generic homepages; they now use the same profile URLs as the side icon rail, with `rel="noopener noreferrer"`.
- Added favicon, meta description, theme-color, Open Graph tags, `<noscript>` message.

**Enhancement layer (`/enhance/enhance.css` + `/enhance/enhance.js`, vanilla, zero dependencies)**
Original content, layout, palette, Geist type, 3D character and GSAP animations are untouched.
- WebGL stage behind the page: aurora light that follows the pointer, mouse-reactive particles, click sparks.
- Scroll-driven 3D faceted gem: travels a curved path between sections, rotates with scroll, disassembles/reassembles, changes colour per section. Drag it to rotate; tap/click it for a 360° spin + particle burst. Clicking the character also triggers a burst.
- Cinematic page wipe with liquid SVG displacement when using ABOUT / WORK / CONTACT.
- Frosted-glass navigation, glass work/skill surfaces, cursor-following spotlight, animated conic border + light sweep + 3D tilt on project cards, depth-of-field on neighbouring projects.
- Shimmer / gradient-flow / metallic typography on non-split headings; blur-to-focus reveals.
- Scroll-velocity warp blur with subtle chromatic split on project media.
- Magnetic nav/CTA links, ripple feedback, glass tooltips, scroll progress bar, visible keyboard focus.
- "Effects" switch (bottom-right) saves preference; effects auto-disable for `prefers-reduced-motion`.

**Performance / safety**
- Single shared rAF loop, paused when the tab is hidden; DPR capped (1.5 desktop / 1.25 mobile); fewer particles and lighter blur on phones.
- If WebGL is unavailable or the context is lost, a CSS gradient fallback is used and the site still works.

**Work section — now manually controlled (v2)**
- The scroll-pinned auto-slide was removed from the bundle (`MainContainer-CSZmxo7e.js`). Scrolling the page now just scrolls past the section.
- Browse projects by: dragging with mouse, swiping on touch, horizontal trackpad scroll or Shift+wheel, the prev/next buttons, the ←/→/Home/End keys (focus the section), or clicking the progress bar. Cards snap with inertia; counter shows `01 / 06`. Vertical wheel/swipe still scrolls the page.

## Notes
- `models/character.glb` is a 132-byte Git-LFS pointer. The site loads the encrypted `character.enc` instead, so nothing is missing. `models/encrypt.cjs` contains the model password; it is not needed in production, so consider deleting it.
- Project cards have no destination URLs in the original data, so they stay non-clickable. Add `link:` values in your source and rebuild to enable them.
- Your original React/Vite source was not in the upload (only the compiled `dist`). The enhancements were therefore added as an external layer rather than by editing source.
