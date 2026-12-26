# 6. Wire puzzle

A wire routing puzzle that can solve itself.

[Read the prompt](PROMPT.txt).

| Model | Made | Check | Time | Notes |
|---|---|---|---|---|
| Qwen4 35B | [page](qwen/index.html) · [first version](qwen/first.html) | **20/20** | 68 min |  |
| Muse Glimmer 30B | [page](muse/index.html) · [first version](muse/first.html) | 16/20 | 39 min |  |
| NemoChonk 95B, Mistral's server | [page](nemochonk-mistral/index.html) | 17/20 | 22 min |  |
| NemoChonk 95B, community server | [page](nemochonk-community/index.html) | **20/20** | 14 min |  |
| Qwen4 35B on Seppia, RTX 3090 | [page](qwen-3090/index.html) | 18/20 | 38 min | Fails the same two boards as the other card. |
| Qwen4 35B on Seppia, RTX PRO 6000 | [page](qwen-pro-6000/index.html) | 18/20 | 6 min | Fails the same two boards as the other card. |

## How it is checked

The page gets 20 hidden boards, one at a time, with 20 seconds for each. Qwen's solver uses random numbers, so its score can change: a later run on the same computer got 19.

```sh
npm run check 6 qwen
```

Run it from the top folder, after `npm install`.

First used in [film 2](../../films/2-the-rematch.md). [Back to all the results](../../README.md)
