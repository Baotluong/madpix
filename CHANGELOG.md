# Changelog

## 0.3.0 update 2 (over the air, December 2, 2026)

- **16 pen colors,** up from 8: brown, tan, peach, pink, lime, dark green, sky blue and lavender
  join the originals, so people and animals get skin tones and browns. The side panel tightens on
  short landscape screens so Done stays visible.
- **Favorites:** a ☆ on every gallery card and on the drawing page. A Favorites tab shows just those.
- **Hide instead of delete:** press and hold a drawing in the gallery (or tap Hide on its page) to
  move it to a Hidden tab. From there it can come back or be deleted for good. Hidden drawings stay
  out of Your move and the home screen's gallery count and "New reactions".

## 0.3.0 update 1 (over the air, November 30, 2026)

- **Reactions:** six emojis under every finished online drawing, each with its own meaning
  (🔥 great, 🥰 love it, 😂 funny, 👏 impressive, 🤔 confusing, 💩 bad). Tap as much as you like;
  each tap floats up the screen. Your reaction is your top two emojis (or just the top one if it has
  more than three times the taps of the second), so mixed feelings count but everyone weighs the same. Chips show how many people picked each one.
- **One visit to react:** spam as much as you like, but once you leave a drawing you've reacted
  to, the buttons are gone and "You reacted 🔥😂" takes their place. Nothing ever asks again.
- **Reaction replay:** opening a drawing floats up what's new since you last opened it (the first
  time, everything). ▶ next to the chips replays everyone's reactions.
- **Your move** brings a drawing back when another artist reacts to it, and they get a
  notification (at most once every few hours).
- **Gallery** cards show reaction chips; new ones get a "+1" until you scroll past them. The home
  screen says "New reactions" under Gallery while there are some.
- **Finished drawing page:** smaller details, Draw again and Share side by side, Report and Block
  as small links, no Back button.
- **Unblock:** Block turns into Unblock for artists you've blocked, also in the gallery.
- Send around: "Show inspo?" and "Public drawing?" toggles, the inspo word on its own line,
  "Your open drawings", and a Notifications link to the phone's settings.
- API: drawings page through with `?limit&after`.

## 0.3.0 (November 2026)

Second Google Play build. It also brings 0.2.0 (Play now, public drawings, Draw again, blocking,
the unfold replay) to Play testers for the first time.

- **Your move:** drawings waiting on you show on the home screen under the elephant, your turns
  first (soonest deadline first), then finished pages waiting to be unfolded. A finished drawing
  unfolds the first time you open it, even if it finished while you were away.
- **Notifications:** "It's your turn" and "Your drawing is finished". The app asks after your first
  online fold; tapping one opens the drawing.
- **See my strip** again while the others draw.
- **Bigger sliver:** the next artist sees 15% of the strip above, up from 10%.
- **Inspo words:** 82 tall subjects that split well top to bottom.
- **Fixes without a new build:** expo-updates, so JavaScript changes reach phones on next launch.
- Finished page no longer overlaps the buttons on nearly square screens (Fold cover screens);
  wrapped button labels are centered; timestamps from the API parse correctly on Android.

## 0.2.0 (November 2026)

Live on the API and the web (madpix.pages.dev). Not built for Google Play: testers there are on
0.1.0 until 0.3.0.

- **Play now:** one tap into a public drawing where it's your turn right away, or a new one with
  random settings. Backing out before drawing gives the spot up; Play now goes back to a turn
  you left untouched first.
- **Public drawings:** a Public switch when starting a drawing in Send around. Each turn in public
  drawings and rematches has 12 hours, then the spot opens for someone else.
- **Draw again:** a rematch with the same artists, whoever asks first draws first.
- **Safety:** block an artist from any online drawing; reported public drawings stop being handed
  out; a word filter for names and inspo words.
- **One artist name,** random to start, changed from the home screen.
- **Finished drawings:** tap to see them full screen; strips unfold and their lines redraw. A
  faint crease marks each fold.
- **Paper:** warm off-white with a faint grain.
- Web icons fixed on Cloudflare; Send around defaults to 2 artists; intro popups scroll.
- API: suspends when idle and wakes in about a second.

## 0.1.0 (November 2026)

First Google Play build (internal and closed testing, version code 7).

- **Pass around:** one device, passed between 2 to 4 artists.
- **Send around:** each artist on their own phone, joining with an invite code. Kotlin and Spring
  Boot API on Fly.io with SQLite.
- Anonymous players, reports, "Delete my online data", rate limits, and admin moderation tools.
- Privacy policy and rules on GitHub Pages.
