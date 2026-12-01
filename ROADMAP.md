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

## Paused

- **Friends list / recent artists.** Public games may solve "too much work outside the app" on
  their own.
- **Best-of gallery / leaderboard (on hold since November 2026).** A place to see other people's
  finished drawings. On hold because it's unclear players want to browse strangers' drawings: the
  fun is the reveal with people you know, and a small player base would leave a board empty or
  stale. Test demand before building any of the below.
  - **First test: Featured.** Hand-pick about 5 public drawings a week (an admin route) and show
    them on Home or in the Gallery. Count how many players open them and react. No AI, no ranking,
    and hand-picking is the moderation. Build the rest only if people look.
  - **Ranking, if it goes ahead.** Rank by reaction *rate*, not count, so new drawings can compete:
    `rate = (reaction points + k × starting guess) / (2 × views + k)`, with reaction points as
    reactions keep them now (2 per person), k about 10, and a view = a card on screen for half a
    second. Not reacting counts against a drawing. All emojis count the same for now; weights can
    come later (a gloriously bad drawing should rank too). Two boards: **Hot** (`rate × ½^(age in days ÷ 7)`,
    so drawings sink by half each week) and **Best of all time** (no decay). A **Fresh** pool
    guarantees every new drawing about 20 views before it competes: 1 in 4 Hot cards, "see 3 new
    drawings" after your own unfolds, and while waiting on your turn. Open question: leave artists'
    own reactions out of the public score (they'd inflate a low-view rate), keeping them on the chips.
  - **Precompute it.** Counting every reaction on every drawing on each load won't scale.
    Favor availability: a scheduled job (hourly is fine) rates new public drawings, recounts, and
    stores the boards (and each drawing's chips) in their own table; the app only ever reads that
    stored copy. A slightly stale leaderboard is fine; a slow or failing one isn't.
  - Drawings you're not in: chips only, no automatic emoji storm (▶ replays on demand).
  - **AI gate.** Before a public drawing enters Fresh, Claude rates it once (in the hourly job,
    public drawings only, image and inspo word only, never names). Its job is small: block unsafe
    or junk drawings, give a starting guess that fades after about 20 views, and decide who gets
    looked at first. Players' reactions decide everything else. Store each rating with the model
    ID and rules version. Cost estimate (rules plus a few example drawings in each request):
    Haiku about $0.30–0.80 per 1,000 drawings, Sonnet about $6–15; Haiku only is under $1 a month
    at today's volume. The Batch API halves that but isn't worth the polling code yet.
  - **AI taste test (November 30, 2026),** run on 14 real drawings plus one deliberately crude one
    (a pear top that the next strip turns into a penis):
    - Haiku and Sonnet each picked exactly the owner's top 7 of 14, with a clear score gap to the
      rest (ranking agreement 0.87 and 0.88), but only about 0.5 agreement on the order *within*
      the top 7. Good at good-vs-junk, weak at taste: so a gate, not a judge.
    - With loose rules ("sexual... not OK to show strangers"), Sonnet flagged the crude drawing
      and Haiku didn't. With explicit rules (phallic shapes count even as crude line art; judge the
      whole page, since each strip alone can look innocent), Haiku flagged it in 3 of 3 runs.
    - The first explicit rules also flagged a shirtless cartoon alien with dots for nipples.
      Decided: a cartoon bare chest is safe. After that rule, the alien passed 2 of 2 runs.
    - Rating 15 images in one request made Haiku mix them up (it described things that weren't in
      the picture). Always rate one drawing per request.
    - Scores vary between runs (the alien got 7, 6, then 5), so evals should average 2–3 runs, and
      the cutoff should come from the eval, not a guess (around 4 for Haiku, not 5).
  - **Evals, if it goes ahead.** A labeled set (30–50 drawings: real ones plus deliberate bad cases
    like crude shapes, junk, safe-but-borderline shapes, and text trying to game the rating),
    labeled by the owner and 2–3 friends. A script runs the real rating prompt on each and checks it
    against the labels: unsafe caught (must be near 100%), good drawings kept, junk blocked, and
    order agreement for information. Rerun it on every rules, model or cutoff change. Grow the set
    from mistakes: reported drawings, flags the owner overrules, and gated-out drawings players love
    (let about 5% through at random to find those).
