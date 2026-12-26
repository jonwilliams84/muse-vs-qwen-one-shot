# 5. Lunar lander

A lunar lander game that follows an exact set of physics rules.

[Read the prompt](PROMPT.txt).

| Model | Made | Check | Time | Notes |
|---|---|---|---|---|
| Qwen4 35B | [page](qwen/index.html) · [first version](qwen/first.html) | **34/34** | 13 min |  |
| Muse Glimmer 30B | [page](muse/index.html) · [first version](muse/first.html) | **34/34** | 19 min |  |
| NemoChonk 95B, Mistral's server | [page](nemochonk-mistral/index.html) | **34/34** | 12 min |  |
| NemoChonk 95B, community server | [page](nemochonk-community/index.html) | **34/34** | 4 min |  |

## How it is checked

A robot pilot flies set routes and compares every step with the prompt's physics.

```sh
npm run check 5 qwen
```

Run it from the top folder, after `npm install`.

First used in [film 2](../../films/2-the-rematch.md). [Back to all the results](../../README.md)
