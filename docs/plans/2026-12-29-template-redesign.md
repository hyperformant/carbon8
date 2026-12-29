# Plan: the approved look in the template

Status: Brandon gave the go-ahead on 2026-12-29 and it is being built, one pull
request per step. Steps 3, 4 and 5 are built at the same time, at Brandon's
request (see "Size and sequencing"). Written against `5bbfb7dc`. This is a
working document: when the work ships, its decision goes into `docs/decisions/`
and this file is deleted.

## Goal

The template looks like the pictures Brandon approved on 2026-12-29: flat
teal, pink, white and near-black panels, clear glass without blur, outlined
cards on a black or white page, and a navigation bar an owner can dock or
float, on the left or on top. Glow, shadow, blur and gradient text are gone.

Two faults are fixed on the way:

- **A change on the Theme page is lost on reload.** The page sends the theme
  inside a wrapper the server does not know. The server drops it, stores an
  empty theme and answers 200. Fixed in step 1.
- **A signed-in phone has no menu.** The sidebar hides below 768 px and nothing
  opens it. Fixed in step 3.

| Step | Pull request | What an owner sees afterwards | Claude's time |
|---|---|---|---|
| 1 | The Theme page saves | Colors survive a reload, and no page flashes the wrong color while it loads | 20 min |
| 2 | Colors and shared parts | The new palette, buttons, cards, labels, charts and dialogs everywhere | 25 min |
| 3 | Navigation in four positions | Docked or floating, left or top, each with its phone version | 40 min |
| 4 | App pages | Dashboard, admin overview, charts and setup card as drawn | 30 min |
| 5 | Marketing and sign-in | `/`, `/carbon8`, `/pricing` and every sign-in page as drawn | 40 min |

## What was approved

The pictures are in `~/Pictures/carbon8-mockups/round-13/pages/`. A plain name
is the dark theme, `-light` the light one, `phone-` is 390 px wide. The files
they were drawn with are in `round-13/source/`. Two were redrawn at Brandon's
request on 2026-12-29 and replace the old ones: `phone-admin-floating-left-menu`
and `phone-admin-floating-top-menu`, now in `round-14/pages/`.

| Page | Route | File | Pictures |
|---|---|---|---|
| Landing page | `/carbon8` | `pages/Carbon8Home.tsx` | `landing-page`, `phone-landing`, `phone-landing-modes`, `phone-landing-performance` |
| Home | `/` | `pages/Home.tsx` | `home`, `phone-home` |
| Pricing | `/pricing` | `pages/Pricing.tsx` | `pricing`, `phone-pricing` |
| Sign-in | `/login`, `/signup` | `pages/Login.tsx`, `components/auth/AuthCardLayout.tsx` | `sign-in`, `phone-sign-in` |
| Dashboard | `/dashboard` | `pages/Dashboard.tsx` | `dashboard-<position>`, `phone-dashboard-<position>` |
| Charts | `/charts` | `pages/Charts.tsx` | `charts-docked-top`, `phone-charts` |
| Admin overview | `/admin/dashboard` | `pages/admin/Dashboard.tsx` | `admin-<position>`, `phone-admin-top`, `phone-admin-next-step` |
| Theme | `/admin/theme` | `pages/admin/Theme.tsx` | `theme-page`, `phone-theme-page` |

The `projects` pictures show a page only carbon8-web has. It is not part of
this plan.

Paths that start with `components/`, `pages/`, `lib/`, `hooks/`, `assets/` or
`index.css` are in `carbon/src/client/`.

## How this was checked

