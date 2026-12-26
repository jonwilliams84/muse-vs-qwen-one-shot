# 14. 3D platform game

A platform game with floating islands, coins and two levels.

[Read the prompt](PROMPT.txt). The models also got [the first level](input).

| Model | Made | Check | Time | Notes |
|---|---|---|---|---|
| Qwen4 35B | [page](qwen/index.html) | 11/26 | 45 min | You can play this one. Its test controls count levels from nought, so asking for level 1 starts level 2. With that one number put right it gets 20. |
| Muse Glimmer 30B | [page](muse/index.html) | 22/26 | 50 min | Passes most checks, but a person can't play it. |
| Nemotron 3.5 30B | [page](nemotron/index.html) | 0/26 | 4 min | Does not start. |
| NemoChonk 95B, Mistral's server | [page](nemochonk-mistral/index.html) | **26/26** | 29 min |  |
| NemoChonk 95B, community server | [page](nemochonk-community/index.html) | **26/26** | 10 min |  |
| Qwen4 35B on Seppia, RTX 3090 | – | nothing made | 75 min | Two goes. The first ran out of time and the server crashed in the second. |
| Qwen4 35B on Seppia, RTX PRO 6000 | [page](qwen-pro-6000/index.html) | 22/26 | 75 min | The picture only fills part of the screen. |

## How it is checked

A robot plays the game. It needs a real graphics card. One line of the prompt could be read two ways: whether the player starts on the ground or just above it. Each game is marked on the reading that film used, so NemoChonk's are checked with `plat-grounded.mjs`.

```sh
npm run check 14 qwen
```

Run it from the top folder, after `npm install`.

First used in [film 3](../../films/3-the-decider.md). [Back to all the results](../../README.md)
