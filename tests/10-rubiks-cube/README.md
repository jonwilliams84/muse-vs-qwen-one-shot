# 10. Rubik's cube

A 3D Rubik's cube that solves itself.

[Read the prompt](PROMPT.txt).

| Model | Made | Check | Time | Notes |
|---|---|---|---|---|
| Qwen4 35B | [solver](qwen/solver.js) | 3/14 | 75 min | Solver only, no page. |
| Muse Glimmer 30B | [page](muse/index.html) · [solver](muse/solver.js) | 6/14 | 27 min | The page is blank. |
| Nemotron 3.5 30B | [page](nemotron/index.html) · [solver](nemotron/solver.js) | 3/14 | 10 min | The page is blank. |
| NemoChonk 95B, Mistral's server | [page](nemochonk-mistral/index.html) · [solver](nemochonk-mistral/solver.js) | **14/14** | 24 min |  |
| NemoChonk 95B, community server | [page](nemochonk-community/index.html) · [solver](nemochonk-community/solver.js) | **14/14** | 17 min |  |
| Qwen4 35B on Seppia, RTX 3090 | – | nothing made | 75 min | Two goes, both stopped at the 75-minute limit. |
| Qwen4 35B on Seppia, RTX PRO 6000 | – | nothing made | 68 min | Two goes. Neither left a working solver. |

## How it is checked

Checks on the solver, then on the page.

```sh
npm run check 10 qwen
```

Run it from the top folder, after `npm install`.

First used in [film 3](../../films/3-the-decider.md). [Back to all the results](../../README.md)
