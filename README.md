# Muse vs Qwen: one shot each

**New: [NemoChonk Nano, twice](nemochonk)**. Mistral's model does all fourteen jobs on two different servers.

Also here: [the decider](threeway), with six new jobs and a third model, Nemotron.

Also here: [the rematch](rematch), with four jobs and much tighter prompts.

The prompts and the code from a head-to-head between two open-weight coding models: **Muse Glimmer 1.5 30B** and **Qwen4-35B-A3B**. Four jobs, one prompt each, nobody helping.

Everything in the `qwen` and `muse` folders is what the models wrote, untouched. The prompts, the broken game and its checker are ours. `first.html` is the first complete version each one saved. `final.html` is what it handed over when it said it was done.

## Try them

Download the repo and open any `.html` file in a browser. Rounds 1 and 4 need an internet connection, because they load Three.js from a CDN.

| Round | Prompt | Qwen | Muse |
|---|---|---|---|
| 1. Marble run / pinball | [prompt](round1/PROMPT.txt) | [first](round1/qwen/first.html) · [final](round1/qwen/final.html) | [first](round1/muse/first.html) · [final](round1/muse/final.html) |
| 2. Fix the broken game | [prompt](round2/PROMPT.txt) · [broken game](round2/broken) | [fixed](round2/qwen) | [fixed](round2/muse) |
| 3. Drum machine | [prompt](round3/PROMPT.txt) | [final](round3/qwen/final.html) (no edits after the first version) | [final](round3/muse/final.html) (no edits after the first version) |
| 4. Death Star | [prompt](round4/PROMPT.txt) | [first](round4/qwen/first.html) (does not start) · [first that ran](round4/qwen/first-that-ran.html) · [final](round4/qwen/final.html) | [first](round4/muse/first.html) · [final](round4/muse/final.html) |

## Times and tokens

| | Qwen | Muse |
|---|---|---|
| 1. First version / finished | 4:43 / 7:40 | 3:21 / 3:59 |
| 2. Finished, hidden checks | 2:43, 10/10 | 0:54, 10/10 |
| 3. First version / finished | 2:47 / 3:01 | 1:30 / 1:41 |
| 4. First version / finished | 3:55 (crashed; first ran at 6:15) / 12:55 | 6:17 / 7:25 |
| Output tokens, rounds 1 to 4 | 118,756 / 13,533 / 48,124 / 109,277 | 38,170 / 5,670 / 21,349 / 63,644 |
| Tokens a second, rounds 1 to 4 | 276 / 264 / 275 / 259 | 165 / 172 / 225 / 147 |

## How it was run

- Same server, one RTX PRO 6000 (Blackwell Max-Q) each, one run at a time.
- Qwen in FP8. Muse in NVFP4 with its DFlash-2 drafter. They are compressed differently, so this is not a like-for-like speed test.
- Both on `xhigh` reasoning with up to 131,072 output tokens, the same coding agent and the same tools. No web search.
- **One run each.** Run it again and you may get a different result.

## Notes

- Round 2: `round2/checker/judge.mjs` holds the ten checks the models were not told about. `npm install`, then `npm run check:qwen` or `npm run check:muse` (needs Chrome). The only edit to the broken game since the test is the import line in `browser.mjs`, so it runs on any machine.
- Round 4: the models also got a reference picture, `ref.jpg`. It is a film still, so it is not in this repo. Any clean three-quarter view of the Death Star will do.
- This is a fan-made test, not connected to Meta, Alibaba, Lucasfilm or Disney.
