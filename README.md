# Bowling Duo

A real-time 3D multiplayer bowling game built with **React**, **Three.js**, **Rapier3D Physics**, and **Socket.IO**.

## Features
- **Online Friend Rooms**: Choose 2–6 seats, then share a 5-character room code or 1-click invite link (`/?room=CODE`). The host can start with at least two players, or the room starts when full.
- **Random Matchmaking + Live Practice Lobby**: Practice rolling on the 3D lane while waiting for a rival (or jump into a Bot match anytime).
- **Play vs AI Bot**: Rookie, Pro, and Ace difficulty tiers.
- **Local Pass & Play**: Choose 2–6 players on the same screen and take turns bowling.
- **Match Lanes**: Two players share one lane, three or four players use two lanes, and five or six players use four lanes. Online players start on their own lane and can switch between My Lane, the live bowler, and any numbered lane.
- **Tactile Controls**: Move with `A/D` or the Position slider, adjust Spin and Speed with the sliders, and bowl with the button or `Space`. `V` switches between the lane and first-person camera. Call a strike or spare for a bonus when the option is available.
- **Custom Ball Studio**: Choose color, finish (`Glossy`, `Matte`, `Neon`, `Galaxy`), and a **2-letter engraving** that spins on the 3D ball.
- **Classic & Party Twist Modes**: Choose 3, 5, or 10 rounds (with Sudden Death Tiebreaker), plus optional Party modifiers (`Mega Ball`, `Neon Bumpers`, `2x Score Round`, `Bouncy Pins`, `Feather Pins`).
- **Extra Match Types**: Curse Drafts, Knockout, Puzzle Spares, and themed alleys. Random matchmaking remains a 2-player duel; bot matches have one human and one bot.
- **Synthesized Audio & FX**: Web Audio rolling rumble, pin scatter clatter, strike fanfare, screen shake, and celebration banners.

## Running Locally

```bash
npm install
npm run dev
```

- Web Client: http://localhost:5173
- Game Server: http://localhost:4000

The local Vite proxy forwards Socket.IO traffic to the local game server. A hosted multiplayer game needs both the web client and server online.

## Hosting the Multiplayer Build

Set `VITE_SERVER_URL` in the web build environment to the public HTTP(S) origin for the Socket.IO server. Set `CLIENT_ORIGIN` in the server environment to the exact public origin serving the web client. The server uses `PORT` when provided and defaults to `4000`.

For local development, leave these variables unset: the web client uses its current origin and Vite proxies Socket.IO to `localhost:4000`.
