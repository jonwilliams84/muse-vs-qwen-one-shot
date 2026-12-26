# 7. Music box

A music box that plays a set tune, note for note.

[Read the prompt](PROMPT.txt).

| Model | Made | Check | Time | Notes |
|---|---|---|---|---|
| Qwen4 35B | [page](qwen/index.html) | **292/292** | 6 min |  |
| Muse Glimmer 30B | [page](muse/index.html) · [first version](muse/first.html) | **292/292** | 24 min |  |
| NemoChonk 95B, Mistral's server | [page](nemochonk-mistral/index.html) | **292/292** | 10 min |  |
| NemoChonk 95B, community server | [page](nemochonk-community/index.html) | **292/292** | 5 min |  |
| Qwen4 35B on Seppia, RTX 3090 | [page](qwen-3090/index.html) | **292/292** | 17 min |  |
| Qwen4 35B on Seppia, RTX PRO 6000 | [page](qwen-pro-6000/index.html) | 291/292 | 4 min |  |

## How it is checked

Each instrument is recorded alone, and the pitch, start and length of every note are measured.

```sh
npm run check 7 qwen
```

Run it from the top folder, after `npm install`.

First used in [film 2](../../films/2-the-rematch.md). [Back to all the results](../../README.md)
