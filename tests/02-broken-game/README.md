# 2. Fix the broken game

A small arcade game with three bugs. Find and fix them all.

[Read the prompt](PROMPT.txt). The models also got [the broken game and a screenshot of it](input).

| Model | Made | Check | Time | Notes |
|---|---|---|---|---|
| Qwen4 35B | [page](qwen/index.html) | **10/10** | 3 min |  |
| Muse Glimmer 30B | [page](muse/index.html) | **10/10** | 1 min |  |
| NemoChonk 95B, Mistral's server | [page](nemochonk-mistral/index.html) | **10/10** | 3 min |  |
| NemoChonk 95B, community server | [page](nemochonk-community/index.html) | **10/10** | 1 min |  |
| Qwen4 35B on Seppia, RTX 3090 | [page](qwen-3090/index.html) | **10/10** | 4 min |  |
| Qwen4 35B on Seppia, RTX PRO 6000 | [page](qwen-pro-6000/index.html) | **10/10** | 2 min |  |

## How it is checked

Ten checks the models were not told about.

```sh
npm run check 2 qwen
```

Run it from the top folder, after `npm install`.

First used in [film 1](../../films/1-one-shot-each.md). [Back to all the results](../../README.md)
