# Models and more (a fourth row in 04 The work, and /models/): plan of record

**Goal (Nathan, 24 Nov 2026):** "another section within work that says '3D models and more'" with a write-up along the lines of "These are models designed by 34 Automation to inspire you on how we can present your products, have a play around with the dimensions tab and the drag feature to see different angles", "a little hyperlink saying models and more", and "inside we place the 4 of the 3D drawings for clients to play with".

**Live** on 34automation.co.uk since 25 Nov 2026 (Nathan: "Go live!!!"; main b103049, after a rebase onto the menu-and-News change). Checked on the live address with the probe: all four models, Dimensions, drag, keys, Day, no console errors. Unchecked: Safari, a real iPhone, Starlight.

**What was built.** This file is not shipped: the build copies `public/` only.

- `public/index.html`: a fourth `.row2` in 04 The work, pill "Demo", heading "3D models and more", his sentence tidied, link "Models and more →" to `/models/`.
- `public/models/index.html`: an inner page (same header, footer and theme switch as `/privacy/`), four cards in a 2×2 grid (one column under 820 px), a closing line and button to `/#contact`.
- `public/css/models.css`: the page's styles. Each viewer carries `.night`, so the steel sits on the dark field in Day too, as 05 In motion does.
- `public/js/models.js`: an ES module, one small Three.js scene per card from the same tree-shaken bundle as `js/motion.js`. Drag, or the arrow keys, turn a model; it turns by itself (one turn in 24 s, not for reduced motion) until first taken hold of. The Dimensions button draws figures from points on the part, the way 05 does, so they follow the part round.
- `public/sitemap.xml`: `/models/` added. `scripts/vendor-three.mjs` now scans `models.js` as well as `motion.js` and stamps both import lines.

**The four models (Claude's choice, not confirmed by Nathan).** The project has no model files; its only 3D is the 34A-0100 valve (procedural, `js/motion.js`) and the drawing sheet's flange (SVG, `js/sheet.js`). So the four are that family, built with the valve's own profiles so they match 05 exactly: the assembled valve; its bonnet assembly (bonnet, stem, packing, gland nut, lever, bonnet bolts); its ball; and the flange from the drawing, as a solid. Adding or swapping a model is one entry in `MODELS` in `models.js` and one card in the page.

**Left out, on purpose:** an Explode toggle on the valve card (05 already shows it); the exploded parts list; a nav link; Starlight styling beyond what `site.css` gives inner pages; a still image fallback (the card says it needs WebGL instead).

**Checking:** `node scripts/build.mjs`, start the `34automation-onepager` preview (restart after every build; it holds files in memory), then `node scripts/qa/models-probe.mjs http://localhost:8790/models/ 1512 900 d` for screenshots of all four with and without dimensions, a drag, and Day. The in-app Browser pane does not animate; headless Chrome does.

**To the valve's current drawing (15 Dec 2026).** All four models follow 34A-0100 rev A: flange Ø165 × 18, 4× Ø18 on PCD 125, face to face 230, stem Ø18 × 137, lever 163 from the stem's axis. The full list of what moved is at the foot of `docs/valve-motion-plan.md`. The flange model is now cut across the neck, where the taper starts. The flange bolts are left out: they belong to the pipe joint, not the valve. A figure measured at a port (Ø165, Ø50 H7) is drawn on whichever of two opposite ports faces the reader, and no figure lands on the card's own label.

## 16 Dec 2026: 04 becomes "Explore our work", and the pump set is added

**Goal (Nathan, 16 Dec 2026):** change 04 to "explore our work, real websites and a 3D modelling section designed to inspire our clients", giving "the practical reasons behind modelling, saving time on calls for a spare part or a customer trying to explain something. It allows for interaction and confidence that they're talking about the same part", and "have the new pump model added".

- `public/index.html`, 04: heading "Explore our work", then 04.1 Real websites (Fluid Process UK and AOE Engineering, unchanged copy) and 04.2 3D modelling (a still of the pump set that opens it, four practical reasons, links to the pump and to `/models/`). Moss & Memory was taken out because it is a concept, not a real website (Claude's call, not confirmed by Nathan). Styles: `.w-grp`, `.w-sub`, `.w3d*` in `css/site.css`.
- `public/models/index.html`: the pump set featured above the four existing models (`.m-feat`), the same four reasons (`.m-why`). Styles in `css/models.css`.
- `public/models/pump-set/`: the "Process pump set: interactive teardown" viewer (generic ISO 2858 65-40-200 set, 121 parts), copied from its artifact. It keeps its own Three.js (r170, full build, `vendor/`) and its own light studio look; it does not follow Night, Day or Starlight. Changes made for the site: the import map is gone (imports are relative paths, so the page needs no new CSP hash), the reference photo and its intro card are not shipped (a third party's photo of another maker's unit), the Photo view button is removed, and `site-bar.css` adds the 34 bar and moves the accents to graphite and gold.
- `public/img/21-pump-set.webp`, `21-pump-set-exploded.webp`: stills rendered from the viewer on #111316.
- Copy went through humanize (no voice profile was available) and slop-gate (5/5).

**Checked** in headless Chrome against the built site with the real CSP: home 04 in Night, Day and Starlight at 1440 and 390 wide; `/models/` at both widths; the pump page loading, exploding and numbering with no console errors. Unchecked: Safari, a real phone.
