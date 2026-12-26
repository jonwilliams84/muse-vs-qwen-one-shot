# Film 3: The decider

Video: https://youtu.be/1_2dO1Y9frQ

[All the results](../README.md)

One win each so far, so this is the decider, with a third model: **Qwen4-35B-A3B**, **Muse Glimmer 1.5 30B** and **NVIDIA Nemotron 3.5 Lightning 30B A3B**. Tests 9 to 14, at most 75 minutes for each.

Score out of 100, then the checker's result, then the time taken.

| Test | Qwen | Muse | Nemotron |
|---|---|---|---|
| 9. Racing driver | **90.7** · 383.08 s · 53 min | **78.5** · 395.7 s · 11 min | **25.3** · did not finish · 4 min |
| 10. Rubik's cube | **15.3** · 3/14 · 75 min | **35.9** · 6/14 · 27 min | **27.9** · 3/14 · 10 min |
| 11. Black hole | **84.0** · 27/27 · 14 min | **64.7** · 24/27 · 75 min | **22.4** · 3/27 · 8 min |
| 12. The heist | **73.0** · 22/24 · 75 min | **73.5** · 22/24 · 26 min | **0** · nothing to check · 13 min |
| 13. Clockwork orrery | **80.2** · 18/20 · 26 min | **71.8** · 19/20 · 56 min | **0** · nothing to check · 3 min |
| 14. 3D platform game | **44.2** · 11/26 · 45 min | **43.2** · 22/26 · 50 min | **10.0** · 0/26 · 4 min |
| Average | **64.6** | **61.3** | **14.3** |

Qwen wins four rounds to Muse's two, by just over three points on average. Every job was only run once, so another day might be closer.

## How it was marked

- **Half for accuracy:** the checking scripts in each test's `check` folder. The models were told what would be checked, but never saw the scripts. Test 9 is different: 90% of its score is lap times and race points.
- **40% for quality:** following the brief, looks, motion, sound, code, and whether you would show it to a friend. Gemini marked the films without knowing whose they were. Claude marked them too, but did know. The two are averaged. In test 14 a person played the games as well: Muse's and Nemotron's can't be played, so they get nothing for quality.
- **10% for speed:** the quickest to finish gets all ten, even if what it finished does not work.
- Two of the black hole checks were faulty. They were repaired and run again for all three models.

## How it was run

- An RTX PRO 6000 (Blackwell Max-Q) for each. Nemotron had its card to itself; Qwen and Muse ran on a shared server.
- Nemotron only reads text, so it could not look at pictures of its own work. The other two could.
- Each result comes from one run. Run it again and you may get a different one.
