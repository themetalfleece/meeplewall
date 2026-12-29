-- The next migration adds CHECK (box_*_mm > 0), and earlier code could store a 0 mm side. A row
-- holding one would fail that constraint and stop every worker at start, so it loses its size
-- here, and the box size recompute that the sync worker queues on start estimates it.
update bgg_games set box_width_mm = null, box_height_mm = null, box_depth_mm = null where box_width_mm <= 0 or box_height_mm <= 0 or box_depth_mm <= 0;
