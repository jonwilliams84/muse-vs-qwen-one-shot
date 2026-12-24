# Qwen vs Muse vs Nemotron: the decider

Video: https://youtu.be/1_2dO1Y9frQ

One win each so far, so this is the decider, with a third model: **Qwen4-35B-A3B**, **Muse Glimmer 1.5 30B** and **NVIDIA Nemotron 3.5 Lightning 30B A3B**. Six jobs, at most 75 minutes for each, and prompts that say exactly how they will be marked.

Everything in the `qwen`, `muse` and `nemotron` folders is what the models wrote, untouched, faults and all. The prompts, the car simulator, the race replay and the checkers are ours.

## Try them

Download the repo and open any `index.html` in a browser. No internet connection needed. To watch a race, open [race-replay/index.html](race-replay/index.html).

| Round | Prompt | Qwen | Muse | Nemotron |
|---|---|---|---|---|
| 1. Racing driver | [prompt](round1/PROMPT.txt) | [driver.js](round1/qwen/driver.js) | [driver.js](round1/muse/driver.js) | [driver.js](round1/nemotron/driver.js) |
| 2. Self-solving Rubik's cube | [prompt](round2/PROMPT.txt) | [solver only](round2/qwen/solver.js), no page | [page](round2/muse/index.html) (blank) | [page](round2/nemotron/index.html) (blank) |
| 3. Black hole | [prompt](round3/PROMPT.txt) | [page](round3/qwen/index.html) | [page](round3/muse/index.html) | [page](round3/nemotron/index.html) (black) |
| 4. The heist | [prompt](round4/PROMPT.txt) | [page](round4/qwen/index.html) | [page](round4/muse/index.html) (stops at lock 5) | [crack.js](round4/nemotron/crack.js) only (does not run) |
| 5. Clockwork orrery | [prompt](round5/PROMPT.txt) | [script](round5/qwen/orrery.py) · [picture](round5/qwen/still.jpg) | [script](round5/muse/orrery.py) · [picture](round5/muse/still.jpg) | [script](round5/nemotron/orrery.py) (never run) |
| 6. 3D platform game | [prompt](round6/PROMPT.txt) | [page](round6/qwen/index.html) | [page](round6/muse/index.html) (can't be played) | [page](round6/nemotron/index.html) (does not start) |

Round 5 needs Blender 5.3: `blender -b --factory-startup -P orrery.py`. It saves `orrery.blend` and `still.png` next to the script.

## Scores, checks and times

Score out of 100, then the checking script's result, then the time taken.

| Round | Qwen | Muse | Nemotron |
|---|---|---|---|
| 1. Racing driver | **90.7** · 383.08 s · 53 min | **78.5** · 395.7 s · 11 min | **25.3** · did not finish · 4 min |
| 2. Self-solving Rubik's cube | **15.3** · 3/14 · 75 min | **35.9** · 6/14 · 27 min | **27.9** · 3/14 · 10 min |
| 3. Black hole | **84.0** · 27/27 · 14 min | **64.7** · 24/27 · 75 min | **22.4** · 3/27 · 8 min |
| 4. The heist | **73.0** · 22/24 · 75 min | **73.5** · 22/24 · 26 min | **0** · nothing to check · 13 min |
| 5. Clockwork orrery | **80.2** · 18/20 · 26 min | **71.8** · 19/20 · 56 min | **0** · nothing to check · 3 min |
| 6. 3D platform game | **44.2** · 11/26 · 45 min | **43.2** · 22/26 · 50 min | **10.0** · 0/26 · 4 min |
| Average | **64.6** | **61.3** | **14.3** |

Qwen wins four rounds to Muse's two, by just over three points on average. Every job was only run once, so another day might be closer.

## How it was marked

- **Half for accuracy:** the checking scripts in `checkers`. The models were told what would be checked, but never saw the scripts. Round 1 is different: 90% of its score is lap times and race points.
- **40% for quality:** following the brief, looks, motion, sound, code, and whether you would show it to a friend. Gemini marked the films without knowing whose they were. Claude marked them too, but did know. The two are averaged. In round 6 a person played the games as well: Muse's and Nemotron's can't be played, so they get nothing for quality.
- **10% for speed:** the quickest to finish gets all ten, even if what it finished does not work.
- Two of the round 3 checks were faulty. They were repaired and run again for all three models.

## How it was run

- An RTX PRO 6000 (Blackwell Max-Q) for each. Nemotron had its card to itself; Qwen and Muse ran on a shared server.
- Nemotron only reads text, so it could not look at pictures of its own work. The other two could.
- Each result comes from one run. Run it again and you may get a different one.

## Run the checks

You need Node and Chrome. In the top folder of the repo:

```sh
npm install
npm run threeway:1           # all three drivers: solo on five hidden tracks, then 30 races
npm run threeway:3:qwen      # rounds 2, 3, 4 and 6, for qwen, muse or nemotron
```

- **Beat the winner:** write your own `driver.js` from [the round 1 prompt](round1/PROMPT.txt), put it in a folder with `sim.js`, and run `node threeway/checkers/round1.mjs threeway/round1/qwen your-folder`. Qwen's total on the hidden tracks is 383.08 seconds.
- Round 5: open the finished file with `blender -b --factory-startup orrery.blend -P threeway/checkers/round5.py -- result.json`.
- Round 4 gives each lock ten seconds, so a slower or busy computer can score lower than ours did.
- Round 6: Qwen's game counts its levels from nought in the test controls, so asking for level 1 starts level 2. It is marked as delivered, 11 out of 26. With that one number put right it gets 20.

Fan-made test, not connected to Alibaba, Meta or NVIDIA.
