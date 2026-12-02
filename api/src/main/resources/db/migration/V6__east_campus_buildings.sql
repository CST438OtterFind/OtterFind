-- CSUMB East Campus student housing in Marina, about two miles northeast of the main campus
-- (Frederick Park, Schoonover Park, Preston Park). Expands the map beyond the main campus (PRD-8).
--
-- Coordinates are approximate, placed within the East Campus housing block (the residential area
-- below the Abrams Drive roundabout, between Abrams Drive, Schoonover Road and Inter-Garrison Road;
-- base map (c) OpenStreetMap contributors, ODbL: https://www.openstreetmap.org/copyright). Refine with
-- exact per-building points if needed. Each point must stay inside the East Campus zone in
-- app/src/features/map/campus.ts and api/src/main/kotlin/edu/csumb/otterfind/api/service/CampusBounds.kt,
-- or the API will reject its pins.
INSERT INTO buildings (name, latitude, longitude) VALUES
    ('Frederick Park', 36.66150, -121.77250),
    ('Schoonover Park', 36.66250, -121.76850),
    ('Preston Park', 36.66050, -121.76500);
