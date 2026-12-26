# Film 2: The rematch

Video: https://youtu.be/9Jybr51E_Lc

[All the results](../README.md)

The first time, the prompts were loose and Qwen guessed well. The prompts for tests 5 to 8 leave nothing to guess: 2,400 words, and each one says how it will be marked. A machine checked the rules. A person played them and picked the winner.

| | Qwen | Muse | Winner |
|---|---|---|---|
| 5. Lunar lander | 12:46 | 18:51 | Draw |
| 6. Wire puzzle | 68:01 | 39:07 | Qwen |
| 7. Music box | 6:22 | 23:37 | Muse |
| 8. Apollo 11 | 23:25 | 25:01 | Muse |
| Total time | 1:50:34 | 1:46:36 | |
| Output tokens | 643,878 | 480,663 | |

## How it was run

- One RTX PRO 6000 (Blackwell Max-Q) each.
- Both on `xhigh` reasoning, with the same coding agent and the same tools.
- Our first count of the wire puzzle ran four boards at once, and that slowed Qwen's solver until it ran out of time, so we marked it again one board at a time. We then ran the hardest board ten more times, and Qwen solved it twice. Muse got 16 every time.
