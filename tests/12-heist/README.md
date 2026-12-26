# 12. The heist

Code that opens eight kinds of lock, and a film of the break-in.

[Read the prompt](PROMPT.txt). The models also got [sample locks](input).

| Model | Made | Check | Time | Notes |
|---|---|---|---|---|
| Qwen4 35B | [page](qwen/index.html) · [solver](qwen/crack.js) | 22/24 | 75 min |  |
| Muse Glimmer 30B | [page](muse/index.html) · [solver](muse/crack.js) | 22/24 | 26 min | The film stops at lock 5. |
| Nemotron 3.5 30B | [solver](nemotron/crack.js) | does not run | 13 min | The code does not run. |
| NemoChonk 95B, Mistral's server | [page](nemochonk-mistral/index.html) · [solver](nemochonk-mistral/crack.js) | 22/24 | 68 min |  |
| NemoChonk 95B, community server | [page](nemochonk-community/index.html) · [solver](nemochonk-community/crack.js) | **23/24** | 33 min |  |
| Qwen4 35B on Seppia, RTX 3090 | [page](qwen-3090/index.html) · [solver](qwen-3090/crack.js) | 18/24 | 37 min |  |
| Qwen4 35B on Seppia, RTX PRO 6000 | [page](qwen-pro-6000/index.html) · [solver](qwen-pro-6000/crack.js) | 21/24 | 49 min |  |

## How it is checked

24 hidden locks, ten seconds for each. A slower or busy computer can score lower than ours did.

```sh
npm run check 12 qwen
```

Run it from the top folder, after `npm install`.

First used in [film 3](../../films/3-the-decider.md). [Back to all the results](../../README.md)
