# One-shot AI tests

Fourteen coding jobs. Each AI model gets one prompt and one go at each. This is every prompt, all the code the models wrote, and how they did, from the videos on [Sir Frag-a-Lot](https://www.youtube.com/@SirFrag-a-Lot).

## Results

Checks passed, then the time taken. The best check result is in bold. Click a result for the code.

| Test | Qwen4 35B | Muse Glimmer 30B | Nemotron 3.5 30B | NemoChonk 95B, Mistral's server | NemoChonk 95B, community server |
|---|---|---|---|---|---|
| 1. [Marble run](tests/01-marble-run) · [prompt](tests/01-marble-run/PROMPT.txt) | [8 min](tests/01-marble-run/qwen) | [4 min](tests/01-marble-run/muse) | – | [21 min](tests/01-marble-run/nemochonk-mistral) | [4 min](tests/01-marble-run/nemochonk-community) |
| 2. [Fix the broken game](tests/02-broken-game) · [prompt](tests/02-broken-game/PROMPT.txt) | [**10/10** · 3 min](tests/02-broken-game/qwen) | [**10/10** · 1 min](tests/02-broken-game/muse) | – | [**10/10** · 3 min](tests/02-broken-game/nemochonk-mistral) | [**10/10** · 1 min](tests/02-broken-game/nemochonk-community) |
| 3. [Drum machine](tests/03-drum-machine) · [prompt](tests/03-drum-machine/PROMPT.txt) | [3 min](tests/03-drum-machine/qwen) | [2 min](tests/03-drum-machine/muse) | – | [7 min](tests/03-drum-machine/nemochonk-mistral) | [3 min](tests/03-drum-machine/nemochonk-community) |
| 4. [Death Star](tests/04-death-star) · [prompt](tests/04-death-star/PROMPT.txt) | [13 min](tests/04-death-star/qwen) | [7 min](tests/04-death-star/muse) | – | [25 min](tests/04-death-star/nemochonk-mistral) | [9 min](tests/04-death-star/nemochonk-community) |
| 5. [Lunar lander](tests/05-lunar-lander) · [prompt](tests/05-lunar-lander/PROMPT.txt) | [**34/34** · 13 min](tests/05-lunar-lander/qwen) | [**34/34** · 19 min](tests/05-lunar-lander/muse) | – | [**34/34** · 12 min](tests/05-lunar-lander/nemochonk-mistral) | [**34/34** · 4 min](tests/05-lunar-lander/nemochonk-community) |
| 6. [Wire puzzle](tests/06-wire-puzzle) · [prompt](tests/06-wire-puzzle/PROMPT.txt) | [**20/20** · 68 min](tests/06-wire-puzzle/qwen) | [16/20 · 39 min](tests/06-wire-puzzle/muse) | – | [17/20 · 22 min](tests/06-wire-puzzle/nemochonk-mistral) | [**20/20** · 14 min](tests/06-wire-puzzle/nemochonk-community) |
| 7. [Music box](tests/07-music-box) · [prompt](tests/07-music-box/PROMPT.txt) | [**292/292** · 6 min](tests/07-music-box/qwen) | [**292/292** · 24 min](tests/07-music-box/muse) | – | [**292/292** · 10 min](tests/07-music-box/nemochonk-mistral) | [**292/292** · 5 min](tests/07-music-box/nemochonk-community) |
| 8. [Apollo 11](tests/08-apollo-11) · [prompt](tests/08-apollo-11/PROMPT.txt) | [23 min](tests/08-apollo-11/qwen) | [25 min](tests/08-apollo-11/muse) | – | [27 min](tests/08-apollo-11/nemochonk-mistral) | [13 min](tests/08-apollo-11/nemochonk-community) |
| 9. [Racing driver](tests/09-racing-driver) · [prompt](tests/09-racing-driver/PROMPT.txt) | [383.08 s · 53 min](tests/09-racing-driver/qwen) | [395.70 s · 11 min](tests/09-racing-driver/muse) | [did not finish · 4 min](tests/09-racing-driver/nemotron) | [**366.08 s** · 36 min](tests/09-racing-driver/nemochonk-mistral) | [381.83 s · 14 min](tests/09-racing-driver/nemochonk-community) |
| 10. [Rubik's cube](tests/10-rubiks-cube) · [prompt](tests/10-rubiks-cube/PROMPT.txt) | [3/14 · 75 min](tests/10-rubiks-cube/qwen) | [6/14 · 27 min](tests/10-rubiks-cube/muse) | [3/14 · 10 min](tests/10-rubiks-cube/nemotron) | [**14/14** · 24 min](tests/10-rubiks-cube/nemochonk-mistral) | [**14/14** · 17 min](tests/10-rubiks-cube/nemochonk-community) |
| 11. [Black hole](tests/11-black-hole) · [prompt](tests/11-black-hole/PROMPT.txt) | [**27/27** · 14 min](tests/11-black-hole/qwen) | [24/27 · 75 min](tests/11-black-hole/muse) | [3/27 · 8 min](tests/11-black-hole/nemotron) | [**27/27** · 75 min](tests/11-black-hole/nemochonk-mistral) | [26/27 · 39 min](tests/11-black-hole/nemochonk-community) |
| 12. [The heist](tests/12-heist) · [prompt](tests/12-heist/PROMPT.txt) | [22/24 · 75 min](tests/12-heist/qwen) | [22/24 · 26 min](tests/12-heist/muse) | [does not run · 13 min](tests/12-heist/nemotron) | [22/24 · 68 min](tests/12-heist/nemochonk-mistral) | [**23/24** · 33 min](tests/12-heist/nemochonk-community) |
| 13. [Clockwork orrery](tests/13-orrery) · [prompt](tests/13-orrery/PROMPT.txt) | [18/20 · 26 min](tests/13-orrery/qwen) | [19/20 · 56 min](tests/13-orrery/muse) | [nothing made · 3 min](tests/13-orrery/nemotron) | [**20/20** · 51 min](tests/13-orrery/nemochonk-mistral) | [**20/20** · 22 min](tests/13-orrery/nemochonk-community) |
| 14. [3D platform game](tests/14-platform-game) · [prompt](tests/14-platform-game/PROMPT.txt) | [11/26 · 45 min](tests/14-platform-game/qwen) | [22/26 · 50 min](tests/14-platform-game/muse) | [0/26 · 4 min](tests/14-platform-game/nemotron) | [**26/26** · 29 min](tests/14-platform-game/nemochonk-mistral) | [**26/26** · 10 min](tests/14-platform-game/nemochonk-community) |

- Tests with only a time have no score, so people judged them by eye. The racing driver's result is its total lap time, so lower is better.
- A dash means that model has not done that test.
- **Every result is from one go.** Run it again and you may get a different one. The models were compressed differently and did not all run on the same server, so the times are a guide, not a speed test.

## Try them

Download the repo and open any `.html` file in a browser. Tests 1 and 4 need an internet connection. Some pages are broken. That is how the models left them.

Each test has its own folder:

- `PROMPT.txt` is exactly what the models were told, and `input` is any files they were given.
- `qwen`, `muse`, `nemotron` and the two `nemochonk` folders are what they wrote, untouched. `index.html` is what they handed over. `first.html` is the first complete version, if we kept one.
- `check` is our checker, if there is one.

To run a checker you need Node and Chrome:

```sh
npm install
npm run check 5 qwen     # test number, then the model's folder name
```

## The films

| Film | Tests | Models | Video |
|---|---|---|---|
| 1. [One shot each](films/1-one-shot-each.md) | 1 to 4 | Qwen, Muse | [Watch](https://youtu.be/Xz9tlFxj_eY) |
| 2. [The rematch](films/2-the-rematch.md) | 5 to 8 | Qwen, Muse | [Watch](https://youtu.be/9Jybr51E_Lc) |
| 3. [The decider](films/3-the-decider.md) | 9 to 14 | Qwen, Muse, Nemotron | [Watch](https://youtu.be/1_2dO1Y9frQ) |
| 4. [NemoChonk Nano, twice](films/4-nemochonk-twice.md) | All 14 | NemoChonk on two servers | Coming soon |

Each film's page has its winners, and how the models were run.

## Licence

The prompts, checkers, simulator and race replay are ours, under the [MIT licence](LICENSE). The code in the model folders was written by the models, and we claim no rights over it. The two photographs in `tests/08-apollo-11/input` are NASA's.

Fan-made tests, not connected to any of the companies whose models or films are mentioned.
