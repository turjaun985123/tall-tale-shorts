# Changelog — Tall Tale Shorts

## v7.1 — continuous camera travel

- Added smooth camera-path sampling and `Shot.transitionIn` for travel through
  a shared connector world.
- Added route endpoint/timing validation and camera route reporting in capture
  `check`.
- Updated the example film with continuous moves through connected locations.
- Documented when to travel and when to use a direct cut.

## v7.1 — Chrome rendering pipeline

- Uses TypeScript sources, Bun builds, and headless Chrome capture with GPU
  acceleration through ANGLE when available.
- Includes local voice generation, word timing, sound mixing, review sheets,
  frame capture, and H.264 video output.
