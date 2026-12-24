# Devrik

**Type a formula. Get a machine made of dominoes that works it out when you push the first one.**

### [▶ Try it in your browser](https://devrik.feritfurkanayyildiz.workers.dev/)

![A push starts two waves. One sets the numbers, the other finds its way through forks and walls, and white dominoes fall into the number 12](docs/run.webp)

This is 7 + 5. The board holds 6,345 dominoes, 2,707 of them fall, and 18 seconds later the display says 12.

Devrik is a compiler. It takes something like `a*b`, turns it into a circuit, and lays the circuit out as dominoes on a
floor of planks. Then it lets go. From there on nothing knows about arithmetic. A physics engine works out weight,
friction and collisions for every single domino, and the answer is whatever has fallen over at the end. Take one domino
out and the sum can go wrong.

*Devrik* is Turkish for "toppled". *Devre*, a circuit, is only two letters away. The page speaks English and Turkish.

## Try it

Open **[devrik.feritfurkanayyildiz.workers.dev](https://devrik.feritfurkanayyildiz.workers.dev/)**. There is nothing to install and no
account.

- **Push the first one** and follow the wave.
- **Slow it down** to a tenth, or drag the time back and forth. The run is recorded as it is worked out.
- **Take one out** and guess which strokes of the answer will be missing.
- **Push another domino** while the first wave is still on its way.
- **Write your own formula.** `+ - * / % ^`, comparisons, `min`, `max`, `gcd`, `abs`, `sqrt` and `prime` all work, with
  answers from 0 to 999. Try [`prime(a*10+b)`](https://devrik.feritfurkanayyildiz.workers.dev/#f=prime%28a%2A10%2Bb%29&maxa=9&maxb=9&a=9&b=7).
- **How does it work?** is a tour in seven steps, played by the machine in front of you.

The address of the page always describes the machine you see, so you can send it to somebody.

You can also keep Devrik: open [`dist/index.html`](dist/index.html), press **Download raw file** at the top right, and open
the file in your browser. That one file of 206 KB is everything, and it works offline.

## One rule

**A standing row is a wall. A fallen row is a road.**

Rows of dominoes stand in trenches between the planks. A wave that comes to a trench stops if they are still standing in
its way. If they fell earlier, it runs over their backs.

| Still standing: the wave stops | Fell before: the wave crosses |
|:-:|:-:|
| ![A yellow wave has stopped at a trench with standing red dominoes](docs/wall.jpg) | ![A yellow wave has crossed a trench over fallen red dominoes](docs/road.jpg) |

That makes a switch: one wave decides whether another may pass. In a chip you get a transistor where one wire crosses
another, and here it is the same. A switch and a plain crossing differ only in where two dominoes stand. At 1.2 cm from
the middle they block the road, at 2.1 cm they let it through.

Everything else is built from this.

## A walk through the machine

![The adder for numbers up to 9, with its seven parts](docs/parts.jpg)

| | Part | What it does |
|:-:|---|---|
| 1 | Push here | One push starts two waves. The first runs along the edge and sets the numbers, the second goes to work |
| 2 | Delay | A detour that keeps the second wave back until the numbers are set |
| 3 | Numbers | Two rows for every bit, one for 1 and one for 0. A gold domino stands at the head of one of them, and only that row falls |
| 4 | Roads | At every pair of rows the wave splits. One branch meets a wall, the other goes on |
| 5 | Memory | The one road that is left leads into the lane of the answer. Its wave tips sideways into the rows that belong to that number |
| 6 | Wires | One for every stroke of every digit |
| 7 | Display | The dominoes are painted white on one side. Where they fall, the stroke lights up |

To calculate something else, move the gold dominoes. Nothing else on the board changes.

### Roads that never cross

![Yellow roads fork and merge between red and blue rows](docs/roads.jpg)

The formula becomes a table of answers, and the table becomes a decision diagram. Such diagrams are usually drawn with
lines that cross, but dominoes cannot jump. So here only neighbours may merge, and the roads stay apart. The program
tries every way to shuffle the bits of *a* and *b* together and keeps the cheapest.

### A memory made of side steps

![A green lane has fallen and set off some of the purple rows](docs/memory.jpg)

Every answer has its own green lane. Where a stroke belongs to the number, two dominoes stand aside and pass the wave on
to the purple row. Where it does not, the lane just crosses.

### Wires that go around

![White dominoes have fallen into the number 12](docs/display.jpg)

The wires for one digit go around the wires for the next, so that they never meet either.

### A race that is always won

The numbers have to be set before the second wave arrives, at every single trench. The program works out both times for
every crossing and adds bends to the delay until the numbers win by about 0.4 seconds. Chip designers do the same and
call it static timing analysis.

## Bigger machines

![The machine for a × b after 9 × 9, with one road fallen and 81 on the display](docs/times.jpg)

This is `a*b` after 9 × 9 = 81. 4,290 of its 16,432 dominoes have fallen, in 26 seconds.

Touch a formula to open its machine:

| Formula | a and b up to | Dominoes | Floor |
|---|:-:|--:|--:|
| [`a>b`](https://devrik.feritfurkanayyildiz.workers.dev/#f=a%3Eb&maxa=9&maxb=9&a=7&b=5) | 9 | 1,497 | 1.8 × 4.0 m |
| [`a+b`](https://devrik.feritfurkanayyildiz.workers.dev/#f=a%2Bb&maxa=3&maxb=3&a=3&b=2) | 3 | 1,625 | 2.1 × 3.0 m |
| [`a-b`](https://devrik.feritfurkanayyildiz.workers.dev/#f=a-b&maxa=9&maxb=9&a=9&b=4) | 9 | 2,918 | 2.7 × 5.2 m |
| [`prime(a*10+b)`](https://devrik.feritfurkanayyildiz.workers.dev/#f=prime%28a%2A10%2Bb%29&maxa=9&maxb=9&a=9&b=7) | 9 | 4,374 | 3.3 × 5.5 m |
| [`max(a,b)`](https://devrik.feritfurkanayyildiz.workers.dev/#f=max%28a%2Cb%29&maxa=9&maxb=9&a=4&b=8) | 9 | 4,769 | 3.4 × 5.4 m |
| [`a+b`](https://devrik.feritfurkanayyildiz.workers.dev/#f=a%2Bb&maxa=9&maxb=9&a=7&b=5) | 9 | 6,345 | 4.9 × 6.3 m |
| [`gcd(a,b)`](https://devrik.feritfurkanayyildiz.workers.dev/#f=gcd%28a%2Cb%29&maxa=9&maxb=9&a=9&b=6) | 9 | 9,376 | 6.0 × 7.7 m |
| [`a*b`](https://devrik.feritfurkanayyildiz.workers.dev/#f=a%2Ab&maxa=9&maxb=9&a=9&b=9) | 9 | 16,432 | 9.1 × 10.2 m |
| [`a+b`](https://devrik.feritfurkanayyildiz.workers.dev/#f=a%2Bb&maxa=49&maxb=49&a=27&b=15) | 49 | 40,645 | 16.9 × 17.0 m |

The page builds machines of up to 45,000 dominoes.

## Does it really work?

In the simulation, yes. These machines were played for every pair of numbers from 0 to 9 that has an answer, and the
display was read stroke by stroke:

| Formula | Right |
|---|--:|
| `a+b` | 100 of 100 |
| `a-b` | 55 of 55 |
| `a*b` | 100 of 100 |
| `max(a,b)` | 100 of 100 |
| `a>b` | 100 of 100 |
| `prime(a*10+b)` | 100 of 100 |
| `gcd(a,b)` | 100 of 100 |

It also has to survive a human builder. So every domino was moved by a random amount and turned a little:

| Every domino is off by up to | Right |
|---|---|
| 1 mm and 3 degrees | 191 of 191 runs, with `a+b`, `a-b`, `a*b` and `max(a,b)` |
| 2 mm and 6 degrees | 36 of 55 runs with `a-b`. This is where it breaks |

And this is what Devrik does **not** claim:

- **Nobody has built one from real dominoes yet.** Friction and bounce are typical values, not measured ones. A real wave
  may be faster or slower. The race depends on how two waves compare, so it should not mind much, but that is a guess.
- The planks are perfectly flat, all dominoes are alike, and nothing shakes the floor.
- It is not a computer. It works out one formula, once, and then somebody has to set it up again.
- The page was tried in a Chromium browser and at the size of a phone, but not on a real phone, in Firefox or in Safari.

## Be the first to build one

![The plan of the small adder, seen from above](docs/plan.jpg)

This is the adder for numbers up to 3: 1,625 dominoes of 48 × 24 × 7.5 mm on 2.1 × 3.0 metres. **Build it for real** on
the page gives you the parts list and this plan at full size, as an SVG file you can print.

The plan shows both gold dominoes of every pair. Set up only one of them: the one in front of the first row if the bit is
1, the one in front of the second row if it is 0. From top to bottom the pairs stand for the 2 in *a*, the 2 in *b*, the 1
in *a* and the 1 in *b*. For 3 + 1 that makes 1, 0, 1, 1.

If you try it, please open an issue and tell how it went, even if it did not work. Especially then.

## Work on it

You need Node 20 or newer and nothing else. The project uses no packages.

```
npm start            # shows the page at http://localhost:4178
npm test             # all tests, about ten seconds
npm run build        # writes dist/index.html
```

<details>
<summary>More tools</summary>

```
node tools/verify.mjs "a*b" 9 9           # plays a machine for every pair of numbers
node tools/verify.mjs "a-b" 9 9 0.1       # the same with every domino off by up to 1 mm
node tools/bench.mjs                      # how fast a wave runs at different distances
node tools/bench.mjs "a+b" 9 9 7 5        # the same inside a whole machine, measured and as planned
```

</details>

<details>
<summary>Where everything is</summary>

| File | What is inside |
|---|---|
| `src/logic.js` | Reads the formula and finds the cheapest diagram without crossings |
| `src/kit.js` | The building blocks and their sizes |
| `src/machine.js` | Decides where every domino stands, and does the timing |
| `src/physics.js` | The physics engine: boxes, contacts, friction, sleep. The same run comes out the same every time |
| `src/worker.js`, `src/timeline.js` | Work ahead of the picture, and record |
| `src/scene.js` | Draws everything in plain WebGL 2 |
| `src/sound.js` | The clicking, made from the falls themselves |
| `src/plan.js` | The parts list and the plan at full size |
| `src/app.js`, `src/text.js` | The page and its words in two languages |
| `tools/experiments` | The trials that led to the sizes in `kit.js` |

</details>

## Before this

People have computed with dominoes for a long time. W. M. Stevens wrote about
[computing with planar toppling domino arrangements](https://srm.org.uk/papers/domino.pdf). In 2012 Matt Parker and a team
of volunteers toppled a [binary adder](https://www.andrewt.net/maths/domputer/). Wikipedia has a page on the
[domino computer](https://en.wikipedia.org/wiki/Domino_computer), and in
[ToppleBit](https://kyowobdev43.itch.io/topplebit) you can build circuits by hand. I did not find an earlier program that
starts from a formula. If you know one, please open an issue.

## License

MIT, see [LICENSE](LICENSE).
