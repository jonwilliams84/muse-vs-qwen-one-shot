# One-shot AI tests

AI models get one prompt and one go at a job: build a game, land on the Moon, blow up the Death Star. This is every prompt and all the code they wrote, from the videos on [Sir Frag-a-Lot](https://www.youtube.com/@SirFrag-a-Lot).

## The films

| Film | Models | Jobs | Video |
|---|---|---|---|
| 1. [One shot each](film-1.md) | Qwen4, Muse Glimmer | 4 | [Watch](https://youtu.be/Xz9tlFxj_eY) |
| 2. [The rematch](rematch) | Qwen4, Muse Glimmer | 4, with much tighter prompts | [Watch](https://youtu.be/9Jybr51E_Lc) |
| 3. [The decider](threeway) | Qwen4, Muse Glimmer, Nemotron 3.5 | 6 | [Watch](https://youtu.be/1_2dO1Y9frQ) |
| 4. [NemoChonk Nano, twice](nemochonk) | NemoChonk Nano, on two different servers | All 14 from films 1 to 3 | Coming soon |

Each page has the prompts, the code, the results and how the test was run. Film 1's files are in `round1` to `round4`; the others have their own folders.

## Try them

Download the repo and open any `.html` file in a browser. A few need an internet connection, because they load Three.js from a CDN. Some of them are broken. That is how the models left them.

To run the checkers you need Node and Chrome. In the top folder:

```sh
npm install
npm run check:qwen
```

Each film's page says which checks it has.

## Licence

The prompts, checkers, simulator and race replay are ours, and are under the [MIT licence](LICENSE). The code in the folders named after a model or a server was written by the models and is here as they left it; we claim no rights over it. The two photographs in `rematch/round4` are NASA's.

Fan-made tests, not connected to any of the companies whose models or films are mentioned.
