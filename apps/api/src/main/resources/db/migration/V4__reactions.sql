-- Emoji reactions to finished drawings. One row per player per emoji; taps is capped
-- (see Reactions.MAX_TAPS), so spamming is fun but can't inflate anything. Counts that matter
-- (chips, rankings) count people, not taps. Each player reacts in one go: taps are accepted for a
-- short window after their first one (madpix.reaction-window).
CREATE TABLE reactions (
    drawing_id  TEXT NOT NULL REFERENCES drawings (id) ON DELETE CASCADE,
    player_id   TEXT NOT NULL REFERENCES players (id),
    emoji       TEXT NOT NULL,
    taps        INTEGER NOT NULL,
    -- The first and latest tap with this emoji. The replay floats up only what's new to you.
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL,
    PRIMARY KEY (drawing_id, player_id, emoji)
);

-- When this artist was last pushed "someone reacted" for this drawing, for a cooldown.
ALTER TABLE seats ADD COLUMN reaction_push_at TEXT;
