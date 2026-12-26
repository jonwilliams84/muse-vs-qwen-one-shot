# Film 4: NemoChonk Nano, twice

Video: https://youtu.be/4g84cY__FP8

[All the results](../README.md)

One model, **Mistral's NemoChonk Nano 95B A7B Preview**, doing all fourteen tests twice: once on Mistral's own server and once on the community's server. Same prompts, same time limits, same graphics card. The scores are in [the results table](../README.md).

All fourteen took 6 h 49 on Mistral's server and 3 h 06 on the community's.

## How it was run

- One RTX PRO 6000 (Blackwell Max-Q), highest reasoning setting, one job at a time, one go at each job on each server.
- **Mistral's server would not start on this card until we patched it**, so its speed here is not its best. Alone, it wrote 111 tokens a second to the community server's 247.
- The community server froze both times it was given four jobs at once.
- Both servers ran the same model. Most of the difference in the results is luck: run it again and you may get a different one.
- One line of the platform game's prompt could be read two ways: whether the player starts standing on the ground or just above it. [Test 14](../tests/14-platform-game) explains how we marked it.
- Check the licence before using the model at work: big companies need a deal with Mistral.