| Finding | How |
|---|---|
| The Theme page stores nothing | Ran the real route with the body the page sends: status 200, stored `{}`. The tests pass today because they send a different body |
| Any color an owner picks stays readable | Computed for all 242 colors in the picker with the rule in step 1: the lowest contrast on a panel is 4.54 |
| The stylesheet link and the light/dark script build cleanly | Built a sample page with Vite 8.4.1: no warnings, both tags kept in order |
| The marketing pictures apply as drawn | 22 of the 24 marketing files are identical in carbon8-web, where the pictures were made. The other two are `components/Nav.tsx` (one link target) and `components/StackSection.tsx` (Grafana and Prometheus appear in the pictures; the template keeps its own list) |
| The app pictures need parts the template lacks | Compared the shell files with carbon8-web's; steps 2 and 3 name what to bring over |

Read in the code but not run: opening the Theme page changes the page color,
because `lib/theme.ts` and `index.css` hold different defaults; a stored theme
gives dark pages the light status colors; a visitor in the light theme gets a
dark first paint; the impersonation banner covers anything fixed to the top;
a phone renders the desktop layout for one frame. Whoever builds the step
confirms each one first.

## Decisions

Built as recommended unless Brandon says otherwise before the step starts.

| # | Decision | Recommendation | Before |
|---|---|---|---|
| D1 | Which colors the Theme page offers | Five, one value each for both themes: Primary, Accent, Destructive, Warning, Success. The version for text on black or white, and the text color on buttons and panels, are worked out, so no choice becomes unreadable. Background Start, Background End and Card go: the page is plain black or white and app cards have no fill. Primary Dim goes: no component uses it. Primary Text goes: it is worked out. The approved Theme picture still lists the old ones because it was drawn over today's page | Step 1 |
| D2 | The dashboard shown on `/` and in the landing hero | The real components with sample data, not an image. It looks like the picture and follows the owner's colors, logo and language. An image would show Carbon8's logo and teal in every project made from the template. Cost: about 120 lines, and the home page loads the card components (no charts) | Step 5 |

## Rules for every change

- One step is one pull request, merged when green. Steps 1 to 3 are built in the
  main checkout, 4 and 5 beside step 3, each in a worktree of its own.
- No release between step 2 and step 5, because the look is half old and half
  new in that window. `release.yml` only runs when Brandon starts it.
- The picture is the spec and the values at the end of this file are its
  numbers. If they disagree, the picture wins, except for the two corrections
  listed under "Small colors".
- App pages get no shadow, blur, glow, pale wash or tinted fill, and never two
  nearly equal surfaces on top of each other.
- Every step is looked at in both themes at 1440 and 390 px (navigation also at
  768 and 1024) next to its pictures. The template's production build is served
  with sample answers for `/api`, as the pictures were.
- Text reaches a contrast of 4.5 (3 from 24 px up); outlines and marks that
  carry meaning reach 3. A script measures the rendered page.
- Keyboard use, a visible focus ring on every panel color, 44 px tap areas and
  reduced motion are part of each step, not a later pass.
- Every string goes through `t()`. The files touched here that still hold
  English move it to `carbon/src/client/locales/en.json`: `pages/Pricing.tsx`,
  `pages/Dashboard.tsx`, `pages/admin/Dashboard.tsx`, and the Jobs, AI
  Visibility, Contact and Newsletter labels in `components/AppSidebar.tsx`.
- `/` stays generic and `/carbon8` stays reachable
  (`docs/decisions/2026-12-08-a-generated-app-s-home-page-is-generic.md`).
- A part nobody has drawn (see "Not drawn yet") goes to Brandon as a picture
  with its step.
- One subagent builds a step and another reviews it against the pictures. No
  more than three run at once.

## Order of work

### Step 1: the Theme page saves and nothing flashes

1. New `carbon/src/shared/theme.ts`: the one list of colors, their defaults,
   the color math, and `themeCss(theme)`, which writes CSS for the changed
   colors only. The server and the client both use it.
2. `carbon/src/server/routes/v1/theme.ts`: the accepted fields come from that
   list and anything else gets a 400, so a wrong shape is never dropped in
   silence again. Stored values are checked again before they go into CSS.
