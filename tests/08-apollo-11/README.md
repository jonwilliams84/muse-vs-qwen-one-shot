# 8. Apollo 11

A 60-second film of the Moon landing, drawn live in the browser.

[Read the prompt](PROMPT.txt). The models also got [two NASA photographs](input).

| Model | Made | Check | Time | Notes |
|---|---|---|---|---|
| Qwen4 35B | [page](qwen/index.html) · [first version](qwen/first.html) | by eye | 23 min | The first version does not start. |
| Muse Glimmer 30B | [page](muse/index.html) · [first version](muse/first.html) | by eye | 25 min | The first version does not start. |
| NemoChonk 95B, Mistral's server | [page](nemochonk-mistral/index.html) | by eye | 27 min |  |
| NemoChonk 95B, community server | [page](nemochonk-community/index.html) | by eye | 13 min |  |
| Qwen4 35B on Seppia, RTX 3090 | [page](qwen-3090/index.html) | by eye | 22 min |  |
| Qwen4 35B on Seppia, RTX PRO 6000 | [page](qwen-pro-6000/index.html) | by eye | 63 min |  |

## How it is checked

The checker jumps around the film, and tests its clock and whether it draws the same picture when it comes back. It gives no score; people judged the films.

```sh
npm run check 8 qwen
```

Run it from the top folder, after `npm install`.

First used in [film 2](../../films/2-the-rematch.md). [Back to all the results](../../README.md)
