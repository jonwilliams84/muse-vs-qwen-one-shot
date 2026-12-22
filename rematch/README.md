# Muse vs Qwen: the rematch

Video: https://youtu.be/9Jybr51E_Lc

The first time, Qwen won all four rounds, partly because the prompts were loose and it guessed well. These four prompts leave nothing to guess: 2,400 words, and each one says how it will be marked.

Everything in the `qwen` and `muse` folders is what the models wrote, untouched. The prompts and checkers are ours. `first.html` is the first complete version each one saved. `final.html` is what it handed over when it said it was done.

## Try them

Download the repo and open any `.html` file in a browser. Round 4 needs an internet connection, because it loads Three.js from a CDN.

| Round | Prompt | Qwen | Muse | Winner |
|---|---|---|---|---|
| 1. Lunar lander | [prompt](round1/PROMPT.txt) | [first](round1/qwen/first.html) · [final](round1/qwen/final.html) | [first](round1/muse/first.html) · [final](round1/muse/final.html) | Draw |
| 2. Wire puzzle that solves itself | [prompt](round2/PROMPT.txt) | [first](round2/qwen/first.html) · [final](round2/qwen/final.html) | [first](round2/muse/first.html) · [final](round2/muse/final.html) | Qwen |
| 3. Music box | [prompt](round3/PROMPT.txt) | [final](round3/qwen/final.html) (never changed it) | [first](round3/muse/first.html) · [final](round3/muse/final.html) | Muse |
| 4. Apollo 11 in 60 seconds | [prompt](round4/PROMPT.txt) | [first](round4/qwen/first.html) (does not start) · [final](round4/qwen/final.html) | [first](round4/muse/first.html) (does not start) · [final](round4/muse/final.html) | Muse |

A machine checked the rules. A person played them and picked the winner.

## Times, tokens and checks

| | Qwen | Muse |
|---|---|---|
| 1. Finished, checks | 12:46, 34/34 | 18:51, 34/34 |
| 2. Finished, hidden boards solved | 68:01, 20/20 | 39:07, 16/20 |
| 3. Finished, checks | 6:22, 292/292 | 23:37, 292/292 |
| 4. Finished | 23:25 | 25:01 |
| Total time | 1:50:34 | 1:46:36 |
| Output tokens | 643,878 | 480,663 |

## How it was run

- One RTX PRO 6000 (Blackwell Max-Q) each.
- Both on `xhigh` reasoning, with the same coding agent and the same tools.
- **One run each.** Run it again and you may get a different result.

## Run the checks

You need Node and Chrome. In the top folder of the repo:

```sh
npm install
npm run rematch:1:qwen    # rounds 1 to 4, qwen or muse
```

- Round 1 flies set routes and compares every step with the prompt's physics.
- Round 2 gives the page the 20 hidden boards in `checkers/boards.json`, one at a time. Our first count ran four at once, and that slowed Qwen's solver until it ran out of its 20 seconds. Qwen's solver also uses random numbers, so its score can change: it got 20 when we marked it, and 19 in a later run on the same computer. We then ran the hardest board (the last one) ten more times, and it solved it twice. Muse got 16 every time.
- Round 3 renders each instrument alone and measures the pitch, start and length of every note.
- Round 4 jumps around the film, checks its clock and checks that it draws the same picture when it comes back. It writes the pictures to `shots-qwen` or `shots-muse`.

## Credits

`round4/pad.jpg` (S69-51299) and `round4/lander.jpg` (AS16-107-17436) are NASA photographs. Fan-made test, not connected to Meta, Alibaba or NASA.