3. New route `GET /api/theme` with the saved colors as CSS, linked in
   `carbon/src/client/index.html` (with `vite-ignore`). The path has no `.css`:
   Cloudflare's proxy caches by file extension, and its browser cache setting
   could keep old colors for hours. The app's own CSS loads
   after it, so its selectors are `html:root` and `html.dark`, which weigh more.
   It is registered in `carbon/src/server/index.ts` ahead of the CORS, CSRF and
   session steps, with its own limit of 100 a minute like `/api/health`. The
   first paint waits for this file, so it answers within 500 ms whatever the
   database does: the saved theme, else the last one read, else nothing. It
   carries an ETag and `no-cache`, like the page itself.
4. New `carbon/src/client/public/theme-init.js`, loaded first: it sets light or
   dark from the visitor's saved choice before anything is painted. It is a file
   because the security policy refuses inline scripts
   (`docs/decisions/2026-12-23-no-inline-scripts-in-the-csp.md`). The page color
   in `index.html` becomes `#000` or `#fff`.
5. `pages/admin/Theme.tsx`: it saves from the click instead of an effect, so
   opening the page saves nothing. It sends only what changed, one save at a
   time, and sends a waiting change when you leave. `null` takes a value back to
   its default; Reset sends that for every field. The server merges a save into
   the stored theme in the database, so a second tab or a second admin undoes
   nothing.
6. `App.tsx` and `lib/theme.ts`: one query for the saved theme, shared with the
   Theme page, so a save reaches the open app. `applyTheme` stays for the live
   preview and uses `themeCss`.

**The rule for an owner's color.** Text on it is near-black in the same hue when
that reaches 4.5, otherwise black or white, whichever reads better. A panel's
second color is a 93% mix that moves away from the text. The version used as
text on a page keeps the hue and gets darker (light theme) or lighter (dark
theme) until it reaches 5.4, which leaves 4.5 in a row under the mouse. A button
or panel whose color is almost the page's gets a line around it. Unchanged colors
use the exact values below.

**Rejected:** writing the colors into the HTML. The server keeps rendered pages
in memory (`carbon/src/server/lib/seo.ts`), so a save would have to clear that
on every replica, and dev serves the page a different way.

**Tests**

- `carbon/tests/integration/server/routes/theme-validation.test.ts`: the body
  the page sends is accepted; an unknown field gets 400; the stylesheet is empty
  with nothing saved, answers in time when the database hangs, and never prints
  a stored value that fails the check.
- `carbon/tests/db/settings-and-crawlers.test.ts`: a save changes only what it
  sends, also when several arrive at once; read back as JSON and as the
  stylesheet.
- New `carbon/tests/unit/shared/theme.test.ts`: the defaults equal `index.css`,
  and every picker color gives readable text on panels, buttons, black and
  white.
- New `carbon/tests/component/theme-page.test.tsx`: opening saves nothing, one
  change is sent once, reset, leaving early. `pages/admin/Theme.tsx` leaves the
  `UNTESTED` list in `component-test-census.test.ts`.

The new route is public and prints stored values into CSS, so this step also
gets a security review.

**Done when:** on a production build, change Primary and reload. The first
painted frame has the new color, in both themes.

### Step 2: colors, shared parts and the design guide

1. `index.css` gets the values below and five panel classes: `panel-brand`,
   `panel-accent`, `panel-pale`, `panel-contrast`, `panel-deep`. Each one sets
   its two colors, three text colors, line, focus ring and button colors, so a
   label, icon or button placed on it is right without classes of its own.
2. `.glass` keeps its name and becomes clear glass: no blur, one light edge.
3. The app scale from carbon8-web: pages marked `data-app` (the signed-in app,
   sign-in, onboarding) use a 16 px base. The template uses 18 px everywhere,
   which makes its sidebar 270 px instead of the 240 that was drawn.
4. Corners: `--radius` becomes `10px` and every corner is a multiple of it, so
   the Border Radius setting still moves all of them, Sharp included, and gives
   the same size on 16 px and 18 px pages. Its presets change from rem to px.
