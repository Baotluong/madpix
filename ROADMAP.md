# MadPix roadmap

What's planned after the current release, roughly in order. Ideas, not promises.

## 0.3.0 (built November 2026)

1. **Inspo list pass.** Grow it, and favor things that read top to bottom, so each artist gets a
   natural slice (head, body, legs): giraffe, snowman, wizard, lighthouse, mermaid, knight, robot,
   cactus. Drop flat or round things like pizza or rug.
2. **Foldable phones.** Layout problems on foldables. Needs the device model and screenshots,
   folded and unfolded.
3. **See my own strip again** after I've drawn it.
4. **Push notifications.** "It's your turn" and "Your drawing is finished". Needs a free Firebase
   project and a new build.
5. **"Your move" section.** Drawings waiting on me to draw, and finished ones waiting for their
   reveal, at the top. Everything else below.
6. **expo-updates,** so JavaScript-only fixes reach testers without a new build.
7. **Release:** one EAS build, then update the content rating answers for public games and the
   store description before sending it to closed testing.

## 0.4.0

1. **Player icons.** Cute little critters, picked from a small set.
2. **Best-of gallery.** A place to see other people's finished drawings. Open questions: keeping
   lewd drawings out (only public drawings, only after a delay with no reports, maybe admin
   approval at first) and finding the "best".
   - **Ranking:** reactions already keep a score: every person is worth 2 points, split across
     their top two emojis (2 to one emoji if they used only one), artists included. All emojis
     count the same for now; weights can come later (a gloriously bad drawing should rank too).
   - **Precompute it.** Counting every reaction on every drawing on each load won't scale.
     Favor availability: a scheduled job recounts every few minutes and stores the leaderboard
     (and each drawing's chips) in its own table, and the app only ever reads that stored copy.
     A slightly stale leaderboard is fine; a slow or failing one isn't.
   - Drawings you're not in: chips only, no automatic emoji storm (▶ replays on demand).

## Paused

- **Friends list / recent artists.** Public games may solve "too much work outside the app" on
  their own.
