# 13. Clockwork orrery

A brass clockwork solar system with working gears, built in Blender.

[Read the prompt](PROMPT.txt).

| Model | Made | Check | Time | Notes |
|---|---|---|---|---|
| Qwen4 35B | [script](qwen/orrery.py) · [picture](qwen/still.jpg) | 18/20 | 26 min |  |
| Muse Glimmer 30B | [script](muse/orrery.py) · [picture](muse/still.jpg) | 19/20 | 56 min |  |
| Nemotron 3.5 30B | [script](nemotron/orrery.py) | nothing made | 3 min | The script never ran. |
| NemoChonk 95B, Mistral's server | [script](nemochonk-mistral/orrery.py) · [picture](nemochonk-mistral/still.jpg) | **20/20** | 51 min |  |
| NemoChonk 95B, community server | [script](nemochonk-community/orrery.py) · [picture](nemochonk-community/still.jpg) | **20/20** | 22 min |  |
| Qwen4 35B on Seppia, RTX 3090 | [script](qwen-3090/orrery.py) · [picture](qwen-3090/still.jpg) | **20/20** | 52 min |  |
| Qwen4 35B on Seppia, RTX PRO 6000 | [script](qwen-pro-6000/orrery.py) · [picture](qwen-pro-6000/still.jpg) | 19/20 | 46 min | The Moon goes round 14.37 times a year, not 13.37. |

## How it is checked

The finished machine is measured in Blender.

```sh
cd tests/13-orrery/qwen
blender -b --factory-startup -P orrery.py
blender -b --factory-startup orrery.blend -P ../check/check.py -- result.json
```

Needs Blender 5.3.

First used in [film 3](../../films/3-the-decider.md). [Back to all the results](../../README.md)