5. `components/ui/`: cards lose their fill and shadow and keep a 1 px line;
   labels become outlines; buttons, inputs, tabs, slider, progress and tooltip
   take the new sizes; menus, popovers, dialogs, sheets and drawers use the page
   color with a line, over a plain dim. `bg-muted` (83 uses in 39 files) stays
   for loading placeholders, hover and code only.
6. `components/ui/chart.tsx`: axis labels render in `#666`, 3.66 on black,
   because the color rule there does not reach them. Find out why and fix that
   rule.
7. `components/PageHeader.tsx` and `components/ContentPanel.tsx` as in
   carbon8-web: title, back link and actions, with the content centered.
8. The 8 pillar icons in `assets/pillars/` and the same 8 in
   `docs/assets/pillars/` (README): `#F71DA6` becomes `#f237b1`, `#C4077F`
   becomes `#ad1276`.
9. Docs: `docs/design.md` keeps the brand section and fonts, and its look
   section is rewritten. Also `.claude/agents/frontend-engineer.md`,
   `carbon/.claude/agents/frontend-engineer.md`, `carbon/AGENTS.md`, and a short
   part on the Theme page in `carbon/content/docs/development.mdx`.

**Tests:** `carbon/tests/unit/shared/theme.test.ts` also covers the panel
colors. `slider`, `button-disabled` and `setup-progress` component tests follow
their components. `tests/unit/docs` passes with the new `design.md`.

**Done when:** every page opens in both themes with nothing under the contrast
limits. `/carbon8` keeps its old effects until step 5.

### Step 3: navigation in four positions

The setting is called Navigation, is the first card on the Theme page and has
four choices: `docked-left` (default), `docked-top`, `floating-left`,
`floating-top`. It is saved with the theme.

1. New `lib/navigation.ts`: the links of all four areas (app, settings,
   organization, admin), who sees them and which one is current. Every menu
   reads this list. Labels, tooltips and the enabled services stay as they are.
2. New `lib/fit-links.ts`: given the space and the size of each link, how many
   fit; the rest go under More. Docked top and Floating top use it by width,
   Floating left by height. A phone bar shows up to 4 links, or 3 and More.
3. New `components/navigation/`: the organization switcher, user menu and
   create-organization dialog, moved out of `components/AppSidebar.tsx` so all
   positions share them; the top bar; the floating bar (one component for left,
   top and both phone bars); the phone menu for the two docked positions. They
   are built on the template's own popover and sheet, so Escape, focus and
   scroll lock come with them.
4. `components/AppSidebar.tsx` is Docked left only, on carbon8-web's sidebar
   sizes and with its tooltip fix in `components/ui/sidebar.tsx`. Collapse,
   Ctrl+B and the cookie stay.
5. `components/layouts/SidebarLayout.tsx` becomes `AppLayout.tsx` and picks the
   position. It waits for the saved theme next to the session check, gives up
   after 3 seconds and then uses Docked left, so the bar never jumps.
6. Links are real links with `aria-current="page"`, so they open in a new tab
   and can be read out. Today they are buttons. Icon-only links have a name for
   screen readers and show it on hover and on focus.
7. The impersonation banner and the notification bar share one strip at the
   top with one measured height (`--top-strip-h`, replaces
   `--notification-bar-h`). Every fixed bar starts below it.
8. `hooks/use-mobile.ts` reads the width at once instead of after the first
   frame. `index.html` gets `viewport-fit=cover`, and the bottom bar and the
   toasts keep clear of the phone's home line and of each other.
9. New `components/admin/NavigationSetting.tsx`: four small drawings in the
   owner's own colors, as radio buttons. They come from `SETTING` in
   `round-13/source/nav13.mjs`.

**Tests**

- New `carbon/tests/unit/client/navigation.test.ts` and `fit-links.test.ts`:
  links per role and area, the current page, and widths from 768 to 1440.
