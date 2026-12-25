# NemoChonk Nano: the same AI, twice

One model, **Mistral's NemoChonk Nano 95B A7B Preview**, doing all fourteen jobs from the first three films, twice: once on Mistral's own server and once on the community's server. Same prompts, same time limits, same graphics card.

Everything in the `mistral` and `community` folders is what the model wrote, untouched, faults and all. The prompts and checkers are ours.

## Try them

Download the repo and open any `index.html` in a browser. Jobs 1 and 4 load Three.js from the internet.

| Job | Prompt | Mistral's server | Community server |
|---|---|---|---|
| 1. Marble run | [prompt](../round1/PROMPT.txt) | [page](01-marbles/mistral/index.html) | [page](01-marbles/community/index.html) |
| 2. Fix the broken game | [prompt](../round2/PROMPT.txt) | [fixed](02-broken-game/mistral) | [fixed](02-broken-game/community) |
| 3. Drum machine | [prompt](../round3/PROMPT.txt) | [page](03-drum-machine/mistral/index.html) | [page](03-drum-machine/community/index.html) |
| 4. Death Star | [prompt](../round4/PROMPT.txt) | [page](04-death-star/mistral/index.html) | [page](04-death-star/community/index.html) |
| 5. Lunar lander | [prompt](../rematch/round1/PROMPT.txt) | [page](05-lunar-lander/mistral/index.html) | [page](05-lunar-lander/community/index.html) |
| 6. Wire puzzle | [prompt](../rematch/round2/PROMPT.txt) | [page](06-wire-puzzle/mistral/index.html) | [page](06-wire-puzzle/community/index.html) |
| 7. Music box | [prompt](../rematch/round3/PROMPT.txt) | [page](07-music-box/mistral/index.html) | [page](07-music-box/community/index.html) |
| 8. Apollo 11 | [prompt](../rematch/round4/PROMPT.txt) | [page](08-apollo-11/mistral/index.html) | [page](08-apollo-11/community/index.html) |
| 9. Racing driver | [prompt](../threeway/round1/PROMPT.txt) | [driver.js](09-racing-driver/mistral/driver.js) | [driver.js](09-racing-driver/community/driver.js) |
| 10. Self-solving Rubik's cube | [prompt](../threeway/round2/PROMPT.txt) | [page](10-rubiks-cube/mistral/index.html) | [page](10-rubiks-cube/community/index.html) |
| 11. Black hole | [prompt](../threeway/round3/PROMPT.txt) | [page](11-black-hole/mistral/index.html) | [page](11-black-hole/community/index.html) |
| 12. The heist | [prompt](../threeway/round4/PROMPT.txt) | [page](12-heist/mistral/index.html) | [page](12-heist/community/index.html) |
| 13. Clockwork orrery | [prompt](../threeway/round5/PROMPT.txt) | [script](13-orrery/mistral/orrery.py) · [picture](13-orrery/mistral/still.jpg) | [script](13-orrery/community/orrery.py) · [picture](13-orrery/community/still.jpg) |
| 14. 3D platform game | [prompt](../threeway/round6/PROMPT.txt) | [page](14-platformer/mistral/index.html) | [page](14-platformer/community/index.html) |

Job 13 needs Blender 5.3: `blender -b --factory-startup -P orrery.py`.

## Checks and times

| Job | Mistral's server | Community server |
|---|---|---|
| 1. Marble run | 20.9 min | 3.6 min |
| 2. Fix the broken game | 10/10 · 2.7 min | 10/10 · 1.2 min |
| 3. Drum machine | 6.9 min | 2.9 min |
| 4. Death Star | 25.2 min | 8.5 min |
| 5. Lunar lander | 34/34 · 11.7 min | 34/34 · 4.3 min |
| 6. Wire puzzle | 17/20 · 21.6 min | 20/20 · 14.0 min |
| 7. Music box | 292/292 · 10.1 min | 292/292 · 4.5 min |
| 8. Apollo 11 | 26.9 min | 13.0 min |
| 9. Racing driver, alone on five tracks | 366.08 s · 35.7 min | 381.83 s · 14.0 min |
| 9. Racing driver, wins in 120 four-car races | 46 | 62 |
| 10. Self-solving Rubik's cube | 14/14 · 23.7 min | 14/14 · 17.0 min |
| 11. Black hole | 27/27 · 74.7 min | 26/27 · 38.7 min |
| 12. The heist | 22/24 · 67.8 min | 23/24 · 32.8 min |
| 13. Clockwork orrery | 20/20 · 51.3 min | 20/20 · 21.6 min |
| 14. 3D platform game | 26/26 · 29.4 min | 26/26 · 9.8 min |
| All fourteen | 6 h 49 | 3 h 06 |

In the four-car races, Qwen's driver won the other 12 and Muse's won none.

## How it was run

- One RTX PRO 6000 (Blackwell Max-Q), highest reasoning setting, one job at a time, one go at each job on each server.
- **Mistral's server would not start on this card until we patched it**, so its speed here is not its best. Alone, it wrote 111 tokens a second to the community server's 247.
- The community server froze both times it was given four jobs at once.
- Both servers ran the same model. Most of the difference in the results is luck: run it again and you may get a different one.
- One line of the platform game's prompt could be read two ways: whether the player starts standing on the ground or just above it. [The checker here](checkers) allows the other reading; the decider's allows the first one.
- Check the licence before using the model at work: big companies need a deal with Mistral.

## Run the checks

As in [the decider](../threeway), from the top folder of the repo after `npm install`. For example:

```sh
node threeway/checkers/round1.mjs nemochonk/09-racing-driver/mistral nemochonk/09-racing-driver/community
node threeway/checkers/round2.mjs nemochonk/10-rubiks-cube/community result.json
node nemochonk/checkers/round6.mjs nemochonk/14-platformer/community result.json
```

Job 14 needs a real graphics card: drawn in software it runs too slowly and fails the speed checks.

Fan-made test, not connected to Mistral, Alibaba, Meta, NVIDIA, Lucasfilm or Disney.
