# Film 1: One shot each

Video: https://youtu.be/Xz9tlFxj_eY

[All the results](../README.md)

**Muse Glimmer 1.5 30B** against **Qwen4-35B-A3B**: tests 1 to 4, one prompt each, nobody helping. Qwen won all four on the brief. Muse was faster every time.

| | Qwen | Muse |
|---|---|---|
| 1. First version / finished | 4:43 / 7:40 | 3:21 / 3:59 |
| 2. Finished | 2:43 | 0:54 |
| 3. First version / finished | 2:47 / 3:01 | 1:30 / 1:41 |
| 4. First version / finished | 3:55 (crashed; first ran at 6:15) / 12:55 | 6:17 / 7:25 |
| Output tokens, tests 1 to 4 | 118,756 / 13,533 / 48,124 / 109,277 | 38,170 / 5,670 / 21,349 / 63,644 |
| Tokens a second, tests 1 to 4 | 276 / 264 / 275 / 259 | 165 / 172 / 225 / 147 |

## How it was run

- Same server, one RTX PRO 6000 (Blackwell Max-Q) each, one run at a time.
- Qwen in FP8. Muse in NVFP4 with its DFlash-2 drafter. They are compressed differently, so this is not a like-for-like speed test.
- Both on `xhigh` reasoning with up to 131,072 output tokens, the same coding agent and the same tools. No web search.
