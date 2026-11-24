-- Emoji reactions to finished drawings. One row per player per emoji; taps is capped
-- (see Reactions.MAX_TAPS), so spamming is fun but can't inflate anything. Counts that matter
-- (chips, rankings) count people, not taps.
CREATE TABLE reactions (
    drawing_id  TEXT NOT NULL REFERENCES drawings (id) ON DELETE CASCADE,
    player_id   TEXT NOT NULL REFERENCES players (id),
    emoji       TEXT NOT NULL,
    taps        INTEGER NOT NULL,
    -- The first tap with this emoji.
    created_at  TEXT NOT NULL,
    PRIMARY KEY (drawing_id, player_id, emoji)
);

-- When this artist was last pushed "someone reacted" for this drawing, for a cooldown.
ALTER TABLE seats ADD COLUMN reaction_push_at TEXT;
