# 9. Racing driver

The driver for a self-driving racing car, on tracks it has never seen.

[Read the prompt](PROMPT.txt). The models also got [the car simulator and three practice tracks](input).

| Model | Made | Check | Time | Notes |
|---|---|---|---|---|
| Qwen4 35B | [driver](qwen/driver.js) | 383.08 s | 53 min |  |
| Muse Glimmer 30B | [driver](muse/driver.js) | 395.70 s | 11 min |  |
| Nemotron 3.5 30B | [driver](nemotron/driver.js) | did not finish | 4 min |  |
| NemoChonk 95B, Mistral's server | [driver](nemochonk-mistral/driver.js) | **366.08 s** | 36 min |  |
| NemoChonk 95B, community server | [driver](nemochonk-community/driver.js) | 381.83 s | 14 min |  |
| Qwen4 35B on Seppia, RTX 3090 | [driver](qwen-3090/driver.js) | 399.71 s | 27 min |  |
| Qwen4 35B on Seppia, RTX PRO 6000 | [driver](qwen-pro-6000/driver.js) | 402.90 s | 10 min |  |

## How it is checked

Total time alone on five hidden tracks, so lower is better. Then the drivers race each other, with every starting order.

```sh
npm run check 9            # every driver alone, then racing each other (slow)
npm run check 9 qwen muse  # just these two
```

Run it from the top folder, after `npm install`.

In the NemoChonk film, four drivers raced 120 times: the community server's won 62, Mistral's 46, Qwen's 12 and Muse's none.

To watch a race, open [race-replay/index.html](race-replay/index.html).

**Beat them:** write your own `driver.js` from the prompt, put it in `tests/09-racing-driver/yours`, and run `npm run check 9 yours`.

First used in [film 3](../../films/3-the-decider.md). [Back to all the results](../../README.md)
