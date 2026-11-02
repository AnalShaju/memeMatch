# e2e fixtures

| File | In git? | What it is |
| --- | --- | --- |
| `landscape.jpg` | yes | Generated picture with no face (made by `tests/global-setup.ts`). |
| `smiling.jpg` | **no** (git-ignored) | A portrait with a smile. Also becomes the fake camera feed. |
| `shocked.jpg` | **no** (git-ignored) | A portrait with an open, surprised mouth. |
| `neutral.jpg` | **no** (git-ignored) | A portrait with a neutral face. |

The three portraits are photos of real people, so they are not committed. To run the e2e tests,
put any three JPEG portraits with those names here. The ones used so far came from Wikimedia Commons:

- `smiling.jpg`: "Portraits Libre Graphics Meeting 2016 London (154546869)" (CC BY-SA 3.0)
- `shocked.jpg`: "Surprise (42495212)" (CC BY 3.0)
- `neutral.jpg`: "Rabindranath Tagore - Postcard Picture" (CC BY 4.0, a painted portrait)

The tests print the label each portrait produces. They do not require the labels to differ.

## faces/ (used by tests/e2e/flow.spec.ts)

More faces with varied expressions, to see which labels the classifier produces.

- `art-*.jpg`, `pd-*.jpg` (in git): public-domain or CC0 paintings, etchings, drawings and one public-domain photo
  (Ducreux "Self-Portrait, Yawning", Rembrandt "Self-Portrait, Frowning", van Doesburg "Self-Portrait, Frowning",
  "Man Frowning", Preti, Rowan & Martin).
- `frown.jpg`, `laughing.jpg`, `serious.jpg`, `scared.jpg` (git-ignored): photos of real people from Wikimedia Commons
  ("Frown (4379487517)" CC BY-SA 2.0, "SDF laugh 560" CC BY-SA 3.0, "Hermann Stamm" CC BY-SA 4.0,
  "Scared woman sits by window with hands on face" CC BY 2.0).