- New `carbon/tests/component/app-navigation.test.tsx`: all four positions, wide
  and phone, show the same links; the menu opens and closes by keyboard and
  closes on a click on a link; a phone gets its phone version on the first
  render; both banners together push the bar down.
- New `carbon/tests/component/navigation-setting.test.tsx`: picking a position
  saves it and moves the bar at once.
- `components/AppSidebar.tsx` and `components/NotificationDrawer.tsx` leave the
  `UNTESTED` list.

**Done when:** the four positions match `dashboard-*`, `admin-*` and
`phone-dashboard-*`, `phone-admin-*` with the menu open and closed, and the
admin area works at 768 px wide and at 650 px high.

### Step 4: app pages

1. `pages/Dashboard.tsx`: the teal greeting, four figure cards (white, pink,
   teal, white), organization letters in teal, pink and white in turn, outlined
   role and plan labels.
2. One figure card for both dashboards. Today the dashboard has its own
   `StatCard` and the admin pages use `components/admin/KpiCard.tsx`. The shared
   one moves to `components/KpiCard.tsx` and gets a `tone`; without a tone it is
   outlined. On a colored card the change line and the trend are in the card's
   own text color, because green and red do not reach 4.5 there. The trend is a
   file of its own, loaded only by a card that has one, so the preview on the
   home page loads no chart library.
3. `components/admin/SetupProgress.tsx`: the next step is the one teal panel,
   done steps are bright teal circles.
4. The admin overview on a phone is cut off at the right today. Line 423 of
   `SetupProgress.tsx` needs `grid-cols-[minmax(0,1fr)]`, and the services,
   latency, disk and growth cards below it run past the screen too.
5. `pages/admin/Dashboard.tsx`, `components/admin/PerformanceMetrics.tsx`,
   `components/admin/ServicesStatus.tsx`, `pages/Charts.tsx` and
   `pages/admin/Crawlers.tsx`: chart shapes are a solid color or a line, tracks
   are outlined.
6. The greeting, figures and lists of the dashboard become parts with plain
   props, so the preview of step 5 can show them with sample data.
7. Then every page that only inherits is opened in both themes and fixed where
   it needs it: settings, organizations, the admin lists, onboarding, forms,
   blog, changelog, docs, legal, contact, API docs (its colors are set in
   `pages/ApiDocs.tsx` and `carbon/src/server/index.ts`), not found, loading and
   error states. `PageSpinner` in `App.tsx` is still blue.

**Tests:** new `carbon/tests/component/kpi-card.test.tsx`.
`dashboard-non-admin`, `services-status-panel`,
`setup-progress`, `host-maintenance-notice` and `onboarding-finish` follow their
pages. `pages/admin/Dashboard.tsx` leaves the `UNTESTED` list.

**Done when:** `dashboard-*`, `charts-*`, `admin-*` and `theme-page` match in
both themes and on a phone.

### Step 5: marketing and sign-in

1. `/carbon8`: one flat color per section, plain sections between them, in the
   order under "Marketing" below. The words, the terminal animation, the copy
   buttons and the provider table stay as they are. The second frame of the
   hero is the shared dashboard preview instead of the hand-drawn one. With
   reduced motion the terminal is shown finished.
2. `/`: `components/sections/` in the same style, with the dashboard preview in
   a glass frame instead of "Your app preview".
3. New `components/PriceCard.tsx` for the home page and `/pricing`, instead of
   two different ones. Plans from the billing catalog, however many, are white,
   pink and teal in turn.
4. `components/auth/AuthCardLayout.tsx`: a teal panel instead of a card, with a
   real `h1`. Sign-in, sign-up, forgot and reset password and the two-factor
   step all use it, so every state of them is checked.
