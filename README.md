# Floe - the daily ice puzzle

Floe is a bite-sized daily puzzle that lives inside a Reddit post. Every day at 00:00 UTC a new slab of ice appears in the community. Everyone gets the same floe.

## How to play

- Swipe on the board (or use the arrow pad / arrow keys) to slide the seal.
- The seal does not stop on its own. It keeps sliding until a **rock**, the **edge** or the sealed **den** blocks it, or until it lands on a **snow drift**.
- Slide over every **fish** to catch it.
- The den is sealed with a snow door. Catching the last fish melts it; then slide into the den to finish.
- Try to finish in **par**: the fewest slides possible. Par is computed by a solver, so it is always reachable.

Stuck? **Restart** is free. **Hint** shows the next best slide, but your run is marked as hinted.

## The daily loop

- **Same puzzle for everyone.** Each day's floe is generated from the date and checked by a breadth-first solver: it must be solvable, the fish must matter, and there must be exactly one optimal line (checked over 180 days of generated puzzles).
- **A weekly difficulty curve.** Calm ice on Monday (par 5-6, two fish) builds to a Blizzard on Sunday (par 11-14, four fish).
- **Your first finish is your score.** You can replay for fun, but the board keeps your first solve.
- **Results card:** your slides vs par, stars, how many players found par, a histogram of everyone's results and your rank on the day's board.
- **Everyone's tracks:** after you finish, the ice shows where solvers went, plus how most people opened ("58% slid right first").
- **Watch a route:** replay your own run, the top players' runs or the par line as a ghost seal on the board.
- **Streaks and flair:** solve today's floe on consecutive days to build a streak; one tap shows it as your user flair in the community (opt-in).
- **Score thread:** "Comment my score" posts your result from your account as a reply to the pinned score thread (or as a top-level comment if you add a note about your route), so the main thread stays free for discussion.
- **Past floes:** the archive lets you play every earlier floe (up to 30 days back). They go on that day's board but never change your streak.
- **Carve a floe (community puzzles):** players build their own floe in a tile editor. The solver checks it live (it must be solvable, par 3 or more) and it is posted to the subreddit from the player's account with its own board, score thread and ghost routes. Community floes are listed under "More floes". Limit: three per player per day.
- **Next floe teaser:** the result card counts down to tomorrow's floe and its difficulty.

## For moderators

Install the app and it posts today's floe right away. After that a scheduled job posts a new floe every day at 00:01 UTC. Moderators can also use the subreddit menu item "Post today's Floe".

## Tech

- Devvit Web (React + TypeScript client, Hono server), Redis for results, streaks, histograms and heat maps.
- All moves are re-simulated on the server before a result is accepted, and solve times are measured on the server from the first slide.
- `scripts/check-generator.ts` generates 180 days of floes and checks par ranges and that each has exactly one optimal line.
- `src/shared/floe.ts` holds the rules, the solver and the seeded daily generator, shared by client and server.

## Develop

```
npm install
npm run dev      # devvit playtest
npm run deploy   # type check, lint, upload
```

Made by a student at Yonsei University for Reddit's Game of the Day hackathon (2026).
