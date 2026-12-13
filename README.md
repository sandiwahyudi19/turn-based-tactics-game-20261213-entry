# turn-based-tactics-game-20261213-entry

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/sandiwahyudi19/turn-based-tactics-game-20261213-entry/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/sandiwahyudi19/turn-based-tactics-game-20261213-entry/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**Ashen Banner** is a complete turn-based squad tactics game in the browser. Four heroes — Ser Kael the knight, Wren the ranger, Solenne the pyromancer and Sister Mira the cleric — fight through three missions (the Burned Ford, the Charwood Ambush and the Ashen Throne) against brutes, grave archers, ember cultists, cinder wraiths and the Ashen King himself. Every unit has 2 action points a round to spend on movement, attacks and two signature abilities with cooldowns: shield-bash stuns, rallying heals, ember volleys, deadeye marks, fireballs, immolation, mending and a dawn smite that never misses. Terrain decides battles — charwood gives cover but is slow to cross, high ground grants hit and damage bonuses, ruin walls block line of sight, black water is impassable and ember vents burn whoever stands on them. The enemy AI pathfinds around hazards, takes cover, seizes hills, keeps its archers at range, volleys clustered heroes, sets your squad burning and focus-fires the wounded. Hover any foe for a combat forecast, watch damage numbers, crits, projectiles and particles fly, and chase renown for kills, survivors and fast victories. Missions unlock in order, veterans hit harder, and progress persists locally. All art is drawn in code on a canvas and all sound is synthesised with WebAudio — no assets, no network requests, just static files under `game/`.

## Run it

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080 in a desktop browser
```

## Controls

Click a hero, then a blue tile to move or a red-ringed foe to strike; use the Orders panel for abilities (area blasts preview in orange). Tab cycles heroes, 1–4 pick orders, arrow keys or WASD aim the cursor, Enter confirms, Space or E ends the turn, Esc cancels, H opens help, M mutes. Touch works too: tap a hero, then tap a destination or target.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
