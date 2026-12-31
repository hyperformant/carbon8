# Carbon8 Design Guide

Business vision and brand design guidelines.

---

## Brand Identity & Positioning

- **Project Name:** Carbon8
- **Primary Tagline:** "Professional Grade Vibecoding"
- **Subhead:** "Full-stack, Security hardened, Auto-everything Apps in less than 5 minutes."
- **Vision:** Sovereign, agnostic, grounded, agentic software architectures and tooling for developers and vibecoders: own it, move freely, stand on something real, build with agents.
- **Mission:** Eliminate the tradeoff between easy-to-start managed platforms and the control/cost-savings of self-hosting. Carbon8 allows developers to own their infrastructure without needing a DevOps team or deep technical expertise.
- **Values**
    - Self-contained, Cloud agnostic, Portable
    - Fully automated: CICD, Scaling, Failover, Backups
    - Opinionated, but modular core stack
- **License:** MIT. The CLI, template, services and generated project code are all MIT: users own their apps. The Postgres and Node runtime images package upstream software under those projects' own licenses.

---

## Visual Design Language

Subtle, bold, minimal, clean. The page is one flat color, most things on it are a plain card or a thin outline, and a few flat panels in a strong color carry the weight. The default colors are teal and pink. An owner picks both on the Theme page (`/admin/theme`), and every rule here still holds.

### Page and cards

| | Light | Dark | Line |
|---|---|---|---|
| A page to read, and a card on it | `#fff` | `#000` | The card, 1 px |
| An app page: the signed-in app and onboarding | `#e9eeee` | `#000` | |
| A card on it | `#fff` | `#222a2b` | None |
| A menu that opens, a dialog | Like the card | Like the card | 1 px |
| The navigation, a field you type into or choose from | `#fff` | `#000` | 1 px |

- On an app page a card stands out by its color, so a line around it would say the same twice. The two grays have a trace of the owner's hue, as the lines do.
- A box directly on an app page is a card: `border-card-line bg-card`, which is an outline on a page to read. A box in a card has a line and no fill, so two nearly equal fills never touch.
- A checkbox, a radio button and a switch have a line and no fill until they are on. So a filled one is always on.
- Nothing is drawn behind the content. Depth comes from the panels: shadow, blur, glow, grain, gradient text and pale washes of a color are not used.
- The columns of a signed-in page follow the room it has (`@container` with `@xl:`), not the window (`md:`). The navigation can take 240 px of that window.

### Panels

| Class | Color | Use it for |
|---|---|---|
| `panel-brand` | The owner's Primary: teal | The current link in the menu, a greeting, the next step, the main figure |
| `panel-accent` | The owner's Accent: pink | A second color beside it: one figure card, an organization's letter. Never next to a status |
| `panel-contrast` | White in the dark theme, near-black in the light one | What stands out without a color: a figure card, a floating bar |
| `panel-pale` | Pale teal in both themes | Marketing sections only |
| `panel-deep` | Deep teal in both themes | Marketing sections only |

- The class also sets the text, line, focus ring, button and chart colors of everything on the panel. A field or button there needs no classes of its own, and `<Card className="panel-brand">` works.
- `text-panel-mark` is a third color for icons and for text from 24 px up. It is too weak for small text, except on `panel-deep`.
- A label on the page is an outline. On a marketing panel it is filled with a little of the text color: `<Badge variant="filled">`.
- Red, amber and green do not read on teal or pink. There a status is a word in the panel's text color, and `Alert` puts an error in a pale box with dark red text.
- The three neutral panels take the hue of the owner's Primary. A gray Primary makes them gray.

### Marketing pages

- A page is a column of sections, each one flat color: `<Section tone="brand">` (`components/ui/section.tsx`) is a rounded panel almost as wide as the page. Without a tone a section is plain, and two of the same color never touch.
- The header has the page's color from the start, and only its line fades in on scrolling. If the color faded in too, the first panel would show through it. The first panel starts at the header's lower edge (`mt-20`), because anything higher is behind it.
- The logo mark in a section is black on teal, pink and pale. On deep teal and on the plain page it keeps its teal.
- Plans are pale, pink and teal in turn, however many there are (`components/PriceCard.tsx`). The popular one has the filled button.
- Sign-in and its sibling pages are one teal panel with the logo above it (`components/auth/AuthCardLayout.tsx`).

### Clear glass

`.glass` is a box on a panel: a light sheet with one bright edge, strongest along the top, and no blur. On the plain page it is only an outline.

### Lines, by job

| Variable | Use it for |
|---|---|
| `--border` | Rows, dividers, boxes in a card, cards on a page to read |
| `--border-strong` | Labels, tracks, icon tiles, outline buttons, menus and dialogs |
| `--input` | A field you type into or tick. Its line shows where to click, so it reaches contrast 3 |

### Navigation

The owner picks one of four positions on the Theme page. The same links are in every one, from `carbon/src/client/lib/navigation.ts`.

| Position | Wide screen | Phone |
|---|---|---|
| Docked left (default) | Full height, with names. It can shrink to icons | A bar at the top; the menu slides in from the left |
| Docked top | Full width, with names | A bar at the top; the menu opens down from it |
| Floating left | A rounded `panel-contrast` bar with icons. It can widen to show names | The bar is at the bottom |
| Floating top | The same bar on its side | The bar is at the top |

