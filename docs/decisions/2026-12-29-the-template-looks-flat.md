# 2026-12-29: The template looks flat, and an owner picks five colors

A public page is plain black or white, and most things on it are a thin outline.
A page of the signed-in app is light gray with white cards, or black with gray
cards. On both, a few flat panels in one strong color carry the weight: teal,
pink, pale teal, near-black. Shadow, blur, glow, grain, gradient text and scroll
effects are gone, and so are the components that drew them. `docs/design.md`
describes the look.

**Why flat panels:** Brandon chose it from pictures of the template's own
pages. It also makes every color something a test can check. Text on glass,
a glow or a pale wash stands on whatever happens to lie behind it: on the old
`/carbon8` page 78 texts and icons were too weak to read well, all of them on
such effects. A flat panel has one known color, so its text, lines, buttons
and focus ring are worked out from it once, in the panel's class.

**Why the app's cards are filled:** first they were outlines too. A dashboard is
nearly all cards, and in the color of the page they blended into it. Brandon
chose the gray page and the gray cards from pictures of five options. A page to
read has few cards and keeps the outline.

**An owner picks five colors:** Primary, Accent, Destructive, Warning and
Success, one value each for both themes. `carbon/src/shared/theme.ts` works
out the rest: the shade that reads on a black or a white page, the text on a
button or a panel, and a line around a color close to the page's. The old
Theme page also asked for text, card and background colors, so an owner could
pick a pair nobody can read.

**The saved colors arrive as a stylesheet,** `GET /api/theme`, linked in the
page's head. The first paint waits for it, so no visitor sees the default
colors first, and the server answers it within 500 ms even when the database
does not. **Rejected:** writing the colors into the HTML. The server keeps
rendered pages in memory (`carbon/src/server/lib/seo.ts`), so one save would
have to clear that in every copy of the app, and development serves the page
in a different way. The path has no `.css`, because Cloudflare's proxy caches
by file extension and could serve old colors for hours.

**An owner picks where the menu stands:** docked or floating, on the left or
on top, saved with the theme. All four positions show the same links from one
list, so a new page never has to be added four times.

**The dashboard on the public pages is the real one with sample data,** not a
picture. It follows the owner's colors, logo and language. A picture would
show Carbon8's teal and logo in every app made from the template.

**Do not undo:** do not bring one of the effects back for a single component,
and do not give a component a color value or a fixed corner: it would stay
teal and round when an owner picks something else. Do not add a text or a
background color to the Theme page.

**Guard:** `tests/unit/template/flat-look.test.ts` finds the effects. It lives
in this repo and not in the template, because an owner may give their own app
a shadow. `carbon/tests/unit/shared/theme.test.ts` checks every pair of colors
for every color in the picker,
`carbon/tests/structural/design-rules.test.ts` the focus ring and tap areas,
`carbon/tests/component/dashboard-preview.test.tsx` the dashboard on the
public pages, and `carbon/tests/db/settings-and-crawlers.test.ts` that a theme
is saved.