5. Deleted: `components/effects/`, `components/scroll/`,
   `hooks/useScrollProgress.ts`, `components/ui/glow.tsx`,
   `components/ShimmerBadge.tsx`, `components/ui/pricing-column.tsx`, the
   `exciting` and `glow` button variants with `sparkle`, and the glass and glow
   utilities in `launch-ui.css`.
6. Last, once steps 3 and 4 are merged: new `components/DashboardPreview.tsx`
   (D2) with the menu of step 3 and the greeting, figures and lists of step 4,
   on sample data, scaled to its frame, hidden from screen readers and from the
   keyboard. It fills the frames on `/` and `/carbon8`.
7. The decision record in `docs/decisions/`, and this file is deleted.

**Tests:** new `carbon/tests/component/dashboard-preview.test.tsx`. `GrowthSection`, `FAQSection`, `nav-no-phone-home`,
`login-error-alert`, `login-signup-captcha`, `passkeys`, `password-reset` and
`two-factor-code-form` follow their components; new
`carbon/tests/component/price-card.test.tsx`. New guard
`tests/unit/template/flat-look.test.ts`: no blur, glow, shadow or gradient text
in `carbon/src/client`. It lives in this repo because an owner may change their
own look.

**Done when:** `landing-page`, `home`, `pricing` and `sign-in` match in both
themes and on a phone, and `tests/unit/template/home-page-is-generic.test.ts`
passes unchanged.

## Not drawn yet

These follow the same rules. Brandon sees a picture of each with its step.

| Part | Proposal | Step |
|---|---|---|
| Tablet widths, 768 to 1100 px | The bar shows what fits, the rest under More | 3 |
| Settings and organization menus | The same bar with a back button | 3 |
| Enabled services (Grafana, Traefik) in the bars | At the end of the list, so usually under More, with the outside-link icon | 3 |
| Invitations card; the four security figures on the admin overview | Outlined | 4 |
| Sign-in fields, errors and the captcha on teal | Clear glass fields with a dark outline; errors in a pale box; the captcha in its light version | 5 |

## What stays as it is

- carbon8-web. It is a separate project and takes this look later.
- The logo, the share image, the fonts, the emails and all marketing copy.
- Every route and every API answer except the theme's.
- The smooth scrolling and border radius settings.

## The design in exact values

### Panels

Every panel is `linear-gradient(168deg in oklab, from, to)`.

| Class | From | To | Text | Second text | Icons, text from 24 px |
|---|---|---|---|---|---|
| `panel-brand` (teal) | `oklch(.825 .135 189)` | `oklch(.765 .130 194)` | `oklch(.17 .035 198)` | `oklch(.27 .05 198)` | `oklch(.40 .085 198)` |
| `panel-accent` (pink) | `oklch(.745 .185 351)` | `oklch(.700 .210 350)` | `oklch(.17 .05 352)` | `oklch(.27 .072 352)` | `oklch(.40 .12 352)` |
| `panel-pale` (marketing) | `oklch(.965 .022 195)` | `oklch(.925 .040 195)` | `oklch(.17 .034 198)` | `oklch(.27 .048 198)` | `oklch(.40 .08 198)` |
| `panel-contrast`, dark theme (white) | `oklch(.975 .014 195)` | `oklch(.945 .030 195)` | as pale | as pale | as pale |
| `panel-contrast`, light theme (near-black) | `oklch(.23 .030 198)` | `oklch(.19 .028 198)` | `#f1f8f8` | `oklch(.86 .02 195)` | as second text |
| `panel-deep` (marketing only) | `oklch(.315 .053 195)` | `oklch(.250 .045 199)` | `#f1f8f8` | `oklch(.84 .028 195)` | `oklch(.82 .14 192)` |

Lowest contrast, text then second text: teal 9.5 and 7.3, pink 6.5 and 5.2,
pale 15.4 and 12.0, white 16.3 and 12.8, near-black 15.6 and 11.0, deep teal
11.7 and 7.8. The last column reaches only 4.3 on teal and 3.3 on pink, so it
is never used for small text.