- The current link is `panel-brand`. A link that does not fit is under More, which is `panel-brand` when the page is one of those.
- When Floating left widens, every icon stays where it is and the names appear beside them. The rows get wide and narrow together with the bar, also in Docked left, and the names fade out when they leave. Docked left and Floating left share the button, Ctrl+B and the cookie that remembers the choice.
- An icon without its name shows it on hover and on focus, and says it to a screen reader.
- A page that scrolls behind a floating bar at the top or the bottom ends 14 px from it. That is also the bar's distance from the edge of the window.
- On a phone a floating bar is as wide as the cards. In a wide window it is wider, and the logo and the profile icon line up with the edges of the page's content.
- In a floating bar the profile circle is as large as the organization button, and on a phone the links stay together in a group.
- On a phone, More makes a floating bar grow. The cross that closes an open menu lies on the profile icon, so nothing else in the bar moves.
- The bars about the whole app are above the navigation and push it down. Each is a `StripRow`, so their icons, texts and buttons line up. Someone else's account is `panel-contrast`, black or white. A notification has the color of a menu, and only its icon has the status color.

### Color

- The values are in `carbon/src/client/index.css`. For a color an owner picks, `carbon/src/shared/theme.ts` works out every shade. Components use those variables and hold no color value of their own.
- `--button` fills buttons and is the same in both themes. `--primary` colors links and marks what is selected. It is darker in the light theme, so it reads on white and on the gray page.
- Small pink marks and chart lines use `--secondary-accent`, never the pink of the panel. At that size color-blind readers cannot tell the panel's pink from teal.
- Destructive, warning and success color a word, an icon, an outline or a small mark such as a dot or a meter. A notice is outlined. No bar and no panel is filled with one.
- `bg-muted` is for loading placeholders and code.

### Contrast

Text reaches 4.5, or 3 from 24 px up. Outlines and marks that carry meaning reach 3. That holds in both themes, on every page, card and panel, on a hovered row or button and for every color an owner can pick. `carbon/tests/unit/shared/theme.test.ts` checks it for every color in the picker.

### Corners and sizes

- `--radius` is 10 px and every corner is a multiple of it: 6 for small marks, 9 for buttons and fields, 10 for the command box, 14 for cards, 18 to 28 for large panels. Labels are pills, avatars are circles.
- An owner changes it on the Theme page. With 0 only round things stay round: switches, radio buttons, avatars. So a corner is never a fixed length: `rounded-xl` or `rounded-[calc(var(--radius)*1.6)]`, not `rounded-[16px]`.
- The signed-in app, sign-in and onboarding are marked `data-app` and use a 16 px base. Pages to read use 18 px.
- The app in the window of a hero is the real dashboard with sample data, made smaller. A phone shows the phone's layout. `.app-window` gives it the colors of an app page on the panel it lies on.

### UI Framework

[https://ui.shadcn.com/create?font=noto-sans&theme=teal&baseColor=gray&menuAccent=bold&base=base&style=maia](https://ui.shadcn.com/create?font=noto-sans&theme=teal&baseColor=gray&menuAccent=bold&base=base&style=maia)

### Typography

- **Body, UI, and headlines:** *Noto Sans Variable*. Headings use refined weights, tightened letter-spacing, and balanced wrapping rather than a separate display face (`--font-display` resolves to the body face; the Bricolage Grotesque display font was dropped 2026-07-01). Inter-class fonts at default weights are an explicit anti-"vibecoded" tell. Do not reintroduce them.
- **Technical/Data:** *JetBrains Mono*, tabular "ledger numerals". Used for code blocks, KPI/data values, statistics, and technical labeling.

---

## Interaction

- **Focus:** one ring everywhere, 2 px with a 2 px gap, so it shows next to a filled button and on every panel. Where a list would cut it off, as in a menu, it lies inside the item.
- **Selected:** a solid fill or an extra outline, so it shows without telling colors apart.
- **Hover:** a button or a link of the navigation takes on 16 % of its text color, twice as much as a row or a menu entry, because it is small. Where the text would not read on that, an owner's color goes the other way. The line of a card that is a link turns Primary. A destructive button fills with its red.
- **Pressed:** the line of a button or tab takes the color of its text (`active:border-current`). Nothing fades while it is pressed, because that would cost contrast.
- **Touch:** every control gives a finger 44 px without being larger on a desktop: a `pointer-coarse:` size, or `tap-area`.
- **Menus and dialogs:** the color of a card with a line, a dialog over a plain dim.
- **Charts:** a shape is one solid color or a line. The two brand colors come first.
- **Motion:** things move once, when they appear or when you act. There are two exceptions on the landing page. The hero keeps turning a **CLI terminal** (the work) into a **live dashboard** (the reward), and the strip of logos runs until one is hovered or focused. With reduced motion the terminal is shown finished and the logos stand still.

---

## Marketing Example: New Project to Prod in 3 Commands

```bash
# Create a new project
npx carbon8@latest create [app-name]

# Run locally
npm run dev:start

# Deploy to production
carbon8 deploy
```
