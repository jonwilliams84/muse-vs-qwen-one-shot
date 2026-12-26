# 11. Black hole

A real-time black hole you can fly around, with a probe to drop in.

[Read the prompt](PROMPT.txt).

| Model | Made | Check | Time | Notes |
|---|---|---|---|---|
| Qwen4 35B | [page](qwen/index.html) | **27/27** | 14 min |  |
| Muse Glimmer 30B | [page](muse/index.html) | 24/27 | 75 min |  |
| Nemotron 3.5 30B | [page](nemotron/index.html) | 3/27 | 8 min | The page is black. |
| NemoChonk 95B, Mistral's server | [page](nemochonk-mistral/index.html) | **27/27** | 75 min |  |
| NemoChonk 95B, community server | [page](nemochonk-community/index.html) | 26/27 | 39 min |  |
| Qwen4 35B on Seppia, RTX 3090 | [page](qwen-3090/index.html) | 25/27 | 75 min |  |
| Qwen4 35B on Seppia, RTX PRO 6000 | [page](qwen-pro-6000/index.html) | 24/27 | 28 min |  |

## How it is checked

The physics is compared with the known answers, then the picture is checked. It needs a real graphics card.

```sh
npm run check 11 qwen
```

Run it from the top folder, after `npm install`.

First used in [film 3](../../films/3-the-decider.md). [Back to all the results](../../README.md)