For an owner's own Primary the neutral panels keep their lightness and take
that color's hue.

**Clear glass**, no blur: white at 34% on teal and pink (an inner box 24%, the
configuration box in the terminal 20%), dark text, a one-pixel edge from white
75% at the top to 28%. On deep teal `rgb(190 240 240 / .09)`, inner box white
at 7%, lines 12%, edge 26% to 10%, light text. The same in both themes.

**Buttons:** bright teal `oklch(.82 .14 192)` with `#041012` text, in both
themes. On a panel they are solid near-black with light text.

### Small colors

| Use | Dark | Light |
|---|---|---|
| Page | `#000` | `#fff` |
| Primary: links, switch, slider, selected outline | `oklch(.82 .14 192)` | `oklch(.495 .124 192)` |
| Accent marks | `#f237b1` | `#ad1276` |
| Section accents on marketing pages | `oklch(.82 .14 192)` | `oklch(.50 .105 194)` |
| App: second text | `#b4c0c2` | `#435155` |
| App: line | `rgb(200 244 244 / .24)` | `rgb(4 40 42 / .20)` |
| App: stronger line (labels, tracks, outline buttons) | `rgb(200 244 244 / .30)` | `rgb(4 40 42 / .28)` |
| Field line (fields, checkboxes, radio buttons, switches that are off) | `rgb(200 244 244 / .40)` | `rgb(4 40 42 / .50)` |
| Marketing: text, second text | `#f3f6f6`, `#a9b3b5` | `#0a1214`, `#4c5a5d` |
| Marketing: line, inner fill | white at 10%, 5.5% | `rgb(8 38 42)` at 13%, 4.5% |
| Destructive | `oklch(.63 .225 30)` | `oklch(.55 .21 30)` |
| Success text | `oklch(.83 .15 168)` | `oklch(.41 .095 178)` |
| Warning text | `oklch(.77 .188 70)` | `oklch(.53 .12 75)` |
| Chart 1, 2, 3, 4 | `oklch(.82 .14 192)`, `#f237b1`, `#cef0ef`, `#f237b1` | `oklch(.62 .115 192)`, `#ad1276`, `oklch(.33 .055 195)`, `#ad1276` |

Small marks and chart lines use the accent-mark pink, never the panel pink:
color-blind readers cannot tell the panel pink from teal at that size.

Four corrections to the pictures, all for contrast:

- Outlines of fields on a teal or pink panel are near-black at 68%, not 45%
  (2.2, needs 3).
- Outlines of fields on the page are stronger than in the pictures, where they
  reach about 2 (needs 3).
- Primary and Warning text in the light theme are a little darker than in the
  pictures (`.52` and `.55`), so they also read in a table row under the mouse,
  where they reached 4.2 (needs 4.5).
- Rows a price card leaves out are `oklch(.505 .040 198)`, not `.515` (4.49 at
  the lower edge, needs 4.5).

Red text never sits on teal, where it reaches 2.7. It goes in a flat
`oklch(.965 .022 195)` box, where it reaches 4.9.

### Corners and type

Corners at the default 10 px: buttons and inputs 9, command box 10, app cards
14, setup card and glass windows 16, greeting 18, price cards 20, floating bar
22, phone floating bar 24, hero frame 26, marketing panels 28 (phone 22).

Headings have weight 600. Landing `h1` 76 px, spacing `-.042em`, line height
1.02 (phone 44 px); home `h1` at most 820 px wide and `h2` 50 px (phone 36);
pricing and sign-in `h1` 60 px (phone 40 and 44); greeting 32 px; app headings
`-.025em`, marketing headings `-.035em`.

### Navigation

- **Docked left:** 240 px wide, a line on its right edge, the collapse button
  beside the logo. Current page: teal panel, near-black text and icon.
- **Docked top:** 64 px high, 32 px side padding, page color, a line below.
  Links 36 px high with names. Admin shows Back, the links that fit, then More:
  226 px wide, 40 px rows with icons.
- **Floating left:** 72 px wide, 14 px from the edges, page content from 82 px.
  Links are 48 px circles 8 px apart, in the middle. With more than 7 links they
  are 43 px and 2 px apart, and the tap area covers the gap. Avatar at the
  bottom, names on hover and focus.
- **Floating top:** the same bar on its side, 64 px high, page content from 78
  px. An 8 px band in the page color runs around it and a 46 px strip behind it,
  so nothing shows above the bar while the page scrolls.
- Floating bars are white in the dark theme and near-black in the light theme.
- **Phone, Docked left:** a 56 px top bar, the menu slides in from the left.
- **Phone, Docked top:** logo left, menu button right. The menu opens from the
  top at full width with 22 px lower corners, in two columns above 6 links.
- **Phone, Floating left:** the bar sits at the bottom. **Floating top:** at the
  top. Both are 14 px from the edges and 68 px high, with 46 px links. More
  makes the bar grow by 48 px rows in two columns, dims the page (74% dark, 45%
  light), and is teal when the current page is inside it. While a menu is open,
  a 46 px outlined cross lies on top of the profile icon, so it always closes
  from the far right of the bar. The other icons, More included, do not move.

### App pages

- Greeting: teal panel, near-black avatar with teal letters, outlined labels in
  near-black at 28%.
- Trend strip on figure cards: 36 px high on the bottom edge, both sides
  touching. Figure labels are 12 px on phones.
- Third organization color in the light theme: `oklch(.20 .030 198)` with
  `#f1f8f8`. Pink is only on organization letters, one figure card and charts,
  never beside a status.
- Card hover: the line turns Primary, with a 1 px Primary ring. Cards need
  `isolation: isolate` once the blur is gone.
- Setup card: 24 px padding, near-black icon tile, code line and checkbox row in
  clear glass, near-black button. Step circles: done bright teal with `#041012`,
  current a 2 px ring, others outlined. Lines between done steps are bright teal
  at 55%, the others 14% of the text color.

### Marketing

Panels sit 12 px from the page sides and 6 px from each other (phone 8 and 4).
The hero panel starts 90 px down (phone 78). Panels have 64 px side padding from
900 px up (phone 8, hero 24).

| `/carbon8`, top to bottom | Color |
|---|---|
| Hero | Teal |
| Pillars | Plain page, two of the four labels in pink |
| Workflow | Deep teal |
| Stack | Plain page, rows with one thin line, labels in one teal |
| Performance | Pink, selected tab near-black with pink text, provider logos on white tiles |
| Logos | Plain page |
| Launch, Supercharge, Fortify | Plain page with one white, one teal and one pink card |
| Questions | Pale, white items at 62% |
| Last call | Teal |
| Footer | Plain page, no line above it |

`/`: hero teal, features deep teal with pink icons, pricing plain, questions
pale in one block, last call teal. Section padding 96, 104, 92 and 104 px.

Price cards: Starter white, Pro pink with a solid near-black button and a
near-black "Most popular" label with pink text, Team teal; 32 px padding (phone
26), names 22 px, prices 60 px. `/pricing` has its heading on the plain page,
without a panel.

Sign-in: teal panel from 84 px down, 12 px from the sides (phone 8), no card,
the logo above it on the page color, 18 px text (phone 16), 48 px buttons in
`#0a0d0e` with `#f3f6f6` text.

The logo mark is black on colored panels and keeps its teal on deep teal and on
the plain page.

## Size and sequencing

Steps 1 and 2 come first, because everything uses their values. Steps 3, 4 and 5
are then built at the same time and merged in that order; each later branch
takes in the earlier ones and is checked again. Only the dashboard preview needs
the other two steps, so it is built last. When all five are merged, every page
is checked once more in both themes and all four navigation positions.

Each step is one squash commit and can be reverted alone, last one first.
